-- ============================================================================
-- Request a Training #2a: TNA, rekomendasi, dan persetujuan rekomendasi (Slide 25)
-- ============================================================================
-- Acuan PB-ACA-06 (Slide 25):
--   Operator: terima request, cek kelengkapan (lengkap? tidak -> minta perbaikan),
--   kelompokkan kebutuhan, siapkan review TNA.
--   Backend: duplicate check (sudah ada, 20261120030000), bentuk Candidate Training
--   Need, buat TNA record dan Recommendation record.
--   Review: review substansi -> TNA -> layak ditindaklanjuti? (tidak: tutup dengan
--   alasan) -> approval rekomendasi -> perlu program baru? (ya: Master Course draft,
--   tidak: referral ke Course Offering yang ada) -> notifikasi ke pengguna.
--   Aturan: TNA dipakai; duplicate check dan audit trail wajib; review dan
--   persetujuan sebelum tindak lanjut; data tidak hard-coded.
--
-- Keputusan pemilik proyek (26 Nov 2026, "ikuti usulan"):
--   1. Operator (dan Admin) menyusun TNA dari satu atau beberapa permintaan serupa.
--   2. Review substansi reviewer tetap wajib: TNA baru bisa diajukan bila semua
--      permintaannya sudah selesai direview (decision_pending).
--   3. Approver/Admin LAIN menyetujui atau mengembalikan TNA (bukan penyusun, bukan
--      pengaju TNA, bukan pemohon, bukan reviewer permintaan di dalamnya).
--   4. Persetujuan permintaan pelatihan hanya lewat TNA; Tolak dan Kembalikan untuk
--      revisi tetap bisa per permintaan.
--   5. Operator boleh Minta Perbaikan saat cek kelengkapan (sebelum reviewer) dan
--      menugaskan reviewer (SLA 'pending' sudah menulis "Operator / Administrator").
--
-- Dicek 26 Nov 2026 (database intern-update): 0 permintaan pelatihan, 0 baris
-- training_needs (tabel rancangan Juli yang tidak dipakai; ISS-30), jadi tidak ada
-- data yang berubah. Operator belum punya hak apa pun di Permintaan Pelatihan
-- (academy.approve hanya admin, approver, super_admin).
--
-- Perubahan:
-- * Peran: _tn_can_operate (operator/admin/super_admin), _tn_can_view (+ pemutus).
-- * Operator membaca permintaan pelatihan (policy baru di review_subjects,
--   review_assignments, review_records terkirim, review_decisions, dan
--   can_read_review_subject untuk revisi dan riwayat status).
-- * assign_reviewer / reassign_reviewer / cancel_assignment: Operator boleh untuk
--   permintaan pelatihan. return_for_revision: Operator boleh saat 'pending'.
-- * finalize_decision: 'approve' untuk permintaan pelatihan ditolak
--   (use_tna_for_approval); 'reject' ditolak selama permintaan ada di TNA yang
--   sedang menunggu persetujuan.
-- * Tabel training_need_analyses (TNA + Candidate Training Need + Recommendation
--   record) dan training_need_analysis_requests (kelompok permintaan).
-- * RPC tna_*: daftar, detail, calon permintaan, pilihan offering, buat, simpan,
--   atur permintaan, ajukan, tarik, putuskan. Semua tercatat di governance_audit_log.
-- * Disetujui: setiap permintaan mendapat review_decisions (approve, atau reject
--   bila "tidak layak") dengan alasan dari rekomendasi, sehingga notifikasi dan
--   halaman My Training Requests pemohon langsung menampilkannya;
--   review_subjects.metadata.tna menyimpan rujukannya. Tindak lanjut (draf Master
--   Course, tampilan rujukan untuk pemohon) ada di migrasi #2b (20261126020000)
--   lewat _tna_apply_outcome.

BEGIN;

-- ------------------------------------------------------------------ roles
CREATE OR REPLACE FUNCTION public._tn_can_operate(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND (public._is_service_admin(_user_id) OR public.has_rbac_role(_user_id, 'operator'))
$$;
CREATE OR REPLACE FUNCTION public._tn_can_view(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public._tn_can_operate(_user_id) OR public._can_decide_review(_user_id)
$$;
-- Used inside RLS policies: SECURITY DEFINER so the policies do not recurse into each other.
CREATE OR REPLACE FUNCTION public._is_training_need_subject(_subject_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.review_subjects WHERE id = _subject_id AND kind = 'training_need')
$$;
REVOKE ALL ON FUNCTION public._tn_can_operate(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._tn_can_view(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._is_training_need_subject(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._tn_can_operate(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._tn_can_view(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._is_training_need_subject(uuid) TO authenticated, service_role;

-- ------------------------------------------------------- operator reads requests
DROP POLICY IF EXISTS review_subjects_tn_operator_read ON public.review_subjects;
CREATE POLICY review_subjects_tn_operator_read ON public.review_subjects
  FOR SELECT TO authenticated
  USING (kind = 'training_need' AND public.has_rbac_role(auth.uid(), 'operator'));

DROP POLICY IF EXISTS review_assignments_tn_operator_read ON public.review_assignments;
CREATE POLICY review_assignments_tn_operator_read ON public.review_assignments
  FOR SELECT TO authenticated
  USING (public.has_rbac_role(auth.uid(), 'operator') AND public._is_training_need_subject(subject_id));

DROP POLICY IF EXISTS review_records_tn_operator_read ON public.review_records;
CREATE POLICY review_records_tn_operator_read ON public.review_records
  FOR SELECT TO authenticated
  USING (status = 'submitted' AND public.has_rbac_role(auth.uid(), 'operator') AND public._is_training_need_subject(subject_id));

DROP POLICY IF EXISTS review_decisions_tn_operator_read ON public.review_decisions;
CREATE POLICY review_decisions_tn_operator_read ON public.review_decisions
  FOR SELECT TO authenticated
  USING (public.has_rbac_role(auth.uid(), 'operator') AND public._is_training_need_subject(subject_id));

-- Same as 20260730142501, plus Operator for Request a Training (revisions, status history).
CREATE OR REPLACE FUNCTION public.can_read_review_subject(_subject_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
     AND _subject_id IS NOT NULL
     AND (
       public.has_role(auth.uid(), 'admin')
       OR public.has_role(auth.uid(), 'management')
       OR EXISTS (SELECT 1 FROM public.review_subjects s WHERE s.id = _subject_id AND s.submitted_by = auth.uid())
       OR EXISTS (SELECT 1 FROM public.review_assignments ra
                   WHERE ra.subject_id = _subject_id AND ra.reviewer_id = auth.uid() AND ra.status = 'active')
       OR (public.has_rbac_role(auth.uid(), 'operator')
           AND EXISTS (SELECT 1 FROM public.review_subjects s WHERE s.id = _subject_id AND s.kind = 'training_need'))
     );
$$;

-- --------------------------------------------------------------- TNA tables
CREATE TABLE IF NOT EXISTS public.training_need_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 200),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'returned', 'approved', 'withdrawn')),
  -- TNA record
  summary text CHECK (summary IS NULL OR char_length(summary) <= 4000),
  competency_gap text CHECK (competency_gap IS NULL OR char_length(competency_gap) <= 4000),
  target_participants text CHECK (target_participants IS NULL OR char_length(target_participants) <= 500),
  participant_estimate integer CHECK (participant_estimate IS NULL OR participant_estimate BETWEEN 1 AND 100000),
  priority text CHECK (priority IS NULL OR priority IN ('high', 'medium', 'low')),
  -- Recommendation record ('close' = tidak layak ditindaklanjuti)
  recommendation text CHECK (recommendation IS NULL OR recommendation IN ('existing_offering', 'new_master_course', 'close')),
  recommended_offering_id uuid REFERENCES public.course_offerings(id) ON DELETE RESTRICT,
  proposed_course_title text CHECK (proposed_course_title IS NULL OR char_length(proposed_course_title) <= 200),
  recommendation_note text CHECK (recommendation_note IS NULL OR char_length(recommendation_note) <= 2000),
  -- workflow
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  submitted_at timestamptz,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 2000),
  withdrawn_reason text CHECK (withdrawn_reason IS NULL OR char_length(withdrawn_reason) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- A recommendation points at exactly the thing it names.
  CONSTRAINT tna_offering_matches_ck CHECK (recommended_offering_id IS NULL OR recommendation = 'existing_offering'),
  CONSTRAINT tna_course_title_matches_ck CHECK (proposed_course_title IS NULL OR recommendation = 'new_master_course'),
  -- What is waiting for approval, or approved, is complete.
  CONSTRAINT tna_complete_when_submitted_ck CHECK (status NOT IN ('submitted', 'approved') OR (
    summary IS NOT NULL AND competency_gap IS NOT NULL AND target_participants IS NOT NULL
    AND participant_estimate IS NOT NULL AND priority IS NOT NULL AND recommendation IS NOT NULL
    AND recommendation_note IS NOT NULL AND submitted_by IS NOT NULL
    AND (recommendation <> 'existing_offering' OR recommended_offering_id IS NOT NULL)
    AND (recommendation <> 'new_master_course' OR proposed_course_title IS NOT NULL))),
  CONSTRAINT tna_decided_ck CHECK (status <> 'approved' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS training_need_analyses_status_idx ON public.training_need_analyses (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.training_need_analysis_requests (
  analysis_id uuid NOT NULL REFERENCES public.training_need_analyses(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.review_subjects(id) ON DELETE CASCADE,
  added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  -- Set when the TNA is withdrawn: the request may then join another TNA.
  released_at timestamptz,
  PRIMARY KEY (analysis_id, subject_id)
);
-- One request belongs to at most one TNA at a time (Candidate Training Need).
CREATE UNIQUE INDEX IF NOT EXISTS training_need_analysis_requests_one_active
  ON public.training_need_analysis_requests (subject_id) WHERE released_at IS NULL;

ALTER TABLE public.training_need_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_need_analysis_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.training_need_analyses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.training_need_analysis_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.training_need_analyses TO authenticated;
GRANT SELECT ON public.training_need_analysis_requests TO authenticated;
GRANT ALL ON public.training_need_analyses TO service_role;
GRANT ALL ON public.training_need_analysis_requests TO service_role;
DROP POLICY IF EXISTS training_need_analyses_read ON public.training_need_analyses;
CREATE POLICY training_need_analyses_read ON public.training_need_analyses
  FOR SELECT TO authenticated USING (public._tn_can_view(auth.uid()));
DROP POLICY IF EXISTS training_need_analysis_requests_read ON public.training_need_analysis_requests;
CREATE POLICY training_need_analysis_requests_read ON public.training_need_analysis_requests
  FOR SELECT TO authenticated USING (public._tn_can_view(auth.uid()));

-- ------------------------------------------------------------------ helpers
CREATE OR REPLACE FUNCTION public._tna_reference(_id uuid, _created_at timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT 'TNA-' || to_char(_created_at AT TIME ZONE 'UTC', 'YYYY') || '-' || upper(left(_id::text, 8))
$$;
CREATE OR REPLACE FUNCTION public._tn_request_reference(_id uuid, _created_at timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  -- Same as trainingRequestReference (src/lib/training-requests/workflow.ts).
  SELECT 'TR-' || to_char(_created_at AT TIME ZONE 'UTC', 'YYYY') || '-' || upper(left(_id::text, 8))
$$;

-- The request is in a TNA that is waiting for approval: its decision belongs to that TNA.
CREATE OR REPLACE FUNCTION public._tn_subject_in_tna_review(_subject_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.training_need_analysis_requests r
                   JOIN public.training_need_analyses t ON t.id = r.analysis_id
                  WHERE r.subject_id = _subject_id AND r.released_at IS NULL AND t.status = 'submitted')
$$;

-- Latest submitted payload of a request (what the requester sent).
CREATE OR REPLACE FUNCTION public._tn_request_payload(_subject_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT snapshot->'payload' FROM public.review_subject_revisions
                    WHERE subject_id = _subject_id ORDER BY revision DESC LIMIT 1), '{}'::jsonb)
$$;

CREATE OR REPLACE FUNCTION public._tn_request_brief(_s public.review_subjects)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p jsonb := public._tn_request_payload(_s.id);
BEGIN
  RETURN jsonb_build_object(
    'id', _s.id, 'reference', public._tn_request_reference(_s.id, _s.created_at),
    'title', _s.title, 'status', _s.current_status, 'createdAt', _s.created_at,
    'organization', NULLIF(btrim(COALESCE(v_p #>> '{metadata,requester,organization}', '')), ''),
    'country', NULLIF(btrim(COALESCE(v_p #>> '{metadata,requester,country}', '')), ''),
    'participants', NULLIF(btrim(COALESCE(v_p #>> '{metadata,participants,count}', '')), ''),
    'competencyGap', NULLIF(btrim(COALESCE(v_p->>'competency_gap', '')), ''),
    'hasOpenRevision', EXISTS (SELECT 1 FROM public.review_drafts d WHERE d.linked_subject_id = _s.id AND d.status = 'draft'),
    'reviews', jsonb_build_object(
      'required', _s.required_recommendations,
      'submitted', (SELECT count(*) FROM public.review_records r WHERE r.subject_id = _s.id AND r.status = 'submitted'),
      'approve', (SELECT count(*) FROM public.review_records r WHERE r.subject_id = _s.id AND r.status = 'submitted' AND r.recommendation = 'approve')));
END $$;

-- Offering that may be recommended: published and not held back by a Publisher.
CREATE OR REPLACE FUNCTION public._tn_offering_available(_offering_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.course_offerings o
                  WHERE o.id = _offering_id AND o.status = 'published' AND o.publication_held_at IS NULL)
$$;

-- NULL = ready to submit/approve. Otherwise the first problem (error code, optionally ': <judul>').
CREATE OR REPLACE FUNCTION public._tna_problem(_t public.training_need_analyses)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_s public.review_subjects%ROWTYPE; v_n integer := 0;
BEGIN
  IF char_length(btrim(COALESCE(_t.summary, ''))) NOT BETWEEN 20 AND 4000 THEN RETURN 'tna_summary_required'; END IF;
  IF char_length(btrim(COALESCE(_t.competency_gap, ''))) NOT BETWEEN 20 AND 4000 THEN RETURN 'tna_gap_required'; END IF;
  IF char_length(btrim(COALESCE(_t.target_participants, ''))) NOT BETWEEN 3 AND 500 THEN RETURN 'tna_target_required'; END IF;
  IF _t.participant_estimate IS NULL THEN RETURN 'tna_estimate_required'; END IF;
  IF _t.priority IS NULL THEN RETURN 'tna_priority_required'; END IF;
  IF _t.recommendation IS NULL THEN RETURN 'tna_recommendation_required'; END IF;
  IF _t.recommendation = 'existing_offering' AND NOT public._tn_offering_available(_t.recommended_offering_id) THEN
    RETURN 'tna_offering_not_available';
  END IF;
  IF _t.recommendation = 'new_master_course' AND char_length(btrim(COALESCE(_t.proposed_course_title, ''))) NOT BETWEEN 3 AND 200 THEN
    RETURN 'tna_course_title_required';
  END IF;
  IF char_length(btrim(COALESCE(_t.recommendation_note, ''))) NOT BETWEEN 20 AND 2000 THEN RETURN 'tna_note_required'; END IF;

  FOR v_s IN SELECT s.* FROM public.training_need_analysis_requests r
               JOIN public.review_subjects s ON s.id = r.subject_id
              WHERE r.analysis_id = _t.id AND r.released_at IS NULL ORDER BY s.created_at LOOP
    v_n := v_n + 1;
    -- Slide 25: review substansi comes before the TNA conclusion.
    IF v_s.current_status <> 'decision_pending'
       OR EXISTS (SELECT 1 FROM public.review_drafts d WHERE d.linked_subject_id = v_s.id AND d.status = 'draft') THEN
      RETURN 'tna_request_not_reviewed: ' || v_s.title;
    END IF;
    IF _t.recommendation <> 'close' AND EXISTS (SELECT 1 FROM public.review_records rr
         WHERE rr.subject_id = v_s.id AND rr.status = 'submitted' AND rr.recommendation <> 'approve') THEN
      RETURN 'tna_request_not_recommended: ' || v_s.title;
    END IF;
  END LOOP;
  IF v_n = 0 THEN RETURN 'tna_requests_required'; END IF;
  RETURN NULL;
END $$;

-- Lock a TNA for a change by its author (draft/returned) with the optimistic check.
CREATE OR REPLACE FUNCTION public._tna_lock_for_author(_id uuid, _expected timestamptz)
RETURNS public.training_need_analyses LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_operate(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_t FROM public.training_need_analyses WHERE id = _id FOR UPDATE;
  IF v_t.id IS NULL THEN RAISE EXCEPTION 'tna_not_found'; END IF;
  IF v_t.created_by IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'tna_not_author'; END IF;
  IF v_t.status NOT IN ('draft', 'returned') THEN RAISE EXCEPTION 'tna_not_editable'; END IF;
  IF _expected IS NULL OR _expected <> v_t.updated_at THEN RAISE EXCEPTION 'tna_stale'; END IF;
  RETURN v_t;
END $$;

-- Add requests to a TNA (author already checked; TNA row locked by the caller).
CREATE OR REPLACE FUNCTION public._tna_add_requests(_analysis_id uuid, _subject_ids uuid[], _uid uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_s public.review_subjects%ROWTYPE; v_n integer := 0;
BEGIN
  IF cardinality(COALESCE(_subject_ids, '{}')) > 50 THEN RAISE EXCEPTION 'tna_too_many_requests'; END IF;
  FOR v_id IN SELECT DISTINCT x FROM unnest(COALESCE(_subject_ids, '{}')) x WHERE x IS NOT NULL ORDER BY x LOOP
    -- Two operators grouping the same request at the same time: one waits for the other.
    PERFORM pg_advisory_xact_lock(hashtextextended('tna_request:' || v_id::text, 0));
    SELECT * INTO v_s FROM public.review_subjects WHERE id = v_id FOR UPDATE;
    IF v_s.id IS NULL OR v_s.kind <> 'training_need' THEN RAISE EXCEPTION 'tna_request_not_found'; END IF;
    IF v_s.current_status NOT IN ('pending', 'under_review', 'decision_pending') THEN
      RAISE EXCEPTION 'tna_request_not_open: %', v_s.title;
    END IF;
    IF EXISTS (SELECT 1 FROM public.training_need_analysis_requests
                WHERE subject_id = v_id AND released_at IS NULL AND analysis_id = _analysis_id) THEN
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM public.training_need_analysis_requests WHERE subject_id = v_id AND released_at IS NULL) THEN
      RAISE EXCEPTION 'tna_request_taken: %', v_s.title;
    END IF;
    INSERT INTO public.training_need_analysis_requests (analysis_id, subject_id, added_by) VALUES (_analysis_id, v_id, _uid);
    PERFORM public.log_governance_event('tna_request_linked', _uid, v_id, 'training_need_analysis', _analysis_id::text,
      NULL, jsonb_build_object('analysis_id', _analysis_id));
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END $$;

REVOKE ALL ON FUNCTION public._tna_reference(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tn_request_reference(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tn_subject_in_tna_review(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tn_request_payload(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tn_request_brief(public.review_subjects) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tn_offering_available(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tna_problem(public.training_need_analyses) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tna_lock_for_author(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tna_add_requests(uuid, uuid[], uuid) FROM PUBLIC, anon, authenticated;

-- Follow-up after approval. #2b (20261126020000) replaces this with the Master
-- Course draft; here it only reports what was decided. Created only when missing,
-- so running this migration again after #2b keeps the #2b version.
DO $do$
BEGIN
  IF to_regprocedure('public._tna_apply_outcome(public.training_need_analyses, uuid)') IS NULL THEN
    EXECUTE $f$
      CREATE FUNCTION public._tna_apply_outcome(_t public.training_need_analyses, _uid uuid)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $b$
      BEGIN
        RETURN jsonb_build_object('recommendation', _t.recommendation);
      END $b$
    $f$;
  END IF;
END $do$;
REVOKE ALL ON FUNCTION public._tna_apply_outcome(public.training_need_analyses, uuid) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------- existing review RPCs (Operator)
CREATE OR REPLACE FUNCTION public._tn_require_assigner(_subject_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF public._can_approve_academy(auth.uid()) THEN RETURN; END IF;
  IF public._tn_can_operate(auth.uid()) AND public._is_training_need_subject(_subject_id) THEN RETURN; END IF;
  RAISE EXCEPTION 'forbidden';
END $$;
REVOKE ALL ON FUNCTION public._tn_require_assigner(uuid) FROM PUBLIC, anon, authenticated;

-- Same as 20261021020000, with the assigner check above.
CREATE OR REPLACE FUNCTION public.assign_reviewer(_subject_id uuid, _reviewer_id uuid, _due_at timestamptz, _template_version_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM public._tn_require_assigner(_subject_id);
  PERFORM public._assert_reviewer_assignable(_subject_id, _reviewer_id);
  INSERT INTO public.review_assignments (subject_id, reviewer_id, assigned_by, due_at, status, conflict_of_interest_declared, template_version_id)
  VALUES (_subject_id, _reviewer_id, auth.uid(), _due_at, 'active', false, _template_version_id)
  RETURNING id INTO v_id;
  UPDATE public.review_subjects SET current_status = 'under_review'
    WHERE id = _subject_id AND current_status = 'pending';
  PERFORM public.log_governance_event('assignment_created', auth.uid(), _subject_id, 'review_assignment', v_id::text, NULL,
    jsonb_build_object('reviewer_id', _reviewer_id, 'template_version_id', _template_version_id));
  RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.reassign_reviewer(_assignment_id uuid, _new_reviewer_id uuid, _due_at timestamptz, _template_version_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old public.review_assignments%ROWTYPE; v_new uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO v_old FROM public.review_assignments WHERE id = _assignment_id FOR UPDATE;
  IF v_old.id IS NULL THEN
    PERFORM public._tn_require_assigner(NULL);
    RAISE EXCEPTION 'assignment_not_found';
  END IF;
  PERFORM public._tn_require_assigner(v_old.subject_id);
  IF v_old.status <> 'active' THEN RAISE EXCEPTION 'assignment_not_active'; END IF;
  PERFORM public._assert_reviewer_assignable(v_old.subject_id, _new_reviewer_id);
  UPDATE public.review_assignments SET status = 'cancelled' WHERE id = _assignment_id;
  INSERT INTO public.review_assignments (subject_id, reviewer_id, assigned_by, due_at, status, conflict_of_interest_declared, template_version_id)
  VALUES (v_old.subject_id, _new_reviewer_id, auth.uid(), _due_at, 'active', false, COALESCE(_template_version_id, v_old.template_version_id))
  RETURNING id INTO v_new;
  PERFORM public.log_governance_event('assignment_reassigned', auth.uid(), v_old.subject_id, 'review_assignment', v_new::text,
    to_jsonb(v_old), jsonb_build_object('new_reviewer_id', _new_reviewer_id));
  RETURN v_new;
END; $$;

CREATE OR REPLACE FUNCTION public.cancel_assignment(_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old public.review_assignments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO v_old FROM public.review_assignments WHERE id = _assignment_id FOR UPDATE;
  IF v_old.id IS NULL THEN
    PERFORM public._tn_require_assigner(NULL);
    RAISE EXCEPTION 'assignment_not_found';
  END IF;
  PERFORM public._tn_require_assigner(v_old.subject_id);
  UPDATE public.review_assignments SET status = 'cancelled' WHERE id = _assignment_id;
  PERFORM public.log_governance_event('assignment_cancelled', auth.uid(), v_old.subject_id, 'review_assignment', _assignment_id::text,
    to_jsonb(v_old), NULL);
END; $$;

-- Same as 20261021110000, plus: Operator may ask for completion while the request
-- waits for its completeness check ('pending'); not while it is in a TNA under approval.
CREATE OR REPLACE FUNCTION public.return_for_revision(_subject_id uuid, _rationale text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_subject public.review_subjects%ROWTYPE; v_decision_id uuid; v_new_draft_id uuid; v_latest jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (public._can_approve_academy(v_uid) OR public._tn_can_operate(v_uid)) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF length(trim(COALESCE(_rationale, ''))) = 0 THEN RAISE EXCEPTION 'rationale_required'; END IF;
  SELECT * INTO v_subject FROM public.review_subjects WHERE id = _subject_id FOR UPDATE;
  IF v_subject.id IS NULL THEN RAISE EXCEPTION 'subject_not_found'; END IF;
  IF v_subject.kind IN ('expert', 'module', 'knowledge_resource') THEN
    RAISE EXCEPTION 'use_kind_specific_decision: % diputuskan lewat RPC khususnya', v_subject.kind;
  END IF;
  IF NOT public._can_approve_academy(v_uid) THEN
    IF v_subject.kind <> 'training_need' THEN RAISE EXCEPTION 'forbidden'; END IF;
    IF v_subject.current_status <> 'pending' THEN RAISE EXCEPTION 'tn_operator_pending_only'; END IF;
  END IF;
  IF v_subject.submitted_by = v_uid THEN RAISE EXCEPTION 'self_approval_forbidden'; END IF;
  IF v_subject.current_status NOT IN ('pending', 'under_review', 'decision_pending') THEN RAISE EXCEPTION 'subject_not_open'; END IF;
  IF EXISTS (SELECT 1 FROM public.review_drafts WHERE linked_subject_id = _subject_id AND status = 'draft') THEN
    RAISE EXCEPTION 'already_awaiting_revision';
  END IF;
  IF public._tn_subject_in_tna_review(_subject_id) THEN RAISE EXCEPTION 'request_in_tna_review'; END IF;
  INSERT INTO public.review_decisions (subject_id, decided_by, decision, rationale)
    VALUES (_subject_id, v_uid, 'return_for_revision', _rationale) RETURNING id INTO v_decision_id;
  UPDATE public.review_records SET status = 'superseded' WHERE subject_id = _subject_id AND status = 'submitted';
  UPDATE public.review_assignments SET status = 'completed' WHERE subject_id = _subject_id AND status = 'active';
  UPDATE public.review_subjects SET current_status = 'pending' WHERE id = _subject_id;
  SELECT snapshot INTO v_latest FROM public.review_subject_revisions WHERE subject_id = _subject_id ORDER BY revision DESC LIMIT 1;
  INSERT INTO public.review_drafts (subject_kind, submitter_id, title, description, external_ref, payload, status, linked_subject_id)
  VALUES (v_subject.kind, v_subject.submitted_by, COALESCE(v_latest->>'title', v_subject.title),
          COALESCE(v_latest->>'description', v_subject.description), COALESCE(v_latest->>'external_ref', v_subject.external_ref),
          COALESCE(v_latest->'payload', '{}'::jsonb), 'draft', _subject_id) RETURNING id INTO v_new_draft_id;
  PERFORM public.log_governance_event('decision_return_for_revision', v_uid, _subject_id, 'review_decision', v_decision_id::text,
    jsonb_build_object('previous_status', v_subject.current_status),
    jsonb_build_object('new_status', 'pending', 'new_draft_id', v_new_draft_id, 'rationale', _rationale));
  RETURN v_decision_id;
END $$;

-- review_decisions.decided_by must pass _can_decide_review (enforce_review_decision_rules).
-- An Operator who is not a decider records the "minta perbaikan" through this path, so
-- the trigger accepts an Operator's return_for_revision on a training request.
CREATE OR REPLACE FUNCTION public.enforce_review_decision_rules()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.decision = 'return_for_revision' AND public._tn_can_operate(NEW.decided_by)
     AND public._is_training_need_subject(NEW.subject_id) THEN
    RETURN NEW;
  END IF;
  IF NOT public._can_decide_review(NEW.decided_by) THEN
    RAISE EXCEPTION 'decider_role_required';
  END IF;
  RETURN NEW;
END; $$;

-- Same as 20261020070000, plus the Request a Training rules of #2a.
CREATE OR REPLACE FUNCTION public.finalize_decision(_subject_id uuid, _decision text, _rationale text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_subject public.review_subjects%ROWTYPE; v_id uuid;
  v_submitted integer; v_approve integer;
BEGIN
  IF v_uid IS NULL OR NOT public._can_approve_academy(v_uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _decision NOT IN ('approve', 'reject') THEN RAISE EXCEPTION 'invalid_decision'; END IF;
  IF length(trim(COALESCE(_rationale, ''))) = 0 THEN RAISE EXCEPTION 'rationale_required'; END IF;
  SELECT * INTO v_subject FROM public.review_subjects WHERE id = _subject_id FOR UPDATE;
  IF v_subject.id IS NULL THEN RAISE EXCEPTION 'subject_not_found'; END IF;
  IF v_subject.kind IN ('expert', 'module', 'knowledge_resource') THEN
    RAISE EXCEPTION 'use_kind_specific_decision: % diputuskan lewat RPC khususnya', v_subject.kind;
  END IF;
  -- Slide 25: a training request is approved only through its approved TNA recommendation.
  IF v_subject.kind = 'training_need' AND _decision = 'approve' THEN RAISE EXCEPTION 'use_tna_for_approval'; END IF;
  IF v_subject.kind = 'training_need' AND public._tn_subject_in_tna_review(_subject_id) THEN RAISE EXCEPTION 'request_in_tna_review'; END IF;
  IF v_subject.submitted_by = v_uid THEN RAISE EXCEPTION 'self_approval_forbidden'; END IF;
  IF v_subject.current_status <> 'decision_pending' THEN RAISE EXCEPTION 'subject_not_ready_for_decision'; END IF;
  IF EXISTS (SELECT 1 FROM public.review_records WHERE subject_id = _subject_id AND reviewer_id = v_uid AND status = 'submitted') THEN
    RAISE EXCEPTION 'reviewer_cannot_approve_same_subject';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE recommendation = 'approve') INTO v_submitted, v_approve
    FROM public.review_records WHERE subject_id = _subject_id AND status = 'submitted';
  IF v_submitted < v_subject.required_recommendations THEN RAISE EXCEPTION 'recommendations_incomplete'; END IF;
  IF _decision = 'approve' AND v_approve <> v_submitted THEN RAISE EXCEPTION 'non_approval_recommendation_present'; END IF;
  INSERT INTO public.review_decisions (subject_id, decided_by, decision, rationale)
    VALUES (_subject_id, v_uid, _decision, _rationale) RETURNING id INTO v_id;
  UPDATE public.review_subjects SET current_status = CASE WHEN _decision = 'approve' THEN 'approved' ELSE 'rejected' END WHERE id = _subject_id;
  PERFORM public.log_governance_event('decision_' || _decision, v_uid, _subject_id, 'review_decision', v_id::text,
    jsonb_build_object('previous_status', v_subject.current_status),
    jsonb_build_object('decision', _decision, 'rationale', _rationale, 'recommendations', v_submitted));
  RETURN v_id;
END $$;

-- SLA label of the decision step now names the TNA step (only if still the original text).
UPDATE public.workflow_sla_policies
   SET responsible_label = 'Operator: susun TNA; Approver/Admin lain: setujui rekomendasi'
 WHERE subject_kind = 'training_need' AND status = 'decision_pending' AND responsible_label = 'Approver: keputusan akhir';

-- ------------------------------------------------------------------ reads
CREATE OR REPLACE FUNCTION public.tna_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'canAuthor', public._tn_can_operate(v_uid),
    'canDecide', public._can_decide_review(v_uid),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'reference', public._tna_reference(t.id, t.created_at), 'title', t.title, 'status', t.status,
        'recommendation', t.recommendation, 'priority', t.priority,
        'requestCount', (SELECT count(*) FROM public.training_need_analysis_requests r WHERE r.analysis_id = t.id),
        'createdBy', (SELECT display_name FROM public.profiles WHERE id = t.created_by), 'mine', t.created_by = v_uid,
        'submittedAt', t.submitted_at, 'decidedAt', t.decided_at, 'updatedAt', t.updated_at)
        ORDER BY (t.status = 'submitted') DESC, (t.status IN ('draft', 'returned')) DESC, t.updated_at DESC)
      FROM (SELECT * FROM public.training_need_analyses ORDER BY updated_at DESC LIMIT 200) t), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.tna_get(_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE; v_problem text;
  v_conflict boolean; v_is_author boolean; v_can_decide boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_t FROM public.training_need_analyses WHERE id = _id;
  IF v_t.id IS NULL THEN RAISE EXCEPTION 'tna_not_found'; END IF;
  v_problem := public._tna_problem(v_t);
  v_is_author := v_t.created_by = v_uid;
  -- Deciders who took part in the requests (requester or reviewer) cannot approve.
  v_conflict := EXISTS (SELECT 1 FROM public.training_need_analysis_requests r
                          JOIN public.review_subjects s ON s.id = r.subject_id
                         WHERE r.analysis_id = v_t.id AND r.released_at IS NULL
                           AND (s.submitted_by = v_uid OR EXISTS (SELECT 1 FROM public.review_records rr
                                  WHERE rr.subject_id = s.id AND rr.reviewer_id = v_uid AND rr.status = 'submitted')));
  v_can_decide := public._can_decide_review(v_uid) AND v_t.status = 'submitted'
                  AND v_uid IS DISTINCT FROM v_t.created_by AND v_uid IS DISTINCT FROM v_t.submitted_by AND NOT v_conflict;
  RETURN jsonb_build_object(
    'id', v_t.id, 'reference', public._tna_reference(v_t.id, v_t.created_at), 'title', v_t.title, 'status', v_t.status,
    'summary', v_t.summary, 'competencyGap', v_t.competency_gap, 'targetParticipants', v_t.target_participants,
    'participantEstimate', v_t.participant_estimate, 'priority', v_t.priority,
    'recommendation', v_t.recommendation, 'recommendedOfferingId', v_t.recommended_offering_id,
    'proposedCourseTitle', v_t.proposed_course_title, 'recommendationNote', v_t.recommendation_note,
    'offering', (SELECT jsonb_build_object('id', o.id, 'code', o.offering_code, 'title', o.offering_title,
                   'available', public._tn_offering_available(o.id))
                   FROM public.course_offerings o WHERE o.id = v_t.recommended_offering_id),
    'createdBy', (SELECT display_name FROM public.profiles WHERE id = v_t.created_by),
    'submittedBy', (SELECT display_name FROM public.profiles WHERE id = v_t.submitted_by),
    'decidedBy', (SELECT display_name FROM public.profiles WHERE id = v_t.decided_by),
    'submittedAt', v_t.submitted_at, 'decidedAt', v_t.decided_at, 'decisionNote', v_t.decision_note,
    'withdrawnReason', v_t.withdrawn_reason, 'createdAt', v_t.created_at, 'updatedAt', v_t.updated_at,
    'requests', COALESCE((SELECT jsonb_agg(public._tn_request_brief(s) || jsonb_build_object('released', r.released_at IS NOT NULL)
                            ORDER BY s.created_at)
                            FROM public.training_need_analysis_requests r JOIN public.review_subjects s ON s.id = r.subject_id
                           WHERE r.analysis_id = v_t.id), '[]'::jsonb),
    'problem', CASE WHEN v_t.status IN ('draft', 'returned', 'submitted') THEN v_problem END,
    'mine', v_is_author,
    'canEdit', v_is_author AND public._tn_can_operate(v_uid) AND v_t.status IN ('draft', 'returned'),
    'canSubmit', v_is_author AND public._tn_can_operate(v_uid) AND v_t.status IN ('draft', 'returned') AND v_problem IS NULL,
    'canWithdraw', v_t.status IN ('draft', 'returned', 'submitted')
                   AND ((v_is_author AND public._tn_can_operate(v_uid)) OR public._can_decide_review(v_uid)),
    'canDecide', v_can_decide,
    'decideBlockedReason', CASE
      WHEN NOT public._can_decide_review(v_uid) OR v_t.status <> 'submitted' THEN NULL
      WHEN v_uid = v_t.created_by OR v_uid = v_t.submitted_by THEN 'author'
      WHEN v_conflict THEN 'participant' END);
END $$;

-- Open training requests an author may group, most similar to the TNA title first.
CREATE OR REPLACE FUNCTION public.tna_candidate_requests(_analysis_id uuid, _search text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_basis text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF char_length(COALESCE(_search, '')) > 200 THEN RAISE EXCEPTION 'search_too_long'; END IF;
  v_basis := COALESCE(NULLIF(btrim(COALESCE(_search, '')), ''), (SELECT title FROM public.training_need_analyses WHERE id = _analysis_id), '');
  RETURN COALESCE((SELECT jsonb_agg(x.brief || jsonb_build_object('similarity', x.sim, 'inThis', x.in_this) ORDER BY x.in_this DESC, x.sim DESC, x.created_at DESC)
    FROM (SELECT public._tn_request_brief(s) AS brief, s.created_at,
                 public._dup_similarity(public._dup_words(v_basis), public._dup_words(s.title)) AS sim,
                 EXISTS (SELECT 1 FROM public.training_need_analysis_requests r
                          WHERE r.subject_id = s.id AND r.released_at IS NULL AND r.analysis_id = _analysis_id) AS in_this
            FROM public.review_subjects s
           WHERE s.kind = 'training_need' AND s.current_status IN ('pending', 'under_review', 'decision_pending')
             AND NOT EXISTS (SELECT 1 FROM public.training_need_analysis_requests r
                              WHERE r.subject_id = s.id AND r.released_at IS NULL AND r.analysis_id IS DISTINCT FROM _analysis_id)
           ORDER BY s.created_at DESC LIMIT 200) x), '[]'::jsonb);
END $$;

-- Course offerings that may be recommended (Referral / Link ke Course Offering existing).
CREATE OR REPLACE FUNCTION public.tna_offering_options()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'code', o.offering_code, 'title', o.offering_title,
      'learningModel', o.learning_model, 'courseTitle', c.title) ORDER BY o.offering_title)
    FROM public.course_offerings o LEFT JOIN public.master_courses c ON c.id = o.master_course_id
   WHERE o.status = 'published' AND o.publication_held_at IS NULL), '[]'::jsonb);
END $$;

-- The TNA a request belongs to (for the request page).
CREATE OR REPLACE FUNCTION public.tna_for_request(_subject_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT jsonb_build_object('id', t.id, 'reference', public._tna_reference(t.id, t.created_at), 'title', t.title,
                 'status', t.status, 'recommendation', t.recommendation)
            FROM public.training_need_analysis_requests r JOIN public.training_need_analyses t ON t.id = r.analysis_id
           WHERE r.subject_id = _subject_id AND r.released_at IS NULL LIMIT 1);
END $$;

-- ------------------------------------------------------------------ writes
CREATE OR REPLACE FUNCTION public.tna_create(_title text, _subject_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_title text := btrim(COALESCE(_title, '')); v_id uuid; v_ids uuid[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_operate(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF char_length(v_title) NOT BETWEEN 3 AND 200 OR v_title ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'tna_title_invalid'; END IF;
  SELECT COALESCE(array_agg(DISTINCT x ORDER BY x), '{}') INTO v_ids FROM unnest(COALESCE(_subject_ids, '{}')) x WHERE x IS NOT NULL;
  IF cardinality(v_ids) = 0 THEN RAISE EXCEPTION 'tna_requests_required'; END IF;

  -- Double click / two devices: the same author, title and requests within 10 minutes is the same TNA.
  PERFORM pg_advisory_xact_lock(hashtextextended('tna_create:' || v_uid::text, 0));
  SELECT t.id INTO v_id FROM public.training_need_analyses t
   WHERE t.created_by = v_uid AND t.status = 'draft' AND t.title = v_title AND t.created_at > now() - interval '10 minutes'
     AND (SELECT COALESCE(array_agg(r.subject_id ORDER BY r.subject_id), '{}') FROM public.training_need_analysis_requests r
           WHERE r.analysis_id = t.id AND r.released_at IS NULL) = v_ids
   ORDER BY t.created_at DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  INSERT INTO public.training_need_analyses (title, created_by) VALUES (v_title, v_uid) RETURNING id INTO v_id;
  PERFORM public._tna_add_requests(v_id, v_ids, v_uid);
  PERFORM public.log_governance_event('tna_created', v_uid, NULL, 'training_need_analysis', v_id::text, NULL,
    jsonb_build_object('title', v_title, 'requests', to_jsonb(v_ids)));
  RETURN v_id;
END $$;

-- Save the TNA record and recommendation (author, draft/returned). Missing keys keep their value.
CREATE OR REPLACE FUNCTION public.tna_save(_id uuid, _fields jsonb, _expected_updated_at timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE; v_now timestamptz := clock_timestamp();
  v_rec text; v_off uuid; v_est integer; v_title text;
  f_text constant text[] := ARRAY['title', 'summary', 'competencyGap', 'targetParticipants', 'priority', 'recommendation',
                                  'proposedCourseTitle', 'recommendationNote', 'recommendedOfferingId'];
  k text;
BEGIN
  v_t := public._tna_lock_for_author(_id, _expected_updated_at);
  IF jsonb_typeof(_fields) IS DISTINCT FROM 'object' OR octet_length(_fields::text) > 20000 THEN RAISE EXCEPTION 'tna_fields_invalid'; END IF;
  FOREACH k IN ARRAY f_text LOOP
    IF _fields ? k AND jsonb_typeof(_fields->k) NOT IN ('string', 'null') THEN RAISE EXCEPTION 'tna_fields_invalid'; END IF;
  END LOOP;

  IF _fields ? 'title' THEN
    v_title := btrim(COALESCE(_fields->>'title', ''));
    IF char_length(v_title) NOT BETWEEN 3 AND 200 OR v_title ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'tna_title_invalid'; END IF;
    v_t.title := v_title;
  END IF;
  IF _fields ? 'summary' THEN v_t.summary := NULLIF(btrim(COALESCE(_fields->>'summary', '')), ''); END IF;
  IF _fields ? 'competencyGap' THEN v_t.competency_gap := NULLIF(btrim(COALESCE(_fields->>'competencyGap', '')), ''); END IF;
  IF _fields ? 'targetParticipants' THEN v_t.target_participants := NULLIF(btrim(COALESCE(_fields->>'targetParticipants', '')), ''); END IF;
  IF _fields ? 'recommendationNote' THEN v_t.recommendation_note := NULLIF(btrim(COALESCE(_fields->>'recommendationNote', '')), ''); END IF;
  IF _fields ? 'participantEstimate' THEN
    IF jsonb_typeof(_fields->'participantEstimate') = 'null' THEN v_t.participant_estimate := NULL;
    ELSIF jsonb_typeof(_fields->'participantEstimate') <> 'number' OR (_fields->>'participantEstimate') !~ '^\d{1,6}$' THEN
      RAISE EXCEPTION 'tna_estimate_invalid';
    ELSE
      v_est := (_fields->>'participantEstimate')::integer;
      IF v_est NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'tna_estimate_invalid'; END IF;
      v_t.participant_estimate := v_est;
    END IF;
  END IF;
  IF _fields ? 'priority' THEN
    v_t.priority := NULLIF(_fields->>'priority', '');
    IF v_t.priority IS NOT NULL AND v_t.priority NOT IN ('high', 'medium', 'low') THEN RAISE EXCEPTION 'tna_priority_invalid'; END IF;
  END IF;
  IF _fields ? 'recommendation' THEN
    v_rec := NULLIF(_fields->>'recommendation', '');
    IF v_rec IS NOT NULL AND v_rec NOT IN ('existing_offering', 'new_master_course', 'close') THEN RAISE EXCEPTION 'tna_recommendation_invalid'; END IF;
    v_t.recommendation := v_rec;
  END IF;
  IF _fields ? 'recommendedOfferingId' THEN
    BEGIN
      v_off := NULLIF(_fields->>'recommendedOfferingId', '')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'tna_offering_not_available';
    END;
    IF v_off IS NOT NULL AND NOT public._tn_offering_available(v_off) THEN RAISE EXCEPTION 'tna_offering_not_available'; END IF;
    v_t.recommended_offering_id := v_off;
  END IF;
  IF _fields ? 'proposedCourseTitle' THEN v_t.proposed_course_title := NULLIF(btrim(COALESCE(_fields->>'proposedCourseTitle', '')), ''); END IF;

  -- Fields that do not belong to the chosen recommendation are cleared.
  IF v_t.recommendation IS DISTINCT FROM 'existing_offering' THEN v_t.recommended_offering_id := NULL; END IF;
  IF v_t.recommendation IS DISTINCT FROM 'new_master_course' THEN v_t.proposed_course_title := NULL; END IF;

  IF char_length(COALESCE(v_t.summary, '')) > 4000 OR char_length(COALESCE(v_t.competency_gap, '')) > 4000
     OR char_length(COALESCE(v_t.target_participants, '')) > 500 OR char_length(COALESCE(v_t.proposed_course_title, '')) > 200
     OR char_length(COALESCE(v_t.recommendation_note, '')) > 2000 THEN
    RAISE EXCEPTION 'tna_field_too_long';
  END IF;

  UPDATE public.training_need_analyses
     SET title = v_t.title, summary = v_t.summary, competency_gap = v_t.competency_gap,
         target_participants = v_t.target_participants, participant_estimate = v_t.participant_estimate,
         priority = v_t.priority, recommendation = v_t.recommendation, recommended_offering_id = v_t.recommended_offering_id,
         proposed_course_title = v_t.proposed_course_title, recommendation_note = v_t.recommendation_note, updated_at = v_now
   WHERE id = _id;
  RETURN v_now;
END $$;

CREATE OR REPLACE FUNCTION public.tna_set_requests(_id uuid, _add uuid[], _remove uuid[], _expected_updated_at timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE; v_now timestamptz := clock_timestamp(); v_id uuid;
BEGIN
  v_t := public._tna_lock_for_author(_id, _expected_updated_at);
  FOR v_id IN SELECT DISTINCT x FROM unnest(COALESCE(_remove, '{}')) x WHERE x IS NOT NULL LOOP
    DELETE FROM public.training_need_analysis_requests WHERE analysis_id = _id AND subject_id = v_id AND released_at IS NULL;
    IF FOUND THEN
      PERFORM public.log_governance_event('tna_request_unlinked', v_uid, v_id, 'training_need_analysis', _id::text,
        jsonb_build_object('analysis_id', _id), NULL);
    END IF;
  END LOOP;
  PERFORM public._tna_add_requests(_id, _add, v_uid);
  UPDATE public.training_need_analyses SET updated_at = v_now WHERE id = _id;
  RETURN v_now;
END $$;

CREATE OR REPLACE FUNCTION public.tna_submit(_id uuid, _expected_updated_at timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE; v_now timestamptz := clock_timestamp(); v_problem text;
BEGIN
  v_t := public._tna_lock_for_author(_id, _expected_updated_at);
  v_problem := public._tna_problem(v_t);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem; END IF;
  UPDATE public.training_need_analyses
     SET status = 'submitted', submitted_by = v_uid, submitted_at = v_now, updated_at = v_now
   WHERE id = _id;
  PERFORM public.log_governance_event('tna_submitted', v_uid, r.subject_id, 'training_need_analysis', _id::text,
      jsonb_build_object('status', v_t.status), jsonb_build_object('status', 'submitted', 'recommendation', v_t.recommendation))
    FROM public.training_need_analysis_requests r WHERE r.analysis_id = _id AND r.released_at IS NULL;
  RETURN v_now;
END $$;

-- Cancel a TNA: its author (any open status) or a decider. The requests are released.
CREATE OR REPLACE FUNCTION public.tna_withdraw(_id uuid, _reason text, _expected_updated_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE; v_reason text := btrim(COALESCE(_reason, ''));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_t FROM public.training_need_analyses WHERE id = _id FOR UPDATE;
  IF v_t.id IS NULL THEN RAISE EXCEPTION 'tna_not_found'; END IF;
  IF NOT ((v_t.created_by = v_uid AND public._tn_can_operate(v_uid)) OR public._can_decide_review(v_uid)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_t.status NOT IN ('draft', 'returned', 'submitted') THEN RAISE EXCEPTION 'tna_not_editable'; END IF;
  IF _expected_updated_at IS NULL OR _expected_updated_at <> v_t.updated_at THEN RAISE EXCEPTION 'tna_stale'; END IF;
  IF char_length(v_reason) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'tna_reason_required'; END IF;
  UPDATE public.training_need_analyses SET status = 'withdrawn', withdrawn_reason = v_reason, updated_at = clock_timestamp() WHERE id = _id;
  UPDATE public.training_need_analysis_requests SET released_at = now() WHERE analysis_id = _id AND released_at IS NULL;
  PERFORM public.log_governance_event('tna_withdrawn', v_uid, NULL, 'training_need_analysis', _id::text,
    jsonb_build_object('status', v_t.status), jsonb_build_object('status', 'withdrawn', 'reason', v_reason));
END $$;

-- Approval of the recommendation (Approver/Admin, another person). 'approve' decides
-- every request in the TNA at once; 'return' sends it back to its author.
CREATE OR REPLACE FUNCTION public.tna_decide(_id uuid, _decision text, _note text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE; v_note text := NULLIF(btrim(COALESCE(_note, '')), '');
  v_problem text; v_s public.review_subjects%ROWTYPE; v_ref text; v_rationale text; v_decision text; v_dec_id uuid;
  v_off public.course_offerings%ROWTYPE; v_now timestamptz := clock_timestamp(); v_n integer := 0; v_outcome jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _decision IS NULL OR _decision NOT IN ('approve', 'return') THEN RAISE EXCEPTION 'tna_decision_invalid'; END IF;
  SELECT * INTO v_t FROM public.training_need_analyses WHERE id = _id FOR UPDATE;
  IF v_t.id IS NULL THEN RAISE EXCEPTION 'tna_not_found'; END IF;
  IF v_t.status <> 'submitted' THEN RAISE EXCEPTION 'tna_not_submitted'; END IF;
  IF _expected_updated_at IS NULL OR _expected_updated_at <> v_t.updated_at THEN RAISE EXCEPTION 'tna_stale'; END IF;
  IF v_uid = v_t.created_by OR v_uid = v_t.submitted_by THEN RAISE EXCEPTION 'tna_self_decision'; END IF;
  IF char_length(COALESCE(v_note, '')) > 2000 THEN RAISE EXCEPTION 'tna_field_too_long'; END IF;

  IF _decision = 'return' THEN
    IF char_length(COALESCE(v_note, '')) < 10 THEN RAISE EXCEPTION 'tna_return_note_required'; END IF;
    UPDATE public.training_need_analyses
       SET status = 'returned', decision_note = v_note, decided_by = v_uid, decided_at = v_now, updated_at = v_now
     WHERE id = _id;
    PERFORM public.log_governance_event('tna_returned', v_uid, NULL, 'training_need_analysis', _id::text,
      jsonb_build_object('status', 'submitted'), jsonb_build_object('status', 'returned', 'note', v_note));
    RETURN jsonb_build_object('status', 'returned');
  END IF;

  -- The requests may have changed since submission (withdrawn, returned, reviewed again).
  v_problem := public._tna_problem(v_t);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION 'tna_request_changed: %', v_problem; END IF;

  v_ref := public._tna_reference(v_t.id, v_t.created_at);
  SELECT * INTO v_off FROM public.course_offerings WHERE id = v_t.recommended_offering_id;
  v_decision := CASE WHEN v_t.recommendation = 'close' THEN 'reject' ELSE 'approve' END;
  -- Requester-facing text (Academy pages are in English); the note is the author's reason.
  v_rationale := CASE v_t.recommendation
    WHEN 'existing_offering' THEN 'Training Needs Analysis ' || v_ref || ': your need can be met by the existing BARUNA programme "'
                                  || v_off.offering_title || '". ' || v_t.recommendation_note
    WHEN 'new_master_course' THEN 'Training Needs Analysis ' || v_ref || ': BARUNA will prepare a new programme ("'
                                  || v_t.proposed_course_title || '") for this need. ' || v_t.recommendation_note
    ELSE 'Training Needs Analysis ' || v_ref || ': this request will not be followed up. ' || v_t.recommendation_note END;

  FOR v_s IN SELECT s.* FROM public.training_need_analysis_requests r
               JOIN public.review_subjects s ON s.id = r.subject_id
              WHERE r.analysis_id = _id AND r.released_at IS NULL ORDER BY s.id FOR UPDATE OF s LOOP
    IF v_s.submitted_by = v_uid THEN RAISE EXCEPTION 'tna_decider_is_requester: %', v_s.title; END IF;
    IF EXISTS (SELECT 1 FROM public.review_records WHERE subject_id = v_s.id AND reviewer_id = v_uid AND status = 'submitted') THEN
      RAISE EXCEPTION 'tna_decider_reviewed_request: %', v_s.title;
    END IF;
    INSERT INTO public.review_decisions (subject_id, decided_by, decision, rationale)
      VALUES (v_s.id, v_uid, v_decision, v_rationale) RETURNING id INTO v_dec_id;
    UPDATE public.review_subjects
       SET current_status = CASE WHEN v_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
           metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('tna', jsonb_build_object(
             'analysisId', v_t.id, 'reference', v_ref, 'recommendation', v_t.recommendation,
             'offeringId', v_off.id, 'offeringCode', v_off.offering_code, 'offeringTitle', v_off.offering_title,
             'proposedCourseTitle', v_t.proposed_course_title, 'decidedAt', v_now))
     WHERE id = v_s.id;
    PERFORM public.log_governance_event('decision_' || v_decision, v_uid, v_s.id, 'review_decision', v_dec_id::text,
      jsonb_build_object('previous_status', v_s.current_status),
      jsonb_build_object('decision', v_decision, 'rationale', v_rationale, 'tna_id', v_t.id, 'recommendation', v_t.recommendation));
    v_n := v_n + 1;
  END LOOP;

  UPDATE public.training_need_analyses
     SET status = 'approved', decision_note = v_note, decided_by = v_uid, decided_at = v_now, updated_at = v_now
   WHERE id = _id
  RETURNING * INTO v_t;
  v_outcome := public._tna_apply_outcome(v_t, v_uid);
  PERFORM public.log_governance_event('tna_approved', v_uid, NULL, 'training_need_analysis', _id::text,
    jsonb_build_object('status', 'submitted'),
    jsonb_build_object('status', 'approved', 'recommendation', v_t.recommendation, 'requests', v_n, 'outcome', v_outcome));
  RETURN jsonb_build_object('status', 'approved', 'requests', v_n, 'outcome', v_outcome);
END $$;

DO $$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'tna_list()', 'tna_get(uuid)', 'tna_candidate_requests(uuid, text)', 'tna_offering_options()', 'tna_for_request(uuid)',
    'tna_create(text, uuid[])', 'tna_save(uuid, jsonb, timestamptz)', 'tna_set_requests(uuid, uuid[], uuid[], timestamptz)',
    'tna_submit(uuid, timestamptz)', 'tna_withdraw(uuid, text, timestamptz)', 'tna_decide(uuid, text, text, timestamptz)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', fn);
  END LOOP;
END $$;

COMMIT;

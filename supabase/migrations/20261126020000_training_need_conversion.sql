-- ============================================================================
-- Request a Training #2b: tindak lanjut rekomendasi TNA yang disetujui (Slide 25)
-- ============================================================================
-- Lanjutan #2a (20261126010000). Slide 25 sesudah "Approval Rekomendasi":
--   Perlu program baru? Ya  -> Conversion ke Master Course Draft (Candidate Master
--                              Course Draft -> Master Course Record).
--                       Tidak -> Referral / Link ke Course Offering existing.
--   -> Notifikasi ke pengguna.
--
-- Keputusan pemilik proyek (26 Nov 2026, "ikuti usulan"): program baru dibuat
-- sebagai draf Master Course di Program Academy atas nama penyusun TNA, lalu
-- dilengkapi (kode, modul) dan disetujui orang lain lewat alur Master Course yang
-- sudah ada (PB-ACA-01, Slide 20). Draf tidak pernah langsung aktif.
--
-- Perubahan:
-- * academy_program_drafts.source_tna_id dan training_need_analyses.result_program_draft_id.
-- * _tna_apply_outcome: rekomendasi "program baru" membuat draf Master Course
--   (judul usulan, deskripsi dari ringkasan dan kesenjangan kompetensi). Pemilik draf
--   = penyusun TNA bila ia masih boleh mengelola program, selain itu penyetuju.
--   Rujukan ke Course Offering yang ada sudah tercatat di #2a (metadata.tna di
--   setiap permintaan + recommended_offering_id).
-- * tna_outcome(_id): hasil tindak lanjut untuk konsol (draf, status, course jadi,
--   offering tayang dari course itu).
-- * my_training_request_outcome(_subject_id): untuk pemohon sendiri; tautan ke
--   program yang direkomendasikan, atau tahap program baru yang sedang disiapkan
--   beserta offering-nya begitu tayang.

BEGIN;

ALTER TABLE public.academy_program_drafts
  ADD COLUMN IF NOT EXISTS source_tna_id uuid REFERENCES public.training_need_analyses(id) ON DELETE SET NULL;
ALTER TABLE public.training_need_analyses
  ADD COLUMN IF NOT EXISTS result_program_draft_id uuid REFERENCES public.academy_program_drafts(id) ON DELETE SET NULL;
-- One Candidate Master Course Draft per TNA.
CREATE UNIQUE INDEX IF NOT EXISTS academy_program_drafts_source_tna_uidx
  ON public.academy_program_drafts (source_tna_id) WHERE source_tna_id IS NOT NULL;

-- Where a published offering is followed (same rule as program_overview 'path').
CREATE OR REPLACE FUNCTION public._tn_offering_brief(_offering_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', o.id, 'code', o.offering_code, 'title', o.offering_title,
    'available', public._tn_offering_available(o.id),
    'path', CASE WHEN o.learning_engine_version = 'shared_v1' THEN COALESCE(o.shared_learn_path, '/academy/course/' || o.offering_code)
                 ELSE o.legacy_learn_path END)
    FROM public.course_offerings o WHERE o.id = _offering_id
$$;
REVOKE ALL ON FUNCTION public._tn_offering_brief(uuid) FROM PUBLIC, anon, authenticated;

-- Candidate Master Course Draft and what became of it.
CREATE OR REPLACE FUNCTION public._tn_program_brief(_draft_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'draftId', d.id, 'draftStatus', d.status,
    'title', COALESCE(NULLIF(btrim(d.payload->>'title'), ''), '(tanpa judul)'),
    'owner', (SELECT display_name FROM public.profiles WHERE id = d.created_by),
    'stage', CASE WHEN d.status IN ('draft', 'revision_requested') THEN 'preparing'
                  WHEN d.status = 'submitted' THEN 'in_review'
                  WHEN d.status = 'approved' THEN 'approved' ELSE 'stopped' END,
    'course', (SELECT jsonb_build_object('id', c.id, 'code', c.course_code, 'title', c.title, 'status', c.status)
                 FROM public.master_courses c WHERE d.status = 'approved' AND c.id = d.result_id),
    'offerings', COALESCE((SELECT jsonb_agg(public._tn_offering_brief(o.id) ORDER BY o.created_at DESC)
                             FROM public.course_offerings o
                            WHERE d.status = 'approved' AND o.master_course_id = d.result_id
                              AND public._tn_offering_available(o.id)), '[]'::jsonb))
    FROM public.academy_program_drafts d WHERE d.id = _draft_id
$$;
REVOKE ALL ON FUNCTION public._tn_program_brief(uuid) FROM PUBLIC, anon, authenticated;

-- Replaces the #2a version: "program baru" opens a Master Course draft.
CREATE OR REPLACE FUNCTION public._tna_apply_outcome(_t public.training_need_analyses, _uid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_draft uuid; v_desc text;
BEGIN
  IF _t.recommendation <> 'new_master_course' THEN
    RETURN jsonb_build_object('recommendation', _t.recommendation, 'offeringId', _t.recommended_offering_id);
  END IF;
  SELECT id INTO v_draft FROM public.academy_program_drafts WHERE source_tna_id = _t.id;
  IF v_draft IS NULL THEN
    v_owner := CASE WHEN _t.created_by IS NOT NULL AND public._program_can_manage(_t.created_by) THEN _t.created_by ELSE _uid END;
    v_desc := left(btrim(_t.summary) || E'\n\nKesenjangan kompetensi: ' || btrim(_t.competency_gap)
                   || E'\n\nSasaran peserta: ' || btrim(_t.target_participants)
                   || ' (perkiraan ' || _t.participant_estimate || ' orang).', 4000);
    INSERT INTO public.academy_program_drafts (kind, target_id, base_version, payload, created_by, source_tna_id)
    VALUES ('master_course', NULL, NULL,
            jsonb_build_object('title', btrim(_t.proposed_course_title), 'description', v_desc, 'language', 'en',
                               'learning_template_code', 'knowledge_course', 'modules', '[]'::jsonb),
            v_owner, _t.id)
    RETURNING id INTO v_draft;
    PERFORM public.log_governance_event('program_draft_opened', _uid, NULL, 'academy_program_draft', v_draft::text,
      NULL, jsonb_build_object('kind', 'master_course', 'source_tna_id', _t.id, 'owner', v_owner));
  END IF;
  UPDATE public.training_need_analyses SET result_program_draft_id = v_draft WHERE id = _t.id;
  -- The requests point at the draft too (the requester's page follows it).
  UPDATE public.review_subjects s
     SET metadata = jsonb_set(COALESCE(s.metadata, '{}'::jsonb), '{tna,programDraftId}', to_jsonb(v_draft))
    FROM public.training_need_analysis_requests r
   WHERE r.analysis_id = _t.id AND r.released_at IS NULL AND s.id = r.subject_id AND s.metadata ? 'tna';
  RETURN jsonb_build_object('recommendation', _t.recommendation, 'programDraftId', v_draft, 'owner', v_owner);
END $$;
REVOKE ALL ON FUNCTION public._tna_apply_outcome(public.training_need_analyses, uuid) FROM PUBLIC, anon, authenticated;

-- Console: the follow-up of an approved TNA.
CREATE OR REPLACE FUNCTION public.tna_outcome(_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_t public.training_need_analyses%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._tn_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_t FROM public.training_need_analyses WHERE id = _id;
  IF v_t.id IS NULL THEN RAISE EXCEPTION 'tna_not_found'; END IF;
  RETURN jsonb_build_object(
    'status', v_t.status, 'recommendation', v_t.recommendation,
    'offering', CASE WHEN v_t.recommendation = 'existing_offering' THEN public._tn_offering_brief(v_t.recommended_offering_id) END,
    'program', CASE WHEN v_t.result_program_draft_id IS NOT NULL THEN public._tn_program_brief(v_t.result_program_draft_id) END,
    'canOpenProgram', public._program_can_manage(v_uid));
END $$;

-- Requester: what BARUNA recommended for their own request.
CREATE OR REPLACE FUNCTION public.my_training_request_outcome(_subject_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_s public.review_subjects%ROWTYPE; v_tna jsonb; v_draft uuid; v_prog jsonb; v_new jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_s FROM public.review_subjects WHERE id = _subject_id;
  IF v_s.id IS NULL OR v_s.submitted_by IS DISTINCT FROM v_uid OR v_s.kind <> 'training_need' THEN RAISE EXCEPTION 'subject_not_found'; END IF;
  v_tna := v_s.metadata->'tna';
  IF v_tna IS NULL OR jsonb_typeof(v_tna) <> 'object' THEN RETURN NULL; END IF;
  IF v_tna->>'recommendation' = 'new_master_course' THEN
    BEGIN v_draft := NULLIF(v_tna->>'programDraftId', '')::uuid; EXCEPTION WHEN invalid_text_representation THEN v_draft := NULL; END;
    v_prog := CASE WHEN v_draft IS NOT NULL THEN public._tn_program_brief(v_draft) END;
    -- Only the stage, the approved course title and its open offerings: not the internal draft.
    v_new := jsonb_build_object('title', v_tna->>'proposedCourseTitle',
      'stage', COALESCE(v_prog->>'stage', 'preparing'),
      'courseTitle', v_prog#>>'{course,title}',
      'offerings', COALESCE(v_prog->'offerings', '[]'::jsonb));
  END IF;
  RETURN jsonb_build_object(
    'reference', v_tna->>'reference', 'recommendation', v_tna->>'recommendation', 'decidedAt', v_tna->>'decidedAt',
    'offering', CASE WHEN v_tna->>'recommendation' = 'existing_offering' AND v_tna->>'offeringId' IS NOT NULL
                     THEN public._tn_offering_brief((v_tna->>'offeringId')::uuid) END,
    'newProgramme', v_new);
END $$;

REVOKE ALL ON FUNCTION public.tna_outcome(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tna_outcome(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.my_training_request_outcome(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_training_request_outcome(uuid) TO authenticated;

COMMIT;

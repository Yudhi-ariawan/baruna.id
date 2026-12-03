-- ============================================================================
-- Sertifikat modul mandiri lewat persetujuan (PB-ACA-05, Slide 24; backlog FB-20)
-- ============================================================================
-- Sebelumnya: peserta yang lulus kuis akhir modul mandiri langsung mendapat PDF yang
-- dibuat di browser, tanpa persetujuan, dengan nomor yang sama untuk semua orang
-- (B.589/BDA/RSDM.510/V/2026) dan tanpa catatan di server.
--
-- Sekarang (keputusan pemilik proyek 3 Des 2026):
--   1. Peserta lulus kuis (self_paced_enrollments.completion_source = 'server_quiz').
--   2. Peserta memeriksa identitasnya; perbaikan disimpan ke biodata resmi
--      (participant_biodata_save) lalu mengajukan sertifikat. Identitas diambil
--      SERVER dari participant_biodata saat pengajuan, bukan dari browser.
--   3. Approver/Admin/Super Admin memutuskan di Persetujuan Kelulusan:
--      Setujui (sertifikat terbit, nomor unik, identitas dibekukan) atau
--      Minta perbaikan data (peserta memperbaiki lalu mengajukan ulang).
--      Operator dan Reviewer hanya melihat (sama dengan Course Offering).
--   4. Nomor sertifikat bisa diverifikasi publik (verify_certificate), nama disamarkan.
-- Semua keputusan tercatat di audit trail (log_governance_event).

BEGIN;

CREATE SEQUENCE IF NOT EXISTS public.module_certificate_serial_seq;

CREATE TABLE IF NOT EXISTS public.module_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.module_registry(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending_review', 'data_fix', 'approved')),
  score numeric,
  passed_at timestamptz,
  -- Identitas saat pengajuan; tidak berubah lagi setelah disetujui.
  identity jsonb NOT NULL,
  identity_changed boolean NOT NULL DEFAULT false,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text,
  certificate_number text UNIQUE,
  issued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, module_id),
  CHECK ((status = 'approved') = (certificate_number IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS module_completions_status_idx ON public.module_completions (status, updated_at DESC);

ALTER TABLE public.module_completions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.module_completions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.module_completions TO authenticated;
GRANT ALL ON public.module_completions TO service_role;
DROP POLICY IF EXISTS module_completions_own_read ON public.module_completions;
CREATE POLICY module_completions_own_read ON public.module_completions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Identitas dari biodata resmi (participant_biodata); NULL bila belum ada.
CREATE OR REPLACE FUNCTION public._module_identity_snapshot(_uid uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
           'nama', b.nama, 'nip', b.nip, 'tempatLahir', b.tempat_lahir, 'tanggalLahir', b.tanggal_lahir,
           'jabatan', b.jabatan, 'pangkatGolongan', b.pangkat_golongan, 'instansiUnitKerja', b.instansi_unit_kerja,
           'unitEselon1', b.unit_eselon_1, 'fotoUrl', b.foto_url)
    FROM public.participant_biodata b
   WHERE b.user_id = _uid AND COALESCE(btrim(b.nama), '') <> ''
$$;

-- Bukti lulus kuis akhir modul yang dicatat server.
CREATE OR REPLACE FUNCTION public._module_passed(_uid uuid, _module_id uuid)
RETURNS public.self_paced_enrollments LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.self_paced_enrollments
   WHERE user_id = _uid AND code = _module_id::text AND completed AND completion_source = 'server_quiz'
   LIMIT 1
$$;

-- ------------------------------------------------------------- pengajuan peserta
-- Dipanggil server function (service role) dengan id pengguna dari sesi.
CREATE OR REPLACE FUNCTION public.module_certificate_submit(_uid uuid, _module_id uuid, _identity_changed boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_pass public.self_paced_enrollments; v_identity jsonb; v_row public.module_completions; v_before jsonb;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.module_registry WHERE id = _module_id) THEN RAISE EXCEPTION 'module_not_found'; END IF;
  v_pass := public._module_passed(_uid, _module_id);
  IF v_pass.id IS NULL THEN RAISE EXCEPTION 'module_not_passed'; END IF;
  v_identity := public._module_identity_snapshot(_uid);
  IF v_identity IS NULL THEN RAISE EXCEPTION 'biodata_required'; END IF;

  -- Serialise two tabs / double clicks of the same participant on the same module.
  PERFORM pg_advisory_xact_lock(hashtextextended('module_certificate:' || _uid::text || ':' || _module_id::text, 0));
  SELECT * INTO v_row FROM public.module_completions WHERE user_id = _uid AND module_id = _module_id FOR UPDATE;
  IF v_row.status = 'approved' THEN RAISE EXCEPTION 'certificate_already_issued'; END IF;
  v_before := CASE WHEN v_row.id IS NULL THEN NULL ELSE jsonb_build_object('status', v_row.status, 'identity', v_row.identity) END;

  INSERT INTO public.module_completions AS c (user_id, module_id, status, score, passed_at, identity, identity_changed, submitted_at, updated_at)
  VALUES (_uid, _module_id, 'pending_review', v_pass.score, v_pass.completed_at, v_identity, COALESCE(_identity_changed, false), now(), clock_timestamp())
  ON CONFLICT (user_id, module_id) DO UPDATE SET
    status = 'pending_review', score = EXCLUDED.score, passed_at = EXCLUDED.passed_at, identity = EXCLUDED.identity,
    identity_changed = c.identity_changed OR EXCLUDED.identity_changed, submitted_at = now(), updated_at = clock_timestamp()
  RETURNING * INTO v_row;

  PERFORM public.log_governance_event('module_certificate_requested', _uid, NULL, 'module_completion', v_row.id::text,
    v_before, jsonb_build_object('status', 'pending_review', 'identity', v_identity, 'identity_changed', v_row.identity_changed));
  RETURN jsonb_build_object('id', v_row.id, 'status', v_row.status);
END $$;

-- ------------------------------------------------------------- keputusan
CREATE OR REPLACE FUNCTION public._module_completion_decide_one(_id uuid, _decision text, _note text, _uid uuid, _expected timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row public.module_completions; v_note text := NULLIF(btrim(COALESCE(_note, '')), ''); v_serial text;
BEGIN
  SELECT * INTO v_row FROM public.module_completions WHERE id = _id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'completion_not_found'; END IF;
  IF v_row.user_id = _uid THEN RAISE EXCEPTION 'completion_self_decision_forbidden'; END IF;
  IF v_row.status = 'approved' THEN RAISE EXCEPTION 'completion_already_decided'; END IF;
  IF v_row.status <> 'pending_review' THEN RAISE EXCEPTION 'completion_not_pending'; END IF;
  IF _expected IS NOT NULL AND _expected <> v_row.updated_at THEN RAISE EXCEPTION 'completion_stale'; END IF;
  IF char_length(COALESCE(v_note, '')) > 2000 THEN RAISE EXCEPTION 'completion_note_too_long'; END IF;

  IF _decision = 'data_fix' THEN
    IF v_note IS NULL OR char_length(v_note) < 5 THEN RAISE EXCEPTION 'completion_note_required'; END IF;
    UPDATE public.module_completions SET status = 'data_fix', decided_by = _uid, decided_at = clock_timestamp(),
           decision_note = v_note, updated_at = clock_timestamp() WHERE id = _id;
    PERFORM public.log_governance_event('module_certificate_data_fix', _uid, NULL, 'module_completion', _id::text,
      jsonb_build_object('status', v_row.status), jsonb_build_object('status', 'data_fix', 'note', v_note));
    RETURN jsonb_build_object('id', _id, 'status', 'data_fix');
  ELSIF _decision IS DISTINCT FROM 'approve' THEN
    RAISE EXCEPTION 'completion_decision_invalid';
  END IF;

  -- The pass is re-checked: a record removed after the request must not get a certificate.
  IF (public._module_passed(v_row.user_id, v_row.module_id)).id IS NULL THEN RAISE EXCEPTION 'module_not_passed'; END IF;
  -- Temporary format until the official numbering is decided (Gap Matrix B17); the
  -- random suffix keeps numbers from being enumerated on the public verification page.
  v_serial := 'BARUNA-MODUL-' || to_char(now(), 'YYYY') || '-'
              || lpad(nextval('public.module_certificate_serial_seq')::text, 6, '0') || '-'
              || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  UPDATE public.module_completions
     SET status = 'approved', certificate_number = v_serial, issued_at = clock_timestamp(), decided_by = _uid,
         decided_at = clock_timestamp(), decision_note = v_note, updated_at = clock_timestamp()
   WHERE id = _id;
  PERFORM public.log_governance_event('module_certificate_issued', _uid, NULL, 'module_completion', _id::text,
    jsonb_build_object('status', v_row.status),
    jsonb_build_object('status', 'approved', 'certificate_number', v_serial, 'identity', v_row.identity));
  RETURN jsonb_build_object('id', _id, 'status', 'approved', 'certificate_number', v_serial);
END $$;

CREATE OR REPLACE FUNCTION public.module_completion_decide(_id uuid, _decision text, _note text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _expected_updated_at IS NULL THEN RAISE EXCEPTION 'completion_stale'; END IF;
  RETURN public._module_completion_decide_one(_id, _decision, _note, v_uid, _expected_updated_at);
END $$;

CREATE OR REPLACE FUNCTION public.module_completion_decide_many(_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_id uuid; v_ok integer := 0; v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _ids IS NULL OR array_length(_ids, 1) IS NULL THEN RAISE EXCEPTION 'completion_selection_empty'; END IF;
  IF array_length(_ids, 1) > 200 THEN RAISE EXCEPTION 'completion_selection_too_many'; END IF;
  FOREACH v_id IN ARRAY (SELECT array_agg(DISTINCT x) FROM unnest(_ids) x) LOOP
    BEGIN
      PERFORM public._module_completion_decide_one(v_id, 'approve', NULL, v_uid, NULL);
      v_ok := v_ok + 1;
    EXCEPTION WHEN raise_exception THEN
      v_skipped := v_skipped || jsonb_build_object('id', v_id, 'reason', SQLERRM);
    END;
  END LOOP;
  RETURN jsonb_build_object('approved', v_ok, 'skipped', v_skipped);
END $$;

-- Antrean di konsol: Operator dan Reviewer membaca, pemutus memutuskan.
CREATE OR REPLACE FUNCTION public.module_completion_overview(_status text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT (public._can_decide_review(v_uid) OR public.has_rbac_role(v_uid, 'operator') OR public.has_rbac_role(v_uid, 'reviewer')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF _status IS NULL OR _status NOT IN ('pending_review', 'data_fix', 'approved') THEN RAISE EXCEPTION 'completion_status_invalid'; END IF;
  RETURN jsonb_build_object(
    'canDecide', public._can_decide_review(v_uid),
    'counts', (SELECT jsonb_build_object(
        'pending_review', count(*) FILTER (WHERE status = 'pending_review'),
        'data_fix', count(*) FILTER (WHERE status = 'data_fix'),
        'approved', count(*) FILTER (WHERE status = 'approved')) FROM public.module_completions),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'status', c.status, 'updatedAt', c.updated_at, 'submittedAt', c.submitted_at,
        'decidedAt', c.decided_at, 'decisionNote', c.decision_note, 'mine', c.user_id = v_uid,
        'decidedBy', (SELECT p.display_name FROM public.profiles p WHERE p.id = c.decided_by),
        'accountName', (SELECT p.display_name FROM public.profiles p WHERE p.id = c.user_id),
        'identity', c.identity, 'identityChanged', c.identity_changed,
        'moduleId', c.module_id, 'moduleTitle', m.title, 'hours', m.estimated_learning_hours,
        'score', c.score, 'passedAt', c.passed_at,
        'certificateNumber', c.certificate_number, 'issuedAt', c.issued_at)
        ORDER BY c.updated_at DESC)
      FROM (SELECT * FROM public.module_completions WHERE status = _status ORDER BY updated_at DESC LIMIT 500) c
      JOIN public.module_registry m ON m.id = c.module_id), '[]'::jsonb));
END $$;

-- ------------------------------------------------------------- verifikasi publik
-- Sama dengan versi 20261020010000, ditambah sertifikat modul mandiri.
CREATE OR REPLACE FUNCTION public.verify_certificate(_number text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_num text := btrim(COALESCE(_number, '')); v jsonb;
BEGIN
  IF v_num = '' OR char_length(v_num) > 120 THEN RETURN jsonb_build_object('found', false); END IF;
  SELECT jsonb_build_object(
           'found', true,
           'certificate_number', c.certificate_number,
           'status', c.certificate_status,
           'certificate_type', c.certificate_type,
           'issue_date', c.issue_date,
           'program', o.offering_title,
           'holder', COALESCE((SELECT string_agg(left(w, 1) || repeat('*', GREATEST(char_length(w) - 1, 1)), ' ')
                                 FROM regexp_split_to_table(btrim(p.display_name), '\s+') w), 'Peserta'))
    INTO v
    FROM public.certificates c
    JOIN public.course_offerings o ON o.id = c.course_offering_id
    LEFT JOIN public.profiles p ON p.id = c.learner_id
   WHERE c.certificate_number = v_num;
  IF v IS NULL THEN
    SELECT jsonb_build_object(
             'found', true,
             'certificate_number', mc.certificate_number,
             'status', 'issued',
             'certificate_type', 'module_completion',
             'issue_date', mc.issued_at,
             'program', m.title,
             'holder', COALESCE((SELECT string_agg(left(w, 1) || repeat('*', GREATEST(char_length(w) - 1, 1)), ' ')
                                   FROM regexp_split_to_table(btrim(mc.identity->>'nama'), '\s+') w), 'Peserta'))
      INTO v
      FROM public.module_completions mc
      JOIN public.module_registry m ON m.id = mc.module_id
     WHERE mc.certificate_number = v_num AND mc.status = 'approved';
  END IF;
  RETURN COALESCE(v, jsonb_build_object('found', false));
END $$;

-- ------------------------------------------------------------- hak eksekusi
REVOKE ALL ON FUNCTION public._module_identity_snapshot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._module_identity_snapshot(uuid) TO service_role;
REVOKE ALL ON FUNCTION public._module_passed(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._module_completion_decide_one(uuid, text, text, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.module_certificate_submit(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.module_certificate_submit(uuid, uuid, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.module_completion_decide(uuid, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.module_completion_decide(uuid, text, text, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.module_completion_decide_many(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.module_completion_decide_many(uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.module_completion_overview(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.module_completion_overview(text) TO authenticated;
REVOKE ALL ON FUNCTION public.verify_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(text) TO anon, authenticated, service_role;

COMMIT;

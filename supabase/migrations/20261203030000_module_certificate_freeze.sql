-- ============================================================================
-- Sertifikat modul mandiri: tutup tiga celah dari audit 3 Des (CATATAN_PERBAIKAN 2dc)
-- ============================================================================
-- 1. Judul modul dan JP kini DIBEKUKAN saat sertifikat terbit. Sebelumnya dibaca
--    langsung dari module_registry, padahal revisi modul yang disetujui menimpa
--    judul dan estimated_learning_hours di baris yang sama; sertifikat yang sudah
--    terbit (PDF unduh ulang dan verifikasi publik) ikut berubah.
-- 2. "Setujui terpilih" kini memeriksa data basi per baris (seperti Setujui satuan):
--    pengajuan yang diubah peserta setelah daftar dimuat dilewati, bukan diterbitkan
--    dengan identitas yang belum dilihat pemutus.
-- 3. Tahun pada nomor sertifikat memakai WIB (Asia/Jakarta), bukan UTC.
-- Bergantung pada 20261203020000_module_certificates.sql.

BEGIN;

ALTER TABLE public.module_completions
  ADD COLUMN IF NOT EXISTS module_title text,
  ADD COLUMN IF NOT EXISTS learning_hours numeric;

-- Sertifikat yang sudah terbit diisi dengan nilai modul saat ini (nilai yang
-- berlaku ketika migrasi dijalankan). JP kosong/0 memakai 8, sama dengan pemutar.
UPDATE public.module_completions c
   SET module_title = m.title,
       learning_hours = COALESCE(NULLIF(m.estimated_learning_hours, 0), 8)
  FROM public.module_registry m
 WHERE m.id = c.module_id AND c.status = 'approved' AND (c.module_title IS NULL OR c.learning_hours IS NULL);

ALTER TABLE public.module_completions DROP CONSTRAINT IF EXISTS module_completions_frozen_module_chk;
ALTER TABLE public.module_completions ADD CONSTRAINT module_completions_frozen_module_chk
  CHECK (status <> 'approved' OR (module_title IS NOT NULL AND learning_hours IS NOT NULL));

-- ------------------------------------------------------------- keputusan
CREATE OR REPLACE FUNCTION public._module_completion_decide_one(_id uuid, _decision text, _note text, _uid uuid, _expected timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_row public.module_completions; v_note text := NULLIF(btrim(COALESCE(_note, '')), ''); v_serial text;
  v_title text; v_hours numeric;
BEGIN
  SELECT * INTO v_row FROM public.module_completions WHERE id = _id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'completion_not_found'; END IF;
  IF v_row.user_id = _uid THEN RAISE EXCEPTION 'completion_self_decision_forbidden'; END IF;
  IF v_row.status = 'approved' THEN RAISE EXCEPTION 'completion_already_decided'; END IF;
  IF v_row.status <> 'pending_review' THEN RAISE EXCEPTION 'completion_not_pending'; END IF;
  -- Every caller must say which version it reviewed (single and bulk alike).
  IF _expected IS NULL OR _expected <> v_row.updated_at THEN RAISE EXCEPTION 'completion_stale'; END IF;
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
  SELECT m.title, COALESCE(NULLIF(m.estimated_learning_hours, 0), 8) INTO v_title, v_hours
    FROM public.module_registry m WHERE m.id = v_row.module_id;
  IF v_title IS NULL THEN RAISE EXCEPTION 'module_not_found'; END IF;
  -- Temporary format until the official numbering is decided (Gap Matrix B17); the
  -- random suffix keeps numbers from being enumerated on the public verification page.
  v_serial := 'BARUNA-MODUL-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
              || lpad(nextval('public.module_certificate_serial_seq')::text, 6, '0') || '-'
              || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  UPDATE public.module_completions
     SET status = 'approved', certificate_number = v_serial, issued_at = clock_timestamp(), decided_by = _uid,
         decided_at = clock_timestamp(), decision_note = v_note, updated_at = clock_timestamp(),
         module_title = v_title, learning_hours = v_hours
   WHERE id = _id;
  PERFORM public.log_governance_event('module_certificate_issued', _uid, NULL, 'module_completion', _id::text,
    jsonb_build_object('status', v_row.status),
    jsonb_build_object('status', 'approved', 'certificate_number', v_serial, 'identity', v_row.identity,
                       'module_title', v_title, 'learning_hours', v_hours));
  RETURN jsonb_build_object('id', _id, 'status', 'approved', 'certificate_number', v_serial);
END $$;

-- Bulk approval now carries the reviewed version of each row:
-- _items = [{"id": "<uuid>", "expectedUpdatedAt": "<timestamptz>"}, ...]
DROP FUNCTION IF EXISTS public.module_completion_decide_many(uuid[]);
CREATE OR REPLACE FUNCTION public.module_completion_decide_many(_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_item record; v_ok integer := 0; v_skipped jsonb := '[]'::jsonb; v_id uuid; v_expected timestamptz;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'completion_selection_empty'; END IF;
  IF jsonb_array_length(_items) > 200 THEN RAISE EXCEPTION 'completion_selection_too_many'; END IF;
  -- One entry per id (the first one wins), in a stable order.
  FOR v_item IN
    SELECT DISTINCT ON (e->>'id') e->>'id' AS id, e->>'expectedUpdatedAt' AS expected
      FROM jsonb_array_elements(_items) WITH ORDINALITY AS t(e, n)
     ORDER BY e->>'id', n
  LOOP
    BEGIN
      v_id := v_item.id::uuid;
      v_expected := NULLIF(v_item.expected, '')::timestamptz;
      PERFORM public._module_completion_decide_one(v_id, 'approve', NULL, v_uid, v_expected);
      v_ok := v_ok + 1;
    EXCEPTION
      WHEN raise_exception THEN
        v_skipped := v_skipped || jsonb_build_object('id', v_item.id, 'reason', SQLERRM);
      WHEN invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN
        v_skipped := v_skipped || jsonb_build_object('id', v_item.id, 'reason', 'completion_stale');
    END;
  END LOOP;
  RETURN jsonb_build_object('approved', v_ok, 'skipped', v_skipped);
END $$;

-- Antrean di konsol: sertifikat terbit menampilkan judul/JP yang dibekukan.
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
        'moduleId', c.module_id, 'moduleTitle', COALESCE(c.module_title, m.title),
        'hours', COALESCE(c.learning_hours, m.estimated_learning_hours),
        'score', c.score, 'passedAt', c.passed_at,
        'certificateNumber', c.certificate_number, 'issuedAt', c.issued_at)
        ORDER BY c.updated_at DESC)
      FROM (SELECT * FROM public.module_completions WHERE status = _status ORDER BY updated_at DESC LIMIT 500) c
      JOIN public.module_registry m ON m.id = c.module_id), '[]'::jsonb));
END $$;

-- ------------------------------------------------------------- verifikasi publik
-- Sama dengan versi 20261203020000, judul modul memakai yang dibekukan.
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
             'program', COALESCE(mc.module_title, m.title),
             'holder', COALESCE((SELECT string_agg(left(w, 1) || repeat('*', GREATEST(char_length(w) - 1, 1)), ' ')
                                   FROM regexp_split_to_table(btrim(mc.identity->>'nama'), '\s+') w), 'Peserta'))
      INTO v
      FROM public.module_completions mc
      LEFT JOIN public.module_registry m ON m.id = mc.module_id
     WHERE mc.certificate_number = v_num AND mc.status = 'approved';
  END IF;
  RETURN COALESCE(v, jsonb_build_object('found', false));
END $$;

-- ------------------------------------------------------------- hak eksekusi
REVOKE ALL ON FUNCTION public._module_completion_decide_one(uuid, text, text, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.module_completion_decide_many(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.module_completion_decide_many(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.module_completion_overview(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.module_completion_overview(text) TO authenticated;
REVOKE ALL ON FUNCTION public.verify_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(text) TO anon, authenticated, service_role;

COMMIT;

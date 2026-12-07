-- ============================================================================
-- Gambar sampul per Course Offering (permintaan pemilik proyek 7 Des)
-- ============================================================================
-- Satu Master Course bisa punya banyak angkatan (Course Offering) dengan tema, lokasi,
-- atau mitra berbeda; dulu semua kartunya di katalog bergambar sama (sampul Master
-- Course, 20261104020000). Sekarang tiap offering boleh punya sampul sendiri:
--   * kolom course_offerings.cover_path (opsional), format dan berkas diperiksa dengan
--     aturan yang sama (_program_cover_ok: bucket knowledge-module-covers, PNG/JPG/WebP,
--     maks 2 MB, benar-benar terunggah);
--   * lewat draf Program Academy dan persetujuan seperti isian lain; tercatat di riwayat
--     versi; bisa diganti walau sudah ada pendaftar (hanya tampilan);
--   * katalog: sampul offering -> sampul Master Course -> gambar bawaan.

BEGIN;

ALTER TABLE public.course_offerings ADD COLUMN IF NOT EXISTS cover_path text;
ALTER TABLE public.course_offerings DROP CONSTRAINT IF EXISTS course_offerings_cover_path_format;
ALTER TABLE public.course_offerings ADD CONSTRAINT course_offerings_cover_path_format
  CHECK (cover_path IS NULL OR cover_path ~ '^academy-courses/[0-9a-f]{32}\.(png|jpg|webp)$');

-- Sama dengan versi sebelumnya (snapshot dan apply: 20261207010000; problem: 20261207050000),
-- ditambah cover_path.
CREATE OR REPLACE FUNCTION public._program_offering_snapshot(_offering_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'master_course_id', o.master_course_id, 'offering_code', o.offering_code, 'offering_title', o.offering_title,
    'cohort_name', o.cohort_name, 'batch_number', o.batch_number, 'year', o.year,
    'delivery_mode_code', (SELECT d.code FROM public.delivery_modes d WHERE d.id = o.delivery_mode_id),
    'opening_date', o.opening_date, 'closing_date', o.closing_date,
    'enrolment_start_date', o.enrolment_start_date, 'enrolment_end_date', o.enrolment_end_date,
    'learning_model', o.learning_model, 'delivery_format', o.delivery_format,
    'enrolment_access_rule', o.enrolment_access_rule, 'self_paced_access_model', o.self_paced_access_model,
    'cohort_payment_responsibility', o.cohort_payment_responsibility,
    'completion_evaluation_required', o.completion_evaluation_required,
    'completion_evaluation_context', o.completion_evaluation_context,
    'completion_evaluation_template_id', o.completion_evaluation_template_id,
    'completion_min_attendance_pct', o.completion_min_attendance_pct,
    'required_documents', o.required_documents,
    'payer_name', o.payer_name, 'participant_share_percent', o.participant_share_percent,
    'cover_path', o.cover_path)
  FROM public.course_offerings o WHERE o.id = _offering_id
$$;
REVOKE ALL ON FUNCTION public._program_offering_snapshot(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._program_offering_problem(_p jsonb, _target uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_code text := btrim(COALESCE(_p->>'offering_code', ''));
  v_course uuid; v_live jsonb; v_model text := _p->>'learning_model'; v_format text := _p->>'delivery_format';
  v_rule text := _p->>'enrolment_access_rule'; v_mode text := _p->>'delivery_mode_code';
  v_open date; v_close date; v_es date; v_ee date; v_year numeric; v_tpl uuid; v_doc jsonb; v_docs text[] := '{}'; v_label text;
  v_payer text; v_share text; v_resp text := _p->>'cohort_payment_responsibility';
BEGIN
  IF jsonb_typeof(_p) IS DISTINCT FROM 'object' THEN RETURN 'program_payload_invalid'; END IF;
  IF _target IS NULL THEN
    IF v_code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(v_code) NOT BETWEEN 3 AND 80 THEN RETURN 'program_offering_code_invalid'; END IF;
    IF EXISTS (SELECT 1 FROM public.course_offerings WHERE lower(offering_code) = lower(v_code)) THEN RETURN 'program_offering_code_exists'; END IF;
    BEGIN v_course := (_p->>'master_course_id')::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN 'program_course_not_active'; END;
    IF NOT EXISTS (SELECT 1 FROM public.master_courses WHERE id = v_course AND status = 'active') THEN RETURN 'program_course_not_active'; END IF;
    IF public._program_course_is_legacy(v_course) THEN RETURN 'program_legacy_readonly'; END IF;
  ELSE
    v_live := public._program_offering_snapshot(_target);
    IF v_code IS DISTINCT FROM v_live->>'offering_code' THEN RETURN 'program_offering_code_immutable'; END IF;
    IF (_p->>'master_course_id') IS DISTINCT FROM (v_live->>'master_course_id') THEN RETURN 'program_offering_course_immutable'; END IF;
  END IF;
  IF NOT public._program_text_ok(_p->>'offering_title', 3, 200) THEN RETURN 'program_title_invalid'; END IF;
  -- Optional cover of this offering (same rule as the Master Course cover, 20261104020000).
  IF _p ? 'cover_path' AND jsonb_typeof(_p->'cover_path') <> 'null'
     AND (jsonb_typeof(_p->'cover_path') <> 'string' OR NOT public._program_cover_ok(_p->>'cover_path')) THEN
    RETURN 'program_cover_invalid';
  END IF;
  IF _p ? 'cohort_name' AND jsonb_typeof(_p->'cohort_name') <> 'null'
     AND NOT public._program_text_ok(_p->>'cohort_name', 1, 120) THEN RETURN 'program_cohort_invalid'; END IF;
  IF jsonb_typeof(_p->'year') IS DISTINCT FROM 'number' THEN RETURN 'program_year_invalid'; END IF;
  v_year := (_p->>'year')::numeric;
  IF v_year <> trunc(v_year) OR v_year NOT BETWEEN 2020 AND 2100 THEN RETURN 'program_year_invalid'; END IF;
  IF _p ? 'batch_number' AND jsonb_typeof(_p->'batch_number') <> 'null' AND (
       jsonb_typeof(_p->'batch_number') <> 'number' OR (_p->>'batch_number') !~ '^\d{1,4}$'
       OR (_p->>'batch_number')::integer NOT BETWEEN 1 AND 1000) THEN RETURN 'program_batch_invalid'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.delivery_modes WHERE code = v_mode) THEN RETURN 'program_delivery_mode_unknown'; END IF;
  IF v_model NOT IN ('self_paced', 'cohort_based') OR v_model IS NULL THEN RETURN 'program_learning_model_invalid'; END IF;
  IF v_format NOT IN ('fully_online', 'blended', 'in_person') OR v_format IS NULL THEN RETURN 'program_delivery_format_invalid'; END IF;
  IF v_rule NOT IN ('open', 'registered', 'approval_required', 'entitlement_required') OR v_rule IS NULL THEN RETURN 'program_access_rule_invalid'; END IF;
  -- Participants apply through course_enrollment_apply and the Persetujuan Peserta queue
  -- (20261110010000). Who grants an "entitlement" is not decided yet.
  IF v_rule = 'entitlement_required' THEN RETURN 'program_access_rule_unsupported'; END IF;
  -- "Approved Self-Paced" means approval is required: it only goes with that rule.
  IF v_mode = 'approved_self_paced' AND v_rule <> 'approval_required' THEN RETURN 'program_access_rule_mode_mismatch'; END IF;
  -- Required documents (PB-ACA-03 "Unggah Dokumen Persyaratan"): only for offerings
  -- that ask for an application; blank lines are ignored.
  IF _p ? 'required_documents' AND jsonb_typeof(_p->'required_documents') <> 'null' THEN
    IF jsonb_typeof(_p->'required_documents') <> 'array' THEN RETURN 'program_documents_invalid'; END IF;
    FOR v_doc IN SELECT * FROM jsonb_array_elements(_p->'required_documents') LOOP
      IF jsonb_typeof(v_doc) <> 'string' THEN RETURN 'program_documents_invalid'; END IF;
      v_label := btrim(v_doc #>> '{}');
      CONTINUE WHEN v_label = '';
      IF NOT public._program_text_ok(v_label, 2, 120) THEN RETURN 'program_documents_invalid'; END IF;
      IF lower(v_label) = ANY (SELECT lower(x) FROM unnest(v_docs) x) THEN RETURN 'program_documents_duplicate'; END IF;
      v_docs := array_append(v_docs, v_label);
    END LOOP;
    IF COALESCE(array_length(v_docs, 1), 0) > 10 THEN RETURN 'program_documents_too_many'; END IF;
    IF COALESCE(array_length(v_docs, 1), 0) > 0 AND v_rule <> 'approval_required' THEN RETURN 'program_documents_not_applicable'; END IF;
  END IF;
  IF v_model = 'self_paced' AND v_format <> 'fully_online' THEN RETURN 'program_self_paced_online_only'; END IF;
  -- Delivery mode must match the learning model.
  IF (v_model = 'self_paced') <> (v_mode IN ('open_self_paced', 'approved_self_paced')) THEN RETURN 'program_delivery_mode_mismatch'; END IF;
  IF v_model = 'self_paced' THEN
    IF COALESCE(_p->>'self_paced_access_model', '') NOT IN ('free', 'paid', 'free_to_learn') THEN RETURN 'program_self_paced_access_required'; END IF;
    -- "Berbayar" and "Gratis belajar" are billed since 3.3 (migrations 20261207020000-050000).
    IF jsonb_typeof(_p->'cohort_payment_responsibility') NOT IN ('null') AND _p ? 'cohort_payment_responsibility' THEN RETURN 'program_payment_not_applicable'; END IF;
  ELSE
    IF COALESCE(_p->>'cohort_payment_responsibility', '') NOT IN
       ('participant', 'institution', 'sponsor_or_partner', 'government_or_public_funding', 'cost_sharing', 'to_be_determined') THEN
      RETURN 'program_payment_required';
    END IF;
    IF jsonb_typeof(_p->'self_paced_access_model') NOT IN ('null') AND _p ? 'self_paced_access_model' THEN RETURN 'program_self_paced_access_not_applicable'; END IF;
  END IF;
  -- Payer of the scheme (3.3, migration 20261207010000): sponsor name / source of funds and
  -- the participant share for cost sharing. Same rules as paymentSchemeErrors (TS).
  IF _p ? 'payer_name' AND jsonb_typeof(_p->'payer_name') NOT IN ('null', 'string') THEN RETURN 'program_payer_name_invalid'; END IF;
  v_payer := NULLIF(btrim(COALESCE(_p->>'payer_name', '')), '');
  IF _p ? 'participant_share_percent' AND jsonb_typeof(_p->'participant_share_percent') <> 'null' THEN
    IF jsonb_typeof(_p->'participant_share_percent') <> 'number' OR (_p->>'participant_share_percent') !~ '^\d{1,2}$'
       OR (_p->>'participant_share_percent')::integer NOT BETWEEN 1 AND 99 THEN RETURN 'program_cost_share_invalid'; END IF;
    v_share := (_p->>'participant_share_percent')::integer::text;
  END IF;
  IF v_model = 'cohort_based' AND v_resp IN ('sponsor_or_partner', 'cost_sharing') AND v_payer IS NULL THEN RETURN 'program_payer_name_required'; END IF;
  IF v_payer IS NOT NULL AND NOT (v_model = 'cohort_based' AND v_resp IN ('sponsor_or_partner', 'government_or_public_funding', 'cost_sharing')) THEN
    RETURN 'program_payer_not_applicable';
  END IF;
  IF v_payer IS NOT NULL AND NOT public._program_text_ok(v_payer, 2, 160) THEN RETURN 'program_payer_name_invalid'; END IF;
  IF v_model = 'cohort_based' AND v_resp = 'cost_sharing' AND v_share IS NULL THEN RETURN 'program_cost_share_required'; END IF;
  IF v_share IS NOT NULL AND NOT (v_model = 'cohort_based' AND v_resp = 'cost_sharing') THEN RETURN 'program_cost_share_not_applicable'; END IF;
  IF jsonb_typeof(_p->'completion_evaluation_required') IS DISTINCT FROM 'boolean' THEN RETURN 'program_evaluation_invalid'; END IF;
  IF (_p->>'completion_evaluation_required')::boolean
     AND COALESCE(_p->>'completion_evaluation_context', '') NOT IN ('course', 'training', 'webinar', 'workshop', 'programme') THEN
    RETURN 'program_evaluation_context_required';
  END IF;
  -- Completion evaluation template: required with the evaluation, absent without it.
  IF (_p->>'completion_evaluation_required')::boolean THEN
    IF COALESCE(_p->>'completion_evaluation_template_id', '') = '' THEN RETURN 'program_evaluation_template_required'; END IF;
    BEGIN v_tpl := (_p->>'completion_evaluation_template_id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN RETURN 'program_evaluation_template_invalid'; END;
    IF NOT EXISTS (SELECT 1 FROM public.completion_evaluation_templates t
                    WHERE t.id = v_tpl AND t.status = 'active' AND t.context::text = _p->>'completion_evaluation_context') THEN
      RETURN 'program_evaluation_template_invalid';
    END IF;
  ELSIF COALESCE(_p->>'completion_evaluation_template_id', '') <> '' THEN
    RETURN 'program_evaluation_template_not_applicable';
  END IF;
  -- Minimal attendance (2cf): whole percent 0-100; cohort-based only (self-paced has no sessions).
  IF _p ? 'completion_min_attendance_pct' AND jsonb_typeof(_p->'completion_min_attendance_pct') <> 'null' THEN
    IF jsonb_typeof(_p->'completion_min_attendance_pct') <> 'number' OR (_p->>'completion_min_attendance_pct') !~ '^\d{1,3}$'
       OR (_p->>'completion_min_attendance_pct')::integer NOT BETWEEN 0 AND 100 THEN
      RETURN 'program_attendance_invalid';
    END IF;
    IF v_model = 'self_paced' AND (_p->>'completion_min_attendance_pct')::integer <> 0 THEN RETURN 'program_attendance_not_applicable'; END IF;
  END IF;

  v_open := public._program_date(_p->'opening_date'); v_close := public._program_date(_p->'closing_date');
  v_es := public._program_date(_p->'enrolment_start_date'); v_ee := public._program_date(_p->'enrolment_end_date');
  IF v_open IS NOT NULL AND v_close IS NOT NULL AND v_close < v_open THEN RETURN 'program_dates_order'; END IF;
  IF v_es IS NOT NULL AND v_ee IS NOT NULL AND v_ee < v_es THEN RETURN 'program_dates_order'; END IF;
  IF v_ee IS NOT NULL AND v_close IS NOT NULL AND v_ee > v_close THEN RETURN 'program_dates_order'; END IF;

  -- Once anyone applied/enrolled, the learning setup of the offering is fixed. The
  -- attendance minimum may still change: it only affects completions not yet approved.
  IF _target IS NOT NULL AND public._program_offering_in_use(_target) AND (
       v_mode IS DISTINCT FROM v_live->>'delivery_mode_code' OR v_model IS DISTINCT FROM v_live->>'learning_model'
       OR v_format IS DISTINCT FROM v_live->>'delivery_format' OR v_rule IS DISTINCT FROM v_live->>'enrolment_access_rule'
       OR (_p->>'self_paced_access_model') IS DISTINCT FROM (v_live->>'self_paced_access_model')
       OR (_p->>'cohort_payment_responsibility') IS DISTINCT FROM (v_live->>'cohort_payment_responsibility')
       OR v_share IS DISTINCT FROM (v_live->>'participant_share_percent')
       -- The certificate rule depends on the completion evaluation: fixed once in use too.
       OR (_p->>'completion_evaluation_required') IS DISTINCT FROM (v_live->>'completion_evaluation_required')
       OR (_p->>'completion_evaluation_context') IS DISTINCT FROM (v_live->>'completion_evaluation_context')
       OR NULLIF(_p->>'completion_evaluation_template_id', '') IS DISTINCT FROM (v_live->>'completion_evaluation_template_id')) THEN
    RETURN 'program_offering_locked_in_use';
  END IF;
  RETURN NULL;
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM = 'program_date_invalid' THEN RETURN 'program_date_invalid'; END IF;
  RAISE;
END $$;
REVOKE ALL ON FUNCTION public._program_offering_problem(jsonb, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._program_apply_offering(_d public.academy_program_drafts, _uid uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_p jsonb := _d.payload; v_id uuid; v_version integer; v_mode uuid; v_prev public.course_offerings%ROWTYPE;
  v_model text := v_p->>'learning_model'; v_eval boolean := (v_p->>'completion_evaluation_required')::boolean;
  v_access text;
  v_docs jsonb := COALESCE((SELECT jsonb_agg(btrim(x)) FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(_d.payload->'required_documents') = 'array' THEN _d.payload->'required_documents' ELSE '[]'::jsonb END) x
    WHERE btrim(x) <> ''), '[]'::jsonb);
  v_tpl uuid := CASE WHEN (_d.payload->>'completion_evaluation_required')::boolean
                     THEN NULLIF(_d.payload->>'completion_evaluation_template_id', '')::uuid END;
  v_cover text := NULLIF(btrim(COALESCE(v_p->>'cover_path', '')), '');
  v_payer text := CASE WHEN v_p->>'learning_model' = 'cohort_based' THEN NULLIF(btrim(COALESCE(v_p->>'payer_name', '')), '') END;
  v_share smallint := CASE WHEN v_p->>'learning_model' = 'cohort_based' AND v_p->>'cohort_payment_responsibility' = 'cost_sharing'
                             AND jsonb_typeof(v_p->'participant_share_percent') = 'number'
                           THEN (v_p->>'participant_share_percent')::smallint END;
  v_att integer := CASE WHEN v_p->>'learning_model' = 'cohort_based' AND jsonb_typeof(v_p->'completion_min_attendance_pct') = 'number'
                        THEN (v_p->>'completion_min_attendance_pct')::integer ELSE 0 END;
BEGIN
  SELECT id INTO v_mode FROM public.delivery_modes WHERE code = v_p->>'delivery_mode_code';
  v_access := CASE WHEN v_p->>'enrolment_access_rule' IN ('open', 'registered') THEN 'open' ELSE 'application-required' END;
  IF _d.target_id IS NULL THEN
    INSERT INTO public.course_offerings (
      master_course_id, offering_code, offering_title, cohort_name, batch_number, year, delivery_mode_id, access_mode,
      opening_date, closing_date, enrolment_start_date, enrolment_end_date, status,
      learning_engine_version, shared_learn_path,
      learning_model, delivery_format, enrolment_access_rule, classification_source, classification_updated_at, classification_updated_by,
      self_paced_access_model, self_paced_access_model_source, self_paced_access_model_updated_at, self_paced_access_model_updated_by,
      cohort_financial_model, cohort_financial_model_source, cohort_financial_model_updated_at, cohort_financial_model_updated_by,
      cohort_payment_responsibility, cohort_payment_responsibility_source, cohort_payment_responsibility_updated_at, cohort_payment_responsibility_updated_by,
      completion_evaluation_required, completion_evaluation_context, completion_evaluation_source,
      completion_evaluation_updated_at, completion_evaluation_updated_by, completion_evaluation_template_id, required_documents,
      completion_min_attendance_pct, payer_name, participant_share_percent, cover_path, admin_version)
    VALUES (
      (v_p->>'master_course_id')::uuid, lower(btrim(v_p->>'offering_code')), btrim(v_p->>'offering_title'),
      NULLIF(btrim(COALESCE(v_p->>'cohort_name', '')), ''), (v_p->>'batch_number')::integer, (v_p->>'year')::integer, v_mode, v_access,
      public._program_date(v_p->'opening_date'), public._program_date(v_p->'closing_date'),
      public._program_date(v_p->'enrolment_start_date'), public._program_date(v_p->'enrolment_end_date'), 'published',
      'shared_v1', '/academy/course/' || lower(btrim(v_p->>'offering_code')),
      v_model, v_p->>'delivery_format', v_p->>'enrolment_access_rule', 'operator', now(), _uid,
      CASE WHEN v_model = 'self_paced' THEN (v_p->>'self_paced_access_model')::public.self_paced_access_model_v1 END, 'operator', now(), _uid,
      CASE WHEN v_model = 'cohort_based' THEN 'fee_based' END, 'operator', now(), _uid,
      CASE WHEN v_model = 'cohort_based' THEN v_p->>'cohort_payment_responsibility' END, 'operator', now(), _uid,
      v_eval, CASE WHEN v_eval THEN v_p->>'completion_evaluation_context' END, 'operator', now(), _uid, v_tpl, v_docs, v_att, v_payer, v_share, v_cover, 1)
    RETURNING id, admin_version INTO v_id, v_version;
    INSERT INTO public.learning_feature_flags (course_offering_id, engine_version, enabled, approved_by, approved_at)
    VALUES (v_id, 'shared_v1', true, _uid, now())
    ON CONFLICT (course_offering_id) DO UPDATE SET engine_version = 'shared_v1', enabled = true,
      approved_by = EXCLUDED.approved_by, approved_at = EXCLUDED.approved_at, updated_at = now();
  ELSE
    v_id := _d.target_id;
    SELECT * INTO v_prev FROM public.course_offerings WHERE id = v_id FOR UPDATE;
    UPDATE public.course_offerings SET
      offering_title = btrim(v_p->>'offering_title'), cohort_name = NULLIF(btrim(COALESCE(v_p->>'cohort_name', '')), ''),
      batch_number = (v_p->>'batch_number')::integer, year = (v_p->>'year')::integer, delivery_mode_id = v_mode, access_mode = v_access,
      opening_date = public._program_date(v_p->'opening_date'), closing_date = public._program_date(v_p->'closing_date'),
      enrolment_start_date = public._program_date(v_p->'enrolment_start_date'), enrolment_end_date = public._program_date(v_p->'enrolment_end_date'),
      learning_model = v_model, delivery_format = v_p->>'delivery_format', enrolment_access_rule = v_p->>'enrolment_access_rule',
      classification_version = classification_version
        + CASE WHEN (v_prev.learning_model::text, v_prev.delivery_format::text, v_prev.enrolment_access_rule::text)
                    IS DISTINCT FROM (v_model, v_p->>'delivery_format', v_p->>'enrolment_access_rule') THEN 1 ELSE 0 END,
      classification_source = 'operator', classification_updated_at = now(), classification_updated_by = _uid,
      self_paced_access_model = CASE WHEN v_model = 'self_paced' THEN (v_p->>'self_paced_access_model')::public.self_paced_access_model_v1 END,
      self_paced_access_model_version = self_paced_access_model_version
        + CASE WHEN v_prev.self_paced_access_model::text IS DISTINCT FROM (CASE WHEN v_model = 'self_paced' THEN v_p->>'self_paced_access_model' END) THEN 1 ELSE 0 END,
      self_paced_access_model_source = 'operator', self_paced_access_model_updated_at = now(), self_paced_access_model_updated_by = _uid,
      cohort_financial_model = CASE WHEN v_model = 'cohort_based' THEN 'fee_based' END,
      cohort_financial_model_source = 'operator', cohort_financial_model_updated_at = now(), cohort_financial_model_updated_by = _uid,
      cohort_payment_responsibility = CASE WHEN v_model = 'cohort_based' THEN v_p->>'cohort_payment_responsibility' END,
      cohort_payment_responsibility_version = cohort_payment_responsibility_version
        + CASE WHEN v_prev.cohort_payment_responsibility::text IS DISTINCT FROM (CASE WHEN v_model = 'cohort_based' THEN v_p->>'cohort_payment_responsibility' END) THEN 1 ELSE 0 END,
      cohort_payment_responsibility_source = 'operator', cohort_payment_responsibility_updated_at = now(), cohort_payment_responsibility_updated_by = _uid,
      completion_evaluation_required = v_eval, completion_evaluation_context = CASE WHEN v_eval THEN v_p->>'completion_evaluation_context' END,
      completion_evaluation_version = completion_evaluation_version
        + CASE WHEN (v_prev.completion_evaluation_required, v_prev.completion_evaluation_context::text, v_prev.completion_evaluation_template_id)
                    IS DISTINCT FROM (v_eval, CASE WHEN v_eval THEN v_p->>'completion_evaluation_context' END, v_tpl) THEN 1 ELSE 0 END,
      completion_evaluation_template_id = v_tpl, required_documents = v_docs,
      completion_evaluation_source = 'operator', completion_evaluation_updated_at = now(), completion_evaluation_updated_by = _uid,
      completion_min_attendance_pct = v_att, payer_name = v_payer, participant_share_percent = v_share, cover_path = v_cover,
      admin_version = admin_version + 1, updated_at = now()
    WHERE id = v_id RETURNING admin_version INTO v_version;
  END IF;
  INSERT INTO public.course_offering_versions (course_offering_id, version, snapshot, draft_id, approved_by)
  VALUES (v_id, v_version, public._program_offering_snapshot(v_id), _d.id, _uid);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public._program_apply_offering(public.academy_program_drafts, uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public._program_offering_snapshot(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._program_offering_problem(jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._program_apply_offering(public.academy_program_drafts, uuid) FROM PUBLIC, anon, authenticated;

COMMIT;

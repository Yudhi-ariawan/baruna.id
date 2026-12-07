-- ============================================================================
-- Pembayaran dan sertifikat, serta rekonsiliasi (kurikulum 3.3 hari 4; Slide 46
-- "Tindak Lanjut / Rekonsiliasi", "Aktifkan Layanan / Sertifikat"; Slide 22/24:
-- payment terpisah dan tidak menentukan kelulusan)
-- ============================================================================
-- Sebelumnya (20261109010000): kelulusan kursus mandiri "Berbayar" dan "Gratis belajar"
-- disetujui tetapi sertifikatnya DITAHAN selamanya, karena BARUNA belum punya pembayaran.
-- Sekarang:
--   1. Kelulusan tetap tidak bergantung pembayaran. Sertifikat terbit saat lulus disetujui
--      bila pembayarannya sudah beres (_payment_certificate_ready):
--        * offering yang menagih pendaftaran: semua tagihan pendaftaran peserta lunas
--          (praktis selalu, karena belajar pun baru terbuka setelah lunas, 20261207040000);
--        * "Gratis belajar" (biaya sertifikat): tagihan sertifikat peserta lunas.
--      Bila belum, sertifikat ditahan ('certificate_payment_required'); untuk biaya
--      sertifikat, tagihannya diterbitkan otomatis bersama keputusan lulus.
--   2. Saat sebuah tagihan diverifikasi lunas, sertifikat yang ditahan untuk peserta itu
--      langsung diterbitkan bila pembayarannya kini lengkap (payment_verify).
--   3. Formulir Program Academy menerima kursus mandiri "Berbayar" dan "Gratis belajar".
--   4. payment_transactions_report: rekonsiliasi lintas offering dengan filter periode,
--      status, offering, beserta ringkasan per status dan pihak pembayar (ekspor CSV di aplikasi).
--   5. Kelulusan lama yang sertifikatnya ditahan diproses ulang dengan aturan ini.

BEGIN;

-- ------------------------------------------------------------- aturan sertifikat
CREATE OR REPLACE FUNCTION public._payment_certificate_ready(_uid uuid, _offering_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH p AS (SELECT public.offering_payment_profile(_offering_id) AS prof)
  SELECT CASE
    WHEN prof IS NULL OR NOT COALESCE((prof->>'requiresBilling')::boolean, false) THEN true
    WHEN prof->>'paymentFor' = 'certificate' THEN EXISTS (
      SELECT 1 FROM public.payment_transactions t
       WHERE t.course_offering_id = _offering_id AND t.learner_id = _uid AND t.payment_for = 'certificate' AND t.status = 'verified')
    ELSE public._payment_access_open(_uid, _offering_id)
  END
  FROM p
$$;

-- The certificate-fee bill of one participant (issued once; a cancelled one may be reissued).
CREATE OR REPLACE FUNCTION public._payment_ensure_certificate_bill(_enr public.enrolments, _actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_name text;
BEGIN
  SELECT id INTO v_id FROM public.payment_transactions
   WHERE course_offering_id = _enr.course_offering_id AND learner_id = _enr.user_id AND payer_type = 'participant'
     AND payment_for = 'certificate' AND status <> 'cancelled';
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  SELECT COALESCE(NULLIF(btrim(b.nama), ''), NULLIF(btrim(p.display_name), '')) INTO v_name
    FROM (SELECT _enr.user_id AS uid) u
    LEFT JOIN public.participant_biodata b ON b.user_id = u.uid
    LEFT JOIN public.profiles p ON p.id = u.uid;
  INSERT INTO public.payment_transactions AS t (reference, course_offering_id, enrolment_id, learner_id, payer_type, payer_name,
                                                payment_for, share_percent, instructions, issued_by)
  VALUES (public._payment_reference(), _enr.course_offering_id, _enr.id, _enr.user_id, 'participant', left(v_name, 200),
          'certificate', 100,
          'Biaya sertifikat. Nominal ditetapkan setelah tarif resmi (PNBP) berlaku. Sertifikat terbit setelah pembayaran diverifikasi; kelulusan Anda sudah tercatat.',
          _actor)
  ON CONFLICT (course_offering_id, learner_id, payer_type, payment_for) WHERE status <> 'cancelled' DO NOTHING
  RETURNING t.id INTO v_id;
  IF v_id IS NOT NULL THEN
    PERFORM public.log_governance_event('payment_certificate_bill_issued', _actor, _enr.user_id, 'payment_transaction', v_id::text,
      NULL, jsonb_build_object('enrolment_id', _enr.id, 'course_offering_id', _enr.course_offering_id));
  END IF;
  RETURN v_id;
END $$;

-- Issues the certificates held for payment of one participant once the payment allows it.
CREATE OR REPLACE FUNCTION public._payment_release_certificates(_offering_id uuid, _uid uuid, _actor uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_c record; v_enr public.enrolments; v_cert uuid; v_n integer := 0;
BEGIN
  IF NOT public._payment_certificate_ready(_uid, _offering_id) THEN RETURN 0; END IF;
  FOR v_c IN
    SELECT id, enrolment_id FROM public.course_completions
     WHERE course_offering_id = _offering_id AND user_id = _uid AND status = 'approved'
       AND certificate_id IS NULL AND certificate_held_reason = 'certificate_payment_required'
     FOR UPDATE
  LOOP
    SELECT * INTO v_enr FROM public.enrolments WHERE id = v_c.enrolment_id;
    CONTINUE WHEN v_enr.id IS NULL OR v_enr.enrolment_status = 'withdrawn';
    v_cert := public._completion_issue_certificate(v_enr, _actor);
    UPDATE public.course_completions SET certificate_id = v_cert, certificate_held_reason = NULL, updated_at = clock_timestamp()
     WHERE id = v_c.id;
    PERFORM public.log_governance_event('completion_certificate_released', _actor, _uid, 'course_completion', v_c.id::text,
      jsonb_build_object('certificate_held_reason', 'certificate_payment_required'), jsonb_build_object('certificate_id', v_cert));
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END $$;

-- ------------------------------------------------------------- kelulusan (salinan 20261109010000)
CREATE OR REPLACE FUNCTION public._completion_decide_one(_id uuid, _decision text, _note text, _uid uuid, _expected timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_eid uuid; v_enr public.enrolments; v_c public.course_completions; v_elig jsonb; v_cert uuid; v_access text; v_held text;
  v_note text := NULLIF(btrim(COALESCE(_note, '')), '');
BEGIN
  SELECT enrolment_id INTO v_eid FROM public.course_completions WHERE id = _id;
  IF v_eid IS NULL THEN RAISE EXCEPTION 'completion_not_found'; END IF;
  -- Same lock order as _completion_sync: enrolment first.
  SELECT * INTO v_enr FROM public.enrolments WHERE id = v_eid FOR UPDATE;
  SELECT * INTO v_c FROM public.course_completions WHERE id = _id FOR UPDATE;
  IF v_c.user_id = _uid THEN RAISE EXCEPTION 'completion_self_decision_forbidden'; END IF;
  IF v_c.status = 'approved' THEN RAISE EXCEPTION 'completion_already_decided'; END IF;
  IF _expected IS NOT NULL AND _expected <> v_c.updated_at THEN RAISE EXCEPTION 'completion_stale'; END IF;
  IF v_enr.enrolment_status = 'withdrawn' THEN RAISE EXCEPTION 'enrolment_not_active'; END IF;
  IF char_length(COALESCE(v_note, '')) > 2000 THEN RAISE EXCEPTION 'completion_note_too_long'; END IF;

  IF _decision = 'remedial' THEN
    IF v_note IS NULL OR char_length(v_note) < 5 THEN RAISE EXCEPTION 'completion_note_required'; END IF;
    UPDATE public.course_completions SET status = 'remedial', decided_by = _uid, decided_at = clock_timestamp(),
           decision_note = v_note, updated_at = clock_timestamp() WHERE id = _id;
    PERFORM public.log_governance_event('completion_remedial', _uid, NULL, 'course_completion', _id::text,
      jsonb_build_object('status', v_c.status), jsonb_build_object('status', 'remedial', 'note', v_note));
    RETURN jsonb_build_object('id', _id, 'status', 'remedial');
  ELSIF _decision <> 'approve' OR _decision IS NULL THEN
    RAISE EXCEPTION 'completion_decision_invalid';
  END IF;

  -- Re-checked here: the rules may have changed since the record was formed.
  v_elig := public.check_certificate_eligibility(v_enr.id);
  IF NOT COALESCE((v_elig->>'eligible')::boolean, false) THEN
    RAISE EXCEPTION 'completion_requirements_not_met:%', COALESCE(v_elig->>'reason', 'unknown');
  END IF;

  -- Passing never depends on payment (Slide 22/24); only the certificate waits for it
  -- (Slide 46 "Aktifkan Layanan / Sertifikat" after verification, migration 20261207050000).
  IF public._payment_certificate_ready(v_enr.user_id, v_enr.course_offering_id) THEN
    v_cert := public._completion_issue_certificate(v_enr, _uid);
  ELSE
    v_held := 'certificate_payment_required';
    -- Certificate fee ("Gratis belajar"): its bill is issued together with the completion.
    IF public.offering_payment_profile(v_enr.course_offering_id)->>'paymentFor' = 'certificate' THEN
      PERFORM public._payment_ensure_certificate_bill(v_enr, _uid);
    END IF;
  END IF;
  UPDATE public.enrolments SET completion_status = 'completed', completion_date = COALESCE(completion_date, now())
   WHERE id = v_enr.id AND completion_status <> 'completed';
  UPDATE public.course_completions
     SET status = 'approved', certificate_id = v_cert, certificate_held_reason = v_held, decided_by = _uid,
         decided_at = clock_timestamp(), decision_note = v_note, updated_at = clock_timestamp()
   WHERE id = _id;
  PERFORM public.log_governance_event('completion_approved', _uid, NULL, 'course_completion', _id::text,
    jsonb_build_object('status', v_c.status),
    jsonb_build_object('status', 'approved', 'certificate_id', v_cert, 'certificate_held_reason', v_held, 'note', v_note));
  RETURN jsonb_build_object('id', _id, 'status', 'approved', 'certificate_id', v_cert, 'certificate_held_reason', v_held);
END $$;
REVOKE ALL ON FUNCTION public._completion_decide_one(uuid, text, text, uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- formulir offering (salinan 20261207010000)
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

-- ------------------------------------------------------------- verifikasi (salinan 20261207030000)
CREATE OR REPLACE FUNCTION public.payment_verify(_id uuid, _decision text, _note text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_row public.payment_transactions; v_note text := NULLIF(btrim(COALESCE(_note, '')), '');
  v_enr_id uuid; v_released integer := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _decision NOT IN ('verify', 'reject') THEN RAISE EXCEPTION 'payment_decision_invalid'; END IF;
  IF char_length(COALESCE(v_note, '')) > 2000 THEN RAISE EXCEPTION 'payment_note_too_long'; END IF;
  IF _decision = 'reject' AND (v_note IS NULL OR char_length(v_note) < 5) THEN RAISE EXCEPTION 'payment_note_required'; END IF;
  -- Lock order enrolment -> bill, like _completion_decide_one (enrolment -> completion -> bill).
  SELECT enrolment_id INTO v_enr_id FROM public.payment_transactions WHERE id = _id;
  IF v_enr_id IS NOT NULL THEN PERFORM 1 FROM public.enrolments WHERE id = v_enr_id FOR UPDATE; END IF;
  SELECT * INTO v_row FROM public.payment_transactions WHERE id = _id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'payment_not_found'; END IF;
  IF _expected_updated_at IS NULL OR _expected_updated_at <> v_row.updated_at THEN RAISE EXCEPTION 'payment_stale'; END IF;
  IF v_row.status <> 'paid' THEN RAISE EXCEPTION 'payment_not_awaiting_verification'; END IF;
  IF v_row.paid_by = v_uid OR v_row.learner_id = v_uid THEN RAISE EXCEPTION 'payment_self_verification_forbidden'; END IF;
  UPDATE public.payment_transactions
     SET status = CASE WHEN _decision = 'verify' THEN 'verified' ELSE 'rejected' END,
         decided_by = v_uid, decided_at = clock_timestamp(), decision_note = v_note
   WHERE id = _id;
  PERFORM public.log_governance_event(
    CASE WHEN _decision = 'verify' THEN 'payment_verified' ELSE 'payment_rejected' END, v_uid, v_row.learner_id,
    'payment_transaction', _id::text, jsonb_build_object('status', 'paid', 'reference', v_row.reference),
    jsonb_build_object('status', CASE WHEN _decision = 'verify' THEN 'verified' ELSE 'rejected' END, 'note', v_note));
  IF _decision = 'verify' AND v_row.learner_id IS NOT NULL THEN
    v_released := public._payment_release_certificates(v_row.course_offering_id, v_row.learner_id, v_uid);
  END IF;
  RETURN jsonb_build_object('id', _id, 'status', CASE WHEN _decision = 'verify' THEN 'verified' ELSE 'rejected' END,
    'certificatesReleased', v_released);
END $$;

-- ------------------------------------------------------------- rekonsiliasi
-- All bills across offerings for program managers, filtered by issue date (WIB), status
-- and offering. Rows are capped at 5,000 (truncated = true); the summary covers all matches.
CREATE OR REPLACE FUNCTION public.payment_transactions_report(_from date, _to date, _status text, _offering_id uuid)
-- VOLATILE: it fills a temporary table (not allowed in a STABLE function).
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_total integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._program_can_manage(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _status IS NOT NULL AND _status NOT IN ('pending', 'paid', 'verified', 'rejected', 'cancelled') THEN RAISE EXCEPTION 'payment_status_invalid'; END IF;
  IF _from IS NOT NULL AND _to IS NOT NULL AND _to < _from THEN RAISE EXCEPTION 'payment_period_invalid'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS _pay_report ON COMMIT DROP AS SELECT * FROM public.payment_transactions WITH NO DATA;
  TRUNCATE _pay_report;
  INSERT INTO _pay_report
  SELECT t.* FROM public.payment_transactions t
   WHERE (_status IS NULL OR t.status = _status)
     AND (_offering_id IS NULL OR t.course_offering_id = _offering_id)
     AND (_from IS NULL OR (t.issued_at AT TIME ZONE 'Asia/Jakarta')::date >= _from)
     AND (_to IS NULL OR (t.issued_at AT TIME ZONE 'Asia/Jakarta')::date <= _to);
  SELECT count(*) INTO v_total FROM _pay_report;
  RETURN jsonb_build_object(
    'total', v_total,
    'truncated', v_total > 5000,
    'byStatus', COALESCE((SELECT jsonb_object_agg(status, jsonb_build_object('count', n, 'amount', amt))
                            FROM (SELECT status, count(*) n, sum(amount) amt FROM _pay_report GROUP BY status) s), '{}'::jsonb),
    'byPayer', COALESCE((SELECT jsonb_object_agg(payer_type, n) FROM (SELECT payer_type, count(*) n FROM _pay_report GROUP BY payer_type) s), '{}'::jsonb),
    'byPurpose', COALESCE((SELECT jsonb_object_agg(payment_for, n) FROM (SELECT payment_for, count(*) n FROM _pay_report GROUP BY payment_for) s), '{}'::jsonb),
    'rows', COALESCE((SELECT jsonb_agg(r ORDER BY r->>'issuedAt' DESC) FROM (
      SELECT jsonb_build_object(
        'id', t.id, 'reference', t.reference, 'status', t.status, 'offeringCode', o.offering_code, 'offeringTitle', o.offering_title,
        'courseTitle', m.title, 'participant', COALESCE(NULLIF(btrim(b.nama), ''), p.display_name),
        'payerType', t.payer_type, 'payerName', t.payer_name, 'paymentFor', t.payment_for, 'sharePercent', t.share_percent,
        'amount', t.amount, 'currency', t.currency, 'payerReference', t.payer_reference,
        'issuedAt', t.issued_at, 'paidAt', t.paid_at, 'decidedAt', t.decided_at, 'decisionNote', t.decision_note,
        'decidedBy', (SELECT pd.display_name FROM public.profiles pd WHERE pd.id = t.decided_by)) AS r
        FROM _pay_report t
        JOIN public.course_offerings o ON o.id = t.course_offering_id
        JOIN public.master_courses m ON m.id = o.master_course_id
        LEFT JOIN public.participant_biodata b ON b.user_id = t.learner_id
        LEFT JOIN public.profiles p ON p.id = t.learner_id
       ORDER BY t.issued_at DESC LIMIT 5000) x), '[]'::jsonb));
END $$;

-- ------------------------------------------------------------- data lama
-- Approved completions whose certificate was held for payment: bill the certificate fee
-- and issue the certificates that the payments now allow.
DO $$
DECLARE v_c record; v_enr public.enrolments;
BEGIN
  FOR v_c IN SELECT * FROM public.course_completions
              WHERE status = 'approved' AND certificate_id IS NULL AND certificate_held_reason = 'certificate_payment_required'
  LOOP
    SELECT * INTO v_enr FROM public.enrolments WHERE id = v_c.enrolment_id;
    CONTINUE WHEN v_enr.id IS NULL OR v_enr.enrolment_status = 'withdrawn';
    IF public.offering_payment_profile(v_c.course_offering_id)->>'paymentFor' = 'certificate' THEN
      PERFORM public._payment_ensure_certificate_bill(v_enr, v_c.decided_by);
    END IF;
    PERFORM public._payment_release_certificates(v_c.course_offering_id, v_c.user_id, v_c.decided_by);
  END LOOP;
END $$;

-- ------------------------------------------------------------- hak eksekusi
REVOKE ALL ON FUNCTION public._payment_certificate_ready(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._payment_ensure_certificate_bill(public.enrolments, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._payment_release_certificates(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._completion_decide_one(uuid, text, text, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._program_offering_problem(jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_verify(uuid, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_verify(uuid, text, text, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_transactions_report(date, date, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_transactions_report(date, date, text, uuid) TO authenticated;

COMMIT;

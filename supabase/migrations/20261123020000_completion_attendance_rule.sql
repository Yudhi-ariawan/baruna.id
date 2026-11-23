-- Aturan Kelulusan: minimal kehadiran per Course Offering (Slide 24 PB-ACA-05, Slide 26
-- "completion rule"; Gap Matrix B2/B11; CATATAN_PERBAIKAN 2cf).
--
-- Slide 24: completion is set from official data (learning record, assessment result,
-- ATTENDANCE, final evaluation), then "Review Completion -> Memenuhi syarat? -> Approval
-- Completion, or Remedial / Follow-Up". Before: attendance was recorded (20261116030000)
-- but never counted.
-- Decided by the project owner (23 Nov):
--   * the rule lives on the Course Offering (attendance and the final evaluation depend on
--     the cohort's schedule): completion_min_attendance_pct, 0-100, only for cohort-based
--     offerings (self-paced has no sessions, always 0). Existing offerings get 0, so nothing
--     changes silently; the Program Academy form proposes 75 for new cohort offerings;
--   * attended = sessions marked Hadir (present) or Terlambat (late); Izin (excused) and
--     Tidak hadir (absent) do not count; only sessions whose attendance has been taken
--     (at least one record) count, so an unrecorded session never fails a participant;
--   * a participant who finished the modules and the evaluation but lacks attendance still
--     enters the Persetujuan Kelulusan queue (the "Tidak -> Remedial" branch of Slide 24):
--     approving is refused by the database (completion_requirements_not_met:
--     attendance_below_minimum / attendance_not_recorded); Remedial stays possible, and the
--     check is repeated at every approval, so recording a missed session fixes it.
--   * already approved completions are not touched.
-- Replaced whole, same signatures: check_certificate_eligibility, _completion_sync,
-- completion_overview (latest 20261109010000) and _program_offering_snapshot,
-- _program_offering_problem, _program_apply_offering (latest 20261110020000); each only
-- gains the attendance rule. New: attendance_summary. Safe to run more than once.

BEGIN;

ALTER TABLE public.course_offerings
  ADD COLUMN IF NOT EXISTS completion_min_attendance_pct integer NOT NULL DEFAULT 0;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_offerings_min_attendance_range') THEN
    ALTER TABLE public.course_offerings ADD CONSTRAINT course_offerings_min_attendance_range
      CHECK (completion_min_attendance_pct BETWEEN 0 AND 100);
  END IF;
END $$;

-- ------------------------------------------------------------- attendance summary
-- Attendance of one enrolment against its offering's rule. For the participant, the
-- people who manage programs or decide completions, and internal calls; others get NULL.
CREATE OR REPLACE FUNCTION public.attendance_summary(_enrolment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_e RECORD; v_recorded integer; v_attended integer;
BEGIN
  SELECT e.id, e.user_id, e.course_offering_id, COALESCE(o.completion_min_attendance_pct, 0) AS req
    INTO v_e
    FROM public.enrolments e JOIN public.course_offerings o ON o.id = e.course_offering_id
   WHERE e.id = _enrolment_id;
  IF v_e.id IS NULL THEN RETURN NULL; END IF;
  IF v_uid IS NOT NULL AND v_uid <> v_e.user_id
     AND NOT (public._program_can_manage(v_uid) OR public._can_decide_review(v_uid) OR public.has_rbac_role(v_uid, 'reviewer')) THEN
    RETURN NULL;
  END IF;
  SELECT count(*) INTO v_recorded FROM public.offering_sessions s
   WHERE s.course_offering_id = v_e.course_offering_id
     AND EXISTS (SELECT 1 FROM public.attendance_records a WHERE a.session_id = s.id);
  SELECT count(*) INTO v_attended FROM public.attendance_records a
    JOIN public.offering_sessions s ON s.id = a.session_id
   WHERE s.course_offering_id = v_e.course_offering_id AND a.enrolment_id = _enrolment_id
     AND a.status IN ('present', 'late');
  RETURN jsonb_build_object(
    'required_pct', v_e.req,
    'sessions_recorded', v_recorded,
    'sessions_attended', v_attended,
    'pct', CASE WHEN v_recorded = 0 THEN NULL ELSE floor(v_attended * 100.0 / v_recorded)::integer END,
    'met', v_e.req = 0 OR (v_recorded > 0 AND v_attended * 100 >= v_e.req * v_recorded));
END $$;
REVOKE ALL ON FUNCTION public.attendance_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attendance_summary(uuid) TO authenticated, service_role;

-- ------------------------------------------------------------- eligibility
-- Latest definition (20261109010000) plus the attendance rule (after modules and the
-- evaluation) and an "attendance" object in every answer.
CREATE OR REPLACE FUNCTION public.check_certificate_eligibility(_enrolment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_enrolment RECORD; v_module_count integer; v_completed_count integer; v_ce_submitted boolean;
  v_completion RECORD; v_extra jsonb; v_att jsonb;
BEGIN
  SELECT e.id, e.user_id, e.course_offering_id, e.enrolment_status, o.master_course_id,
         COALESCE(o.completion_evaluation_required, false) AS evaluation_required,
         o.completion_evaluation_template_id AS evaluation_template_id,
         o.self_paced_access_model::text AS access_model,
         (SELECT t.status FROM public.completion_evaluation_templates t WHERE t.id = o.completion_evaluation_template_id) AS template_status
    INTO v_enrolment
    FROM public.enrolments e JOIN public.course_offerings o ON o.id = e.course_offering_id
   WHERE e.id = _enrolment_id;
  IF v_enrolment.id IS NULL THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'enrolment_not_found');
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.completion_evaluation_submissions s
                  WHERE s.enrolment_id = _enrolment_id AND s.status = 'submitted') INTO v_ce_submitted;
  SELECT c.status, c.decision_note, c.certificate_held_reason INTO v_completion
    FROM public.course_completions c WHERE c.enrolment_id = _enrolment_id;
  v_att := public.attendance_summary(_enrolment_id);
  v_extra := jsonb_build_object('completion_evaluation_submitted', v_ce_submitted,
    'completion_status', v_completion.status, 'decision_note', v_completion.decision_note,
    'certificate_held_reason', v_completion.certificate_held_reason,
    'payment_required', COALESCE(v_enrolment.access_model IN ('paid', 'free_to_learn'), false),
    'evaluation_required', v_enrolment.evaluation_required,
    'attendance', v_att);

  IF v_enrolment.enrolment_status = 'withdrawn' THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'enrolment_not_active') || v_extra;
  END IF;

  SELECT COUNT(*) INTO v_module_count FROM public.master_modules WHERE master_course_id = v_enrolment.master_course_id;
  SELECT COUNT(DISTINCT p.learning_activity_id) INTO v_completed_count
    FROM public.progress_records p
    JOIN public.master_modules mm ON mm.master_course_id = v_enrolment.master_course_id
                                 AND p.learning_activity_id = 'module:' || mm.module_code
   WHERE p.enrolment_id = _enrolment_id AND p.status = 'completed';

  IF v_module_count = 0 THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'no_modules_configured') || v_extra;
  END IF;
  IF v_completed_count < v_module_count THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'modules_incomplete',
      'completed', v_completed_count, 'required', v_module_count) || v_extra;
  END IF;
  IF v_enrolment.evaluation_required THEN
    -- A retired template cannot be started any more: that is for the admin to fix, not the participant.
    IF v_enrolment.evaluation_template_id IS NULL OR v_enrolment.template_status IS DISTINCT FROM 'active' THEN
      -- An evaluation already sent counts even if the template was retired later.
      IF NOT v_ce_submitted THEN
        RETURN jsonb_build_object('eligible', false, 'reason', 'completion_evaluation_not_configured',
          'completed', v_completed_count, 'required', v_module_count) || v_extra;
      END IF;
    ELSIF NOT v_ce_submitted THEN
      RETURN jsonb_build_object('eligible', false, 'reason', 'completion_evaluation_missing',
        'completed', v_completed_count, 'required', v_module_count) || v_extra;
    END IF;
  END IF;
  -- Attendance rule (2cf): checked last, so the queue can show it as the only gap.
  IF v_att IS NOT NULL AND COALESCE((v_att->>'required_pct')::integer, 0) > 0 AND NOT COALESCE((v_att->>'met')::boolean, false) THEN
    RETURN jsonb_build_object('eligible', false,
      'reason', CASE WHEN COALESCE((v_att->>'sessions_recorded')::integer, 0) = 0 THEN 'attendance_not_recorded' ELSE 'attendance_below_minimum' END,
      'completed', v_completed_count, 'required', v_module_count) || v_extra;
  END IF;
  RETURN jsonb_build_object('eligible', true, 'completed', v_completed_count, 'required', v_module_count) || v_extra;
END $$;
REVOKE ALL ON FUNCTION public.check_certificate_eligibility(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_certificate_eligibility(uuid) TO authenticated, service_role;

-- The Completion Record is also formed when only attendance is missing, so the
-- participant reaches Review Completion (Slide 24: "Memenuhi syarat? Tidak -> Remedial").
CREATE OR REPLACE FUNCTION public._completion_sync(_enrolment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_enr public.enrolments; v_elig jsonb; v_id uuid;
BEGIN
  SELECT * INTO v_enr FROM public.enrolments WHERE id = _enrolment_id FOR UPDATE;
  IF v_enr.id IS NULL OR v_enr.enrolment_status = 'withdrawn' THEN RETURN; END IF;
  v_elig := public.check_certificate_eligibility(_enrolment_id);
  IF NOT COALESCE((v_elig->>'eligible')::boolean, false)
     AND COALESCE(v_elig->>'reason', '') NOT IN ('attendance_below_minimum', 'attendance_not_recorded') THEN
    RETURN;
  END IF;

  INSERT INTO public.course_completions (enrolment_id, user_id, course_offering_id, modules_completed, modules_required, evaluation_submitted)
  VALUES (v_enr.id, v_enr.user_id, v_enr.course_offering_id, (v_elig->>'completed')::integer, (v_elig->>'required')::integer,
          COALESCE((v_elig->>'completion_evaluation_submitted')::boolean, false))
  ON CONFLICT (enrolment_id) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    PERFORM public._learning_audit('completion_submitted', v_enr.user_id, 'course_completion', v_id::text,
      jsonb_build_object('enrolment_id', v_enr.id, 'offering_id', v_enr.course_offering_id,
                         'requirements_met', COALESCE((v_elig->>'eligible')::boolean, false)));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public._completion_sync(uuid) FROM PUBLIC, anon, authenticated;

-- Queue: every row not yet approved carries its current requirement check.
CREATE OR REPLACE FUNCTION public.completion_overview(_status text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT (public._can_decide_review(v_uid) OR public.has_rbac_role(v_uid, 'operator') OR public.has_rbac_role(v_uid, 'reviewer')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF _status NOT IN ('pending_review', 'remedial', 'approved') OR _status IS NULL THEN RAISE EXCEPTION 'completion_status_invalid'; END IF;
  RETURN jsonb_build_object(
    'canDecide', public._can_decide_review(v_uid),
    'counts', (SELECT jsonb_build_object(
        'pending_review', count(*) FILTER (WHERE status = 'pending_review'),
        'remedial', count(*) FILTER (WHERE status = 'remedial'),
        'approved', count(*) FILTER (WHERE status = 'approved')) FROM public.course_completions),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'status', c.status, 'updatedAt', c.updated_at, 'createdAt', c.created_at, 'decidedAt', c.decided_at,
        'decisionNote', c.decision_note, 'mine', c.user_id = v_uid,
        'participantName', COALESCE(NULLIF(btrim((SELECT p.display_name FROM public.profiles p WHERE p.id = c.user_id)), ''), 'Peserta'),
        'decidedBy', (SELECT p.display_name FROM public.profiles p WHERE p.id = c.decided_by),
        'offeringCode', o.offering_code, 'offeringTitle', o.offering_title, 'courseTitle', m.title,
        'modulesCompleted', c.modules_completed, 'modulesRequired', c.modules_required,
        'evaluationRequired', COALESCE(o.completion_evaluation_required, false), 'evaluationSubmitted', c.evaluation_submitted,
        'enrolmentStatus', e.enrolment_status,
        'certificateNumber', (SELECT ce.certificate_number FROM public.certificates ce WHERE ce.id = c.certificate_id),
        'certificateHeldReason', c.certificate_held_reason,
        'minAttendancePct', COALESCE(o.completion_min_attendance_pct, 0),
        'requirements', CASE WHEN c.status <> 'approved' THEN public.check_certificate_eligibility(c.enrolment_id) END)
        ORDER BY c.updated_at DESC)
      FROM (SELECT * FROM public.course_completions WHERE status = _status ORDER BY updated_at DESC LIMIT 500) c
      JOIN public.enrolments e ON e.id = c.enrolment_id
      JOIN public.course_offerings o ON o.id = c.course_offering_id
      JOIN public.master_courses m ON m.id = o.master_course_id), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.completion_overview(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.completion_overview(text) TO authenticated;

-- ------------------------------------------------------------- Program Academy form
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
    'required_documents', o.required_documents)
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
    -- No payment exists yet: "paid" and "certificate for a fee" would hand out certificates for free.
    IF _p->>'self_paced_access_model' IN ('paid', 'free_to_learn') THEN RETURN 'program_access_model_unsupported'; END IF;
    IF jsonb_typeof(_p->'cohort_payment_responsibility') NOT IN ('null') AND _p ? 'cohort_payment_responsibility' THEN RETURN 'program_payment_not_applicable'; END IF;
  ELSE
    IF COALESCE(_p->>'cohort_payment_responsibility', '') NOT IN
       ('participant', 'institution', 'sponsor_or_partner', 'government_or_public_funding', 'cost_sharing', 'to_be_determined') THEN
      RETURN 'program_payment_required';
    END IF;
    IF jsonb_typeof(_p->'self_paced_access_model') NOT IN ('null') AND _p ? 'self_paced_access_model' THEN RETURN 'program_self_paced_access_not_applicable'; END IF;
  END IF;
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
      completion_min_attendance_pct, admin_version)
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
      v_eval, CASE WHEN v_eval THEN v_p->>'completion_evaluation_context' END, 'operator', now(), _uid, v_tpl, v_docs, v_att, 1)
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
      completion_min_attendance_pct = v_att,
      admin_version = admin_version + 1, updated_at = now()
    WHERE id = v_id RETURNING admin_version INTO v_version;
  END IF;
  INSERT INTO public.course_offering_versions (course_offering_id, version, snapshot, draft_id, approved_by)
  VALUES (v_id, v_version, public._program_offering_snapshot(v_id), _d.id, _uid);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public._program_apply_offering(public.academy_program_drafts, uuid) FROM PUBLIC, anon, authenticated;

COMMIT;

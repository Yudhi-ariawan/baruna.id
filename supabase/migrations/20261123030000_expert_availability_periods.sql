-- ============================================================================
-- PB-EXP-03 (Slide 38) #4a: expert availability and activity dates
-- ============================================================================
-- Slide 38, "Aturan Utama": the assignment depends on the expert's
-- availability ("Cek Availability Expert"), and the activity has dates.
-- Before this migration the request had no structured activity date (only
-- free text in the form) and the expert could not say when they are away, so
-- the BARUNA team assigned blind.
--
-- * expert_unavailable_periods: dates the expert cannot take an assignment
--   (leave, other duties). Written by the expert from the Trainer Portal
--   through RPCs only; readable by the owner and the governance roles.
-- * expert_availability (exists since 20260728124923) gets RPCs so the expert
--   can keep the general status (available / limited / unavailable), modes,
--   hours per month and the window; until now only governance could write it.
-- * expert_service_requests.activity_starts_on / activity_ends_on: the
--   activity dates. Filled from the form's date field when it is a real date
--   (speaker "eventDate", reviewer "completionDate"); otherwise the BARUNA team
--   sets them (admin_service_request_set_dates).
-- * _expert_availability_check(): one rule used by every screen and by the
--   assign guard:
--     - an unavailable period of the expert that overlaps the activity dates
--       BLOCKS the assignment (decision of the project owner, 23 Nov 2026);
--     - another active assignment of the same expert on overlapping dates and
--       the general status / window are WARNINGS only (the team decides).
-- * admin_service_request_transition: 'assign' and 'schedule' need activity
--   dates; 'assign' is refused while the expert is unavailable on those dates.
-- Re-runnable: IF NOT EXISTS / CREATE OR REPLACE, same signatures except
-- admin_service_request_assignable_experts, which gains an optional argument.

BEGIN;

-- ---------------------------------------------------------------- activity dates
ALTER TABLE public.expert_service_requests
  ADD COLUMN IF NOT EXISTS activity_starts_on date,
  ADD COLUMN IF NOT EXISTS activity_ends_on date;

DO $$ BEGIN
  ALTER TABLE public.expert_service_requests
    ADD CONSTRAINT expert_service_requests_activity_dates_ck
    CHECK (activity_ends_on IS NULL OR (activity_starts_on IS NOT NULL AND activity_ends_on >= activity_starts_on));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS expert_service_requests_expert_dates_idx
  ON public.expert_service_requests(target_expert_id, activity_starts_on)
  WHERE target_expert_id IS NOT NULL AND activity_starts_on IS NOT NULL;

-- A real calendar date or NULL ("2026-02-30", "next month" -> NULL).
CREATE OR REPLACE FUNCTION public._safe_iso_date(_value text)
RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
BEGIN
  IF _value IS NULL OR btrim(_value) !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN NULL; END IF;
  RETURN btrim(_value)::date;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._safe_iso_date(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._safe_iso_date(text) TO authenticated, service_role;

-- Form date -> activity date, only while the team has not set one.
CREATE OR REPLACE FUNCTION public._service_request_default_dates()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_date date;
BEGIN
  IF NEW.activity_starts_on IS NULL THEN
    v_date := COALESCE(public._safe_iso_date(NEW.payload #>> '{values,eventDate}'),
                       public._safe_iso_date(NEW.payload #>> '{values,completionDate}'));
    IF v_date IS NOT NULL THEN
      NEW.activity_starts_on := v_date;
      NEW.activity_ends_on := v_date;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expert_service_requests_default_dates ON public.expert_service_requests;
CREATE TRIGGER expert_service_requests_default_dates
  BEFORE INSERT OR UPDATE OF payload ON public.expert_service_requests
  FOR EACH ROW EXECUTE FUNCTION public._service_request_default_dates();

-- Existing rows. updated_at is kept (the touch trigger is paused) so open
-- admin screens do not hit the optimistic lock and list order stays the same.
ALTER TABLE public.expert_service_requests DISABLE TRIGGER expert_service_requests_touch;
UPDATE public.expert_service_requests
   SET activity_starts_on = COALESCE(public._safe_iso_date(payload #>> '{values,eventDate}'),
                                     public._safe_iso_date(payload #>> '{values,completionDate}')),
       activity_ends_on = COALESCE(public._safe_iso_date(payload #>> '{values,eventDate}'),
                                   public._safe_iso_date(payload #>> '{values,completionDate}'))
 WHERE activity_starts_on IS NULL
   AND COALESCE(public._safe_iso_date(payload #>> '{values,eventDate}'),
                public._safe_iso_date(payload #>> '{values,completionDate}')) IS NOT NULL;
ALTER TABLE public.expert_service_requests ENABLE TRIGGER expert_service_requests_touch;

-- ---------------------------------------------------------------- unavailable periods
CREATE TABLE IF NOT EXISTS public.expert_unavailable_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expert_id uuid NOT NULL REFERENCES public.experts(id) ON DELETE CASCADE,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 200),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expert_unavailable_periods_range_ck CHECK (ends_on >= starts_on AND ends_on - starts_on <= 366),
  CONSTRAINT expert_unavailable_periods_uniq UNIQUE (expert_id, starts_on, ends_on)
);
CREATE INDEX IF NOT EXISTS expert_unavailable_periods_expert_idx
  ON public.expert_unavailable_periods(expert_id, starts_on);

ALTER TABLE public.expert_unavailable_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expert_unavailable_periods FROM anon, authenticated;
GRANT SELECT ON public.expert_unavailable_periods TO authenticated;
GRANT ALL ON public.expert_unavailable_periods TO service_role;
DROP POLICY IF EXISTS expert_unavailable_periods_read ON public.expert_unavailable_periods;
CREATE POLICY expert_unavailable_periods_read ON public.expert_unavailable_periods
  FOR SELECT TO authenticated USING (public._expert_child_read(expert_id));
-- Writes are RPC-only.

-- ---------------------------------------------------------------- the rule
-- Statuses in which a request holds the expert's time.
CREATE OR REPLACE FUNCTION public._expert_availability_check(
  _expert_id uuid, _starts date, _ends date, _exclude_request uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ends date := COALESCE(_ends, _starts);
  v_av public.expert_availability%ROWTYPE;
  v_periods jsonb := '[]'::jsonb;
  v_clashes jsonb := '[]'::jsonb;
  v_outside boolean := false;
BEGIN
  SELECT * INTO v_av FROM public.expert_availability WHERE expert_id = _expert_id;

  IF _starts IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'startsOn', p.starts_on, 'endsOn', p.ends_on, 'reason', p.reason) ORDER BY p.starts_on), '[]'::jsonb)
      INTO v_periods
      FROM public.expert_unavailable_periods p
     WHERE p.expert_id = _expert_id AND p.starts_on <= v_ends AND p.ends_on >= _starts;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'requestNumber', r.request_number, 'status', r.status,
             'startsOn', r.activity_starts_on, 'endsOn', COALESCE(r.activity_ends_on, r.activity_starts_on))
             ORDER BY r.activity_starts_on), '[]'::jsonb)
      INTO v_clashes
      FROM public.expert_service_requests r
     WHERE r.target_expert_id = _expert_id AND r.assigned_at IS NOT NULL
       AND r.status IN ('expert_contacted','information_requested','confirmed','scheduled')
       AND r.id IS DISTINCT FROM _exclude_request
       AND r.activity_starts_on <= v_ends
       AND COALESCE(r.activity_ends_on, r.activity_starts_on) >= _starts;

    v_outside := (v_av.next_available_from IS NOT NULL AND _starts < v_av.next_available_from)
              OR (v_av.available_until IS NOT NULL AND v_ends > v_av.available_until);
  END IF;

  RETURN jsonb_build_object(
    'status', COALESCE(v_av.availability_status::text, 'unknown'),
    'availableModes', COALESCE(to_jsonb(v_av.available_modes), '[]'::jsonb),
    'nextAvailableFrom', v_av.next_available_from,
    'availableUntil', v_av.available_until,
    'datesMissing', _starts IS NULL,
    'blocked', jsonb_array_length(v_periods) > 0,
    'outsideWindow', v_outside,
    'periods', v_periods,
    'clashes', v_clashes
  );
END $$;
REVOKE ALL ON FUNCTION public._expert_availability_check(uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- expert (Trainer Portal)
CREATE OR REPLACE FUNCTION public.trainer_availability_get()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_expert uuid; v_av public.expert_availability%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  v_expert := public._active_trainer_expert_id(auth.uid());
  IF v_expert IS NULL THEN RAISE EXCEPTION 'active_trainer_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_av FROM public.expert_availability WHERE expert_id = v_expert;
  RETURN jsonb_build_object(
    'expertId', v_expert,
    'saved', v_av.expert_id IS NOT NULL,
    'status', COALESCE(v_av.availability_status::text, 'available'),
    'availableModes', COALESCE(to_jsonb(v_av.available_modes), '[]'::jsonb),
    'hoursPerMonth', v_av.hours_per_month,
    'nextAvailableFrom', v_av.next_available_from,
    'availableUntil', v_av.available_until,
    'notes', v_av.notes,
    'visibility', COALESCE(v_av.visibility::text, 'public'),
    'updatedAt', v_av.updated_at,
    'periods', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'startsOn', p.starts_on, 'endsOn', p.ends_on, 'reason', p.reason) ORDER BY p.starts_on)
      FROM public.expert_unavailable_periods p
      WHERE p.expert_id = v_expert AND p.ends_on >= current_date), '[]'::jsonb),
    'assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'requestNumber', r.request_number, 'status', r.status,
        'startsOn', r.activity_starts_on, 'endsOn', COALESCE(r.activity_ends_on, r.activity_starts_on)) ORDER BY r.activity_starts_on)
      FROM public.expert_service_requests r
      WHERE r.target_expert_id = v_expert AND r.assigned_at IS NOT NULL
        AND r.status IN ('expert_contacted','information_requested','confirmed','scheduled')
        AND r.activity_starts_on IS NOT NULL
        AND COALESCE(r.activity_ends_on, r.activity_starts_on) >= current_date), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION public.trainer_availability_save(
  _status text, _modes text[], _hours_per_month int, _next_available_from date,
  _available_until date, _notes text, _visibility text DEFAULT 'public'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_expert uuid; v_before jsonb; v_modes text[];
BEGIN
  v_expert := public._active_trainer_expert_id(v_uid);
  IF v_expert IS NULL THEN RAISE EXCEPTION 'active_trainer_required' USING ERRCODE = '42501'; END IF;
  IF _status IS NULL OR _status NOT IN ('available','limited','unavailable') THEN RAISE EXCEPTION 'invalid_availability_status'; END IF;
  IF _visibility IS NULL OR _visibility NOT IN ('public','private') THEN RAISE EXCEPTION 'invalid_visibility'; END IF;
  SELECT COALESCE(array_agg(DISTINCT m ORDER BY m), '{}') INTO v_modes FROM unnest(COALESCE(_modes, '{}')) m;
  IF NOT v_modes <@ ARRAY['Hybrid','Online','Onsite'] THEN RAISE EXCEPTION 'invalid_availability_mode'; END IF;
  IF _hours_per_month IS NOT NULL AND (_hours_per_month < 0 OR _hours_per_month > 300) THEN RAISE EXCEPTION 'invalid_hours_per_month'; END IF;
  IF _next_available_from IS NOT NULL AND _available_until IS NOT NULL AND _available_until < _next_available_from THEN
    RAISE EXCEPTION 'availability_window_invalid';
  END IF;
  IF char_length(COALESCE(_notes, '')) > 500 THEN RAISE EXCEPTION 'availability_notes_too_long'; END IF;

  SELECT to_jsonb(a) INTO v_before FROM public.expert_availability a WHERE a.expert_id = v_expert;
  INSERT INTO public.expert_availability AS a (expert_id, availability_status, available_modes, hours_per_month,
                                               next_available_from, available_until, notes, visibility)
  VALUES (v_expert, _status::public.availability_status_v1, v_modes, _hours_per_month, _next_available_from,
          _available_until, NULLIF(btrim(COALESCE(_notes, '')), ''), _visibility::public.registry_visibility_v1)
  ON CONFLICT (expert_id) DO UPDATE SET
    availability_status = EXCLUDED.availability_status, available_modes = EXCLUDED.available_modes,
    hours_per_month = EXCLUDED.hours_per_month, next_available_from = EXCLUDED.next_available_from,
    available_until = EXCLUDED.available_until, notes = EXCLUDED.notes, visibility = EXCLUDED.visibility;

  INSERT INTO public.admin_audit_log(event_type, actor_id, target_user_id, entity_type, entity_id, before_data, after_data)
  SELECT 'expert_availability.saved', v_uid, v_uid, 'expert', v_expert::text, v_before, to_jsonb(a)
    FROM public.expert_availability a WHERE a.expert_id = v_expert;
  RETURN public.trainer_availability_get();
END $$;

CREATE OR REPLACE FUNCTION public.trainer_unavailable_period_add(_starts_on date, _ends_on date, _reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_expert uuid; v_id uuid; v_check jsonb;
BEGIN
  v_expert := public._active_trainer_expert_id(v_uid);
  IF v_expert IS NULL THEN RAISE EXCEPTION 'active_trainer_required' USING ERRCODE = '42501'; END IF;
  IF _starts_on IS NULL OR _ends_on IS NULL OR _ends_on < _starts_on THEN RAISE EXCEPTION 'period_dates_invalid'; END IF;
  IF _ends_on < current_date THEN RAISE EXCEPTION 'period_in_past'; END IF;
  IF _ends_on - _starts_on > 366 THEN RAISE EXCEPTION 'period_too_long'; END IF;
  IF char_length(COALESCE(_reason, '')) > 200 THEN RAISE EXCEPTION 'period_reason_too_long'; END IF;
  -- Serialise this expert's period writes (two devices at once).
  PERFORM 1 FROM public.experts WHERE id = v_expert FOR UPDATE;
  IF (SELECT count(*) FROM public.expert_unavailable_periods WHERE expert_id = v_expert AND ends_on >= current_date) >= 50 THEN
    RAISE EXCEPTION 'too_many_periods';
  END IF;

  -- Same dates twice (double click) -> the existing row.
  INSERT INTO public.expert_unavailable_periods(expert_id, starts_on, ends_on, reason, created_by)
  VALUES (v_expert, _starts_on, _ends_on, NULLIF(btrim(COALESCE(_reason, '')), ''), v_uid)
  ON CONFLICT (expert_id, starts_on, ends_on) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.expert_unavailable_periods
     WHERE expert_id = v_expert AND starts_on = _starts_on AND ends_on = _ends_on;
  ELSE
    INSERT INTO public.admin_audit_log(event_type, actor_id, target_user_id, entity_type, entity_id, after_data)
    SELECT 'expert_availability.period_added', v_uid, v_uid, 'expert', v_expert::text, to_jsonb(p)
      FROM public.expert_unavailable_periods p WHERE p.id = v_id;
  END IF;

  -- Assignments the expert already holds on those dates: the team must be told.
  v_check := public._expert_availability_check(v_expert, _starts_on, _ends_on, NULL);
  RETURN jsonb_build_object('id', v_id, 'clashes', v_check->'clashes');
END $$;

CREATE OR REPLACE FUNCTION public.trainer_unavailable_period_delete(_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_expert uuid; v_row public.expert_unavailable_periods%ROWTYPE;
BEGIN
  v_expert := public._active_trainer_expert_id(v_uid);
  IF v_expert IS NULL THEN RAISE EXCEPTION 'active_trainer_required' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.expert_unavailable_periods WHERE id = _period_id AND expert_id = v_expert RETURNING * INTO v_row;
  IF v_row.id IS NOT NULL THEN
    INSERT INTO public.admin_audit_log(event_type, actor_id, target_user_id, entity_type, entity_id, before_data)
    VALUES ('expert_availability.period_deleted', v_uid, v_uid, 'expert', v_expert::text, to_jsonb(v_row));
  END IF;
  -- Already gone (second device) is not an error.
  RETURN jsonb_build_object('id', _period_id, 'deleted', true);
END $$;

-- ---------------------------------------------------------------- BARUNA team
CREATE OR REPLACE FUNCTION public.admin_service_request_set_dates(
  _request_id uuid, _starts_on date, _ends_on date, _expected_updated_at timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_before public.expert_service_requests%ROWTYPE; v_row public.expert_service_requests%ROWTYPE;
        v_ends date := COALESCE(_ends_on, _starts_on);
BEGIN
  IF NOT public._is_service_admin(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _starts_on IS NULL OR v_ends < _starts_on THEN RAISE EXCEPTION 'activity_dates_invalid'; END IF;
  IF v_ends - _starts_on > 366 THEN RAISE EXCEPTION 'activity_dates_too_long'; END IF;

  SELECT * INTO v_before FROM public.expert_service_requests WHERE id = _request_id FOR UPDATE;
  IF v_before.id IS NULL OR v_before.status = 'draft' THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_before.requester_id = v_uid THEN RAISE EXCEPTION 'cannot_process_own_request'; END IF;
  -- Same dates again (double click, second device): nothing to do.
  IF v_before.activity_starts_on = _starts_on AND v_before.activity_ends_on = v_ends THEN
    RETURN jsonb_build_object('id', v_before.id, 'status', v_before.status, 'startsOn', _starts_on,
                              'endsOn', v_ends, 'updatedAt', v_before.updated_at);
  END IF;
  IF _expected_updated_at IS NOT NULL AND v_before.updated_at <> _expected_updated_at THEN
    RAISE EXCEPTION 'stale_request: data telah diubah oleh pengguna lain, muat ulang.';
  END IF;
  IF v_before.status IN ('completed','declined','cancelled') THEN
    RAISE EXCEPTION 'invalid_transition: tanggal tidak dapat diubah dari status %', v_before.status;
  END IF;
  -- Before the expert agreed, the activity cannot be in the past.
  IF v_before.status NOT IN ('confirmed','scheduled') AND _starts_on < current_date THEN
    RAISE EXCEPTION 'activity_dates_in_past';
  END IF;

  UPDATE public.expert_service_requests SET activity_starts_on = _starts_on, activity_ends_on = v_ends
   WHERE id = _request_id RETURNING * INTO v_row;
  PERFORM public._service_request_log(_request_id, v_uid, 'admin', 'set_dates', v_before.status, v_before.status,
    'Tanggal kegiatan: ' || to_char(_starts_on, 'DD-MM-YYYY')
      || CASE WHEN v_ends <> _starts_on THEN ' s.d. ' || to_char(v_ends, 'DD-MM-YYYY') ELSE '' END);
  INSERT INTO public.admin_audit_log(event_type, actor_id, target_user_id, entity_type, entity_id, before_data, after_data)
  VALUES ('expert_service_request.admin_set_dates', v_uid, v_before.requester_id, 'expert_service_request',
          v_row.id::text, to_jsonb(v_before), to_jsonb(v_row));
  RETURN jsonb_build_object('id', v_row.id, 'status', v_row.status, 'startsOn', v_row.activity_starts_on,
                            'endsOn', v_row.activity_ends_on, 'updatedAt', v_row.updated_at);
END $$;

-- Candidate list, now with each expert's availability for the request's dates.
DROP FUNCTION IF EXISTS public.admin_service_request_assignable_experts(text);
CREATE OR REPLACE FUNCTION public.admin_service_request_assignable_experts(_search text DEFAULT NULL, _request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_q text := lower(NULLIF(btrim(COALESCE(_search, '')), '')); v_result jsonb; v_req public.expert_service_requests%ROWTYPE;
BEGIN
  IF NOT public._is_service_admin(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _request_id IS NOT NULL THEN
    SELECT * INTO v_req FROM public.expert_service_requests WHERE id = _request_id;
  END IF;
  SELECT COALESCE(jsonb_agg(x.obj ORDER BY x.blocked, x.name), '[]'::jsonb) INTO v_result FROM (
    SELECT y.name, (y.availability->>'blocked')::boolean AS blocked, y.base || jsonb_build_object('availability', y.availability) AS obj
    FROM (
      SELECT e.display_name AS name,
        jsonb_build_object(
          'id', e.id, 'name', e.display_name, 'slug', e.slug, 'headline', e.headline,
          'country', e.country, 'expertiseAreas', COALESCE(to_jsonb(e.expertise_areas), '[]'::jsonb),
          'ownerId', COALESCE(e.original_contributor_id, e.created_by),
          'openAssignments', (SELECT count(*) FROM public.expert_service_requests r
                               WHERE r.target_expert_id = e.id AND r.assigned_at IS NOT NULL
                                 AND r.status IN ('expert_contacted','information_requested','confirmed','scheduled'))
        ) AS base,
        public._expert_availability_check(e.id, v_req.activity_starts_on, v_req.activity_ends_on, v_req.id) AS availability
      FROM public.experts e
      WHERE e.current_status = 'published' AND e.visibility = 'public'
        AND public._expert_has_active_portal(e.id)
        AND (v_q IS NULL
             OR strpos(lower(e.display_name), v_q) > 0
             OR strpos(lower(COALESCE(e.headline, '')), v_q) > 0
             OR strpos(lower(COALESCE(array_to_string(e.expertise_areas, ' '), '')), v_q) > 0)
      ORDER BY e.display_name LIMIT 50
    ) y
  ) x;
  RETURN v_result;
END $$;

-- Latest definition from 20261014040000, plus: dates required for assign and
-- schedule; assign refused while the expert is unavailable on those dates.
CREATE OR REPLACE FUNCTION public.admin_service_request_transition(
  _request_id uuid, _action text, _expected_updated_at timestamptz,
  _message text DEFAULT NULL, _expert_id uuid DEFAULT NULL, _completion jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_before public.expert_service_requests%ROWTYPE;
  v_to text;
  v_allowed text[];
  v_history uuid;
  v_title text;
  v_check jsonb;
BEGIN
  IF NOT public._is_service_admin(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF char_length(COALESCE(_message, '')) > 2000 THEN RAISE EXCEPTION 'message_too_long'; END IF;

  SELECT * INTO v_before FROM public.expert_service_requests WHERE id = _request_id FOR UPDATE;
  IF v_before.id IS NULL OR v_before.status = 'draft' THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_before.requester_id = v_uid THEN RAISE EXCEPTION 'cannot_process_own_request'; END IF;
  IF _expected_updated_at IS NOT NULL AND v_before.updated_at <> _expected_updated_at THEN
    RAISE EXCEPTION 'stale_request: data telah diubah oleh pengguna lain, muat ulang.';
  END IF;

  CASE _action
    WHEN 'review' THEN v_to := 'under_review'; v_allowed := ARRAY['submitted'];
    WHEN 'matching' THEN v_to := 'expert_matching'; v_allowed := ARRAY['submitted','under_review'];
    WHEN 'assign' THEN v_to := 'expert_contacted';
      v_allowed := ARRAY['submitted','under_review','expert_matching','expert_contacted','declined'];
    WHEN 'request_info' THEN v_to := 'information_requested';
      v_allowed := ARRAY['submitted','under_review','expert_matching'];
    WHEN 'schedule' THEN v_to := 'scheduled'; v_allowed := ARRAY['confirmed'];
    WHEN 'complete' THEN v_to := 'completed'; v_allowed := ARRAY['confirmed','scheduled'];
    WHEN 'decline' THEN v_to := 'declined';
      v_allowed := ARRAY['submitted','under_review','expert_matching','expert_contacted','information_requested'];
    WHEN 'cancel' THEN v_to := 'cancelled';
      v_allowed := ARRAY['submitted','under_review','expert_matching','expert_contacted','information_requested','confirmed','scheduled'];
    ELSE RAISE EXCEPTION 'invalid_action';
  END CASE;

  IF NOT (v_before.status = ANY (v_allowed)) THEN
    RAISE EXCEPTION 'invalid_transition: % tidak dapat dilakukan dari status %', _action, v_before.status;
  END IF;
  IF _action IN ('request_info','decline','cancel') AND char_length(btrim(COALESCE(_message, ''))) < 5 THEN
    RAISE EXCEPTION 'message_required';
  END IF;
  IF _action IN ('assign','schedule') AND v_before.activity_starts_on IS NULL THEN
    RAISE EXCEPTION 'activity_dates_required';
  END IF;

  IF _action = 'assign' THEN
    IF _expert_id IS NULL THEN RAISE EXCEPTION 'expert_required'; END IF;
    IF _expert_id = v_before.target_expert_id AND v_before.status = 'expert_contacted' THEN
      RETURN jsonb_build_object('id', v_before.id, 'status', v_before.status);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.experts e WHERE e.id = _expert_id
                    AND e.current_status = 'published' AND e.visibility = 'public') THEN
      RAISE EXCEPTION 'expert_not_available';
    END IF;
    IF EXISTS (SELECT 1 FROM public.experts e WHERE e.id = _expert_id
                AND (e.original_contributor_id = v_before.requester_id OR e.created_by = v_before.requester_id)) THEN
      RAISE EXCEPTION 'conflict_of_interest: expert adalah pemohon sendiri';
    END IF;
    IF NOT public._expert_has_active_portal(_expert_id) THEN
      RAISE EXCEPTION 'expert_has_no_active_portal: expert belum berstatus trainer aktif sehingga tidak dapat menerima permintaan';
    END IF;
    v_check := public._expert_availability_check(_expert_id, v_before.activity_starts_on, v_before.activity_ends_on, v_before.id);
    IF (v_check->>'blocked')::boolean THEN
      RAISE EXCEPTION 'expert_unavailable_on_dates: expert mencatat tidak tersedia pada tanggal kegiatan';
    END IF;
    UPDATE public.expert_service_requests
       SET target_expert_id = _expert_id, status = v_to, assigned_by = v_uid, assigned_at = now(), responded_at = NULL
     WHERE id = _request_id;

  ELSIF _action = 'complete' THEN
    IF v_before.target_expert_id IS NULL THEN RAISE EXCEPTION 'expert_required'; END IF;
    v_title := NULLIF(btrim(COALESCE(_completion->>'activityTitle', '')), '');
    IF v_title IS NULL THEN RAISE EXCEPTION 'activity_title_required'; END IF;
    INSERT INTO public.expert_training_facilitation_history(
      expert_id, activity_title, organizer, role, start_date, end_date,
      participant_count, country, service_request_id, evidence_ref
    ) VALUES (
      v_before.target_expert_id, left(v_title, 240),
      NULLIF(btrim(COALESCE(_completion->>'organizer', '')), ''),
      v_before.request_type,
      COALESCE(NULLIF(_completion->>'startDate', '')::date, v_before.activity_starts_on),
      COALESCE(NULLIF(_completion->>'endDate', '')::date, v_before.activity_ends_on),
      NULLIF(_completion->>'participantCount', '')::int,
      NULLIF(btrim(COALESCE(_completion->>'country', '')), ''),
      v_before.id, v_before.request_number
    )
    ON CONFLICT (service_request_id) WHERE service_request_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_history;
    IF v_history IS NULL THEN
      SELECT id INTO v_history FROM public.expert_training_facilitation_history WHERE service_request_id = v_before.id;
    END IF;
    UPDATE public.expert_service_requests
       SET status = v_to, completed_at = now(), facilitation_history_id = v_history
     WHERE id = _request_id;

  ELSE
    UPDATE public.expert_service_requests SET status = v_to WHERE id = _request_id;
  END IF;

  PERFORM public._service_request_log(_request_id, v_uid, 'admin', _action, v_before.status, v_to, _message);
  INSERT INTO public.admin_audit_log(event_type,actor_id,target_user_id,entity_type,entity_id,before_data,after_data,metadata)
  SELECT 'expert_service_request.admin_' || _action, v_uid, v_before.requester_id, 'expert_service_request',
         r.id::text, to_jsonb(v_before), to_jsonb(r), jsonb_build_object('message', _message)
    FROM public.expert_service_requests r WHERE r.id = _request_id;

  RETURN jsonb_build_object('id', _request_id, 'status', v_to);
END $$;

-- ---------------------------------------------------------------- lists carry the dates
-- Latest definitions from 20261120010000, plus activityStartsOn / activityEndsOn.
CREATE OR REPLACE FUNCTION public.expert_service_requests_my()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id, 'requestNumber', r.request_number, 'type', r.request_type,
    'status', r.status, 'payload', r.payload, 'createdAt', r.created_at,
    'updatedAt', r.updated_at, 'targetExpertId', r.target_expert_id,
    'assignedExpert', CASE WHEN r.assigned_at IS NOT NULL THEN e.display_name END,
    'preferredExpert', CASE WHEN r.assigned_at IS NULL THEN e.display_name END,
    'targetExpertSlug', e.slug,
    'completedAt', r.completed_at,
    'activityStartsOn', r.activity_starts_on, 'activityEndsOn', r.activity_ends_on,
    'events', public._service_request_events_json(r.id)
  ) ORDER BY r.updated_at DESC), '[]'::jsonb)
  FROM public.expert_service_requests r LEFT JOIN public.experts e ON e.id = r.target_expert_id
  WHERE r.requester_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.trainer_service_requests()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_expert uuid; v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
  v_expert := public._active_trainer_expert_id(auth.uid());
  IF v_expert IS NULL THEN RAISE EXCEPTION 'active_trainer_required' USING ERRCODE='42501'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',r.id,'requestNumber',r.request_number,'type',r.request_type,'status',r.status,
    'payload',r.payload,'createdAt',r.created_at,'updatedAt',r.updated_at,
    'activityStartsOn', r.activity_starts_on, 'activityEndsOn', r.activity_ends_on,
    'events', public._service_request_events_json(r.id)
  ) ORDER BY r.updated_at DESC),'[]'::jsonb) INTO v_result
  FROM public.expert_service_requests r
  WHERE r.target_expert_id = v_expert AND r.assigned_at IS NOT NULL AND r.status <> 'draft';
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.admin_service_requests_list(
  _status text DEFAULT NULL, _search text DEFAULT NULL, _limit int DEFAULT 50, _offset int DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_items jsonb; v_total int; v_counts jsonb; v_q text := lower(NULLIF(btrim(COALESCE(_search, '')), ''));
BEGIN
  IF NOT public._is_service_admin(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  _limit := LEAST(GREATEST(COALESCE(_limit, 50), 1), 200);
  _offset := GREATEST(COALESCE(_offset, 0), 0);

  WITH base AS (
    SELECT r.*, p.display_name AS requester_name, u.email AS requester_email,
           e.display_name AS expert_name, e.slug AS expert_slug
    FROM public.expert_service_requests r
    LEFT JOIN public.profiles p ON p.id = r.requester_id
    LEFT JOIN auth.users u ON u.id = r.requester_id
    LEFT JOIN public.experts e ON e.id = r.target_expert_id
    WHERE r.status <> 'draft'
      AND (_status IS NULL OR _status = 'all' OR r.status = _status
           OR (_status = 'open' AND r.status IN ('submitted','under_review','expert_matching','expert_contacted','information_requested'))
           OR (_status = 'unassigned' AND r.assigned_at IS NULL AND r.status NOT IN ('completed','declined','cancelled')))
      AND (v_q IS NULL
           OR strpos(lower(r.request_number), v_q) > 0
           OR strpos(lower(COALESCE(p.display_name, '')), v_q) > 0
           OR strpos(lower(COALESCE(u.email, '')), v_q) > 0
           OR strpos(lower(COALESCE(e.display_name, '')), v_q) > 0
           OR strpos(lower(r.payload::text), v_q) > 0)
  )
  SELECT (SELECT count(*) FROM base),
         COALESCE((SELECT jsonb_agg(x.obj ORDER BY x.updated_at DESC) FROM (
           SELECT b.updated_at, jsonb_build_object(
             'id', b.id, 'requestNumber', b.request_number, 'type', b.request_type,
             'status', b.status, 'payload', b.payload, 'createdAt', b.created_at,
             'updatedAt', b.updated_at, 'submittedAt', b.submitted_at,
             'requesterId', b.requester_id, 'requesterName', b.requester_name,
             'requesterEmail', b.requester_email,
             'targetExpertId', b.target_expert_id,
             'assignedExpert', CASE WHEN b.assigned_at IS NOT NULL THEN b.expert_name END,
             'preferredExpert', CASE WHEN b.assigned_at IS NULL THEN b.expert_name END,
             'targetExpertSlug', b.expert_slug, 'assignedAt', b.assigned_at,
             'completedAt', b.completed_at, 'facilitationHistoryId', b.facilitation_history_id,
             'activityStartsOn', b.activity_starts_on, 'activityEndsOn', b.activity_ends_on,
             'events', public._service_request_events_json(b.id)
           ) AS obj
           FROM base b ORDER BY b.updated_at DESC LIMIT _limit OFFSET _offset
         ) x), '[]'::jsonb)
    INTO v_total, v_items;

  SELECT jsonb_build_object(
    'open', count(*) FILTER (WHERE status IN ('submitted','under_review','expert_matching','expert_contacted','information_requested')),
    'unassigned', count(*) FILTER (WHERE assigned_at IS NULL AND status NOT IN ('completed','declined','cancelled')),
    'confirmed', count(*) FILTER (WHERE status IN ('confirmed','scheduled')),
    'completed', count(*) FILTER (WHERE status = 'completed'),
    'closed', count(*) FILTER (WHERE status IN ('declined','cancelled'))
  ) INTO v_counts
  FROM public.expert_service_requests WHERE status <> 'draft';

  RETURN jsonb_build_object('items', v_items, 'total', v_total, 'counts', v_counts);
END $$;

-- ---------------------------------------------------------------- grants
REVOKE ALL ON FUNCTION public._service_request_default_dates() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trainer_availability_get() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trainer_availability_save(text, text[], int, date, date, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trainer_unavailable_period_add(date, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trainer_unavailable_period_delete(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_request_set_dates(uuid, date, date, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_request_assignable_experts(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_request_transition(uuid, text, timestamptz, text, uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.expert_service_requests_my() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trainer_service_requests() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_requests_list(text, text, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trainer_availability_get() TO authenticated;
GRANT EXECUTE ON FUNCTION public.trainer_availability_save(text, text[], int, date, date, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trainer_unavailable_period_add(date, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trainer_unavailable_period_delete(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_request_set_dates(uuid, date, date, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_request_assignable_experts(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_request_transition(uuid, text, timestamptz, text, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expert_service_requests_my() TO authenticated;
GRANT EXECUTE ON FUNCTION public.trainer_service_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_requests_list(text, text, int, int) TO authenticated;

COMMIT;

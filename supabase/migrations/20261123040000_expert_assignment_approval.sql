-- ============================================================================
-- PB-EXP-03 (Slide 38) #4b: candidate proposal and approval by a second person
-- ============================================================================
-- Slide 38: "Rekomendasi Expert" by the BARUNA team, then "Review & Approval
-- Assignment" before the assignment is active. Until now one admin chose the
-- expert and the assignment was active at once (action 'assign').
--
-- Decisions of the project owner (23 Nov 2026):
-- * the proposer is an Operator or Admin; the approver is an Approver or Admin
--   and never the person who proposed (four-eyes);
-- * a proposal names 1-3 candidates, each with a reason, and the activity
--   dates; an expert who recorded an unavailable period on those dates cannot
--   be proposed or approved (rule of 20261123030000), a clash with another
--   assignment is shown to the approver as a warning;
-- * converting a requester to an Expert Draft stays with Profile Claim (#3).
--
-- * new status 'assignment_review': candidates proposed, waiting for approval;
-- * expert_assignment_candidates: one row per candidate per proposal round,
--   with the reason, the availability seen at proposal time and the outcome;
-- * service_request_propose_candidates / service_request_decide_assignment;
-- * admin_service_request_transition: 'assign' is closed (use the proposal),
--   new 'unassign' (expert does not answer -> back to matching); operational
--   steps for Operator/Admin, closing (decline/cancel) for Approver/Admin;
-- * console RPCs open to Operator and Approver too (they had no Portal Admin),
--   so the same screen is in the curation console ("Penugasan Expert").
-- Re-runnable.

BEGIN;

-- ---------------------------------------------------------------- status
-- Whatever the old status check is called, drop it (the inline CHECK of
-- 20260921010000 has a generated name).
DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.expert_service_requests'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) ~ '\mstatus\M' AND pg_get_constraintdef(oid) ~ 'expert_matching'
  LOOP
    EXECUTE format('ALTER TABLE public.expert_service_requests DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.expert_service_requests ADD CONSTRAINT expert_service_requests_status_check CHECK (status IN (
  'draft','submitted','under_review','expert_matching','assignment_review','expert_contacted',
  'confirmed','scheduled','completed','declined','cancelled','information_requested'
));

ALTER TABLE public.expert_service_requests
  ADD COLUMN IF NOT EXISTS assignment_round integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS proposed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS proposed_at timestamptz;

-- ---------------------------------------------------------------- candidates
CREATE TABLE IF NOT EXISTS public.expert_assignment_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.expert_service_requests(id) ON DELETE CASCADE,
  round integer NOT NULL CHECK (round >= 1),
  rank smallint NOT NULL CHECK (rank BETWEEN 1 AND 3),
  expert_id uuid NOT NULL REFERENCES public.experts(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 1000),
  availability jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed','approved','not_selected','returned','withdrawn')),
  proposed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  proposed_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 2000),
  CONSTRAINT expert_assignment_candidates_uniq UNIQUE (request_id, round, expert_id),
  CONSTRAINT expert_assignment_candidates_rank_uniq UNIQUE (request_id, round, rank)
);
CREATE INDEX IF NOT EXISTS expert_assignment_candidates_expert_idx
  ON public.expert_assignment_candidates(expert_id, status);
-- At most one approved candidate per request (whatever the round).
CREATE UNIQUE INDEX IF NOT EXISTS expert_assignment_candidates_one_approved
  ON public.expert_assignment_candidates(request_id, round) WHERE status = 'approved';

-- ---------------------------------------------------------------- roles
-- Operator / Admin: run the request and propose candidates.
CREATE OR REPLACE FUNCTION public._service_request_can_operate(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND (public._is_service_admin(_user_id) OR public.has_rbac_role(_user_id, 'operator'))
$$;
-- Anyone in the lane: Operator, Admin, or a decider (Approver / Admin).
CREATE OR REPLACE FUNCTION public._service_request_can_view(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public._service_request_can_operate(_user_id) OR public._can_decide_review(_user_id)
$$;
REVOKE ALL ON FUNCTION public._service_request_can_operate(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._service_request_can_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._service_request_can_operate(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._service_request_can_view(uuid) TO authenticated, service_role;

ALTER TABLE public.expert_assignment_candidates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expert_assignment_candidates FROM anon, authenticated;
GRANT SELECT ON public.expert_assignment_candidates TO authenticated;
GRANT ALL ON public.expert_assignment_candidates TO service_role;
DROP POLICY IF EXISTS expert_assignment_candidates_read ON public.expert_assignment_candidates;
CREATE POLICY expert_assignment_candidates_read ON public.expert_assignment_candidates
  FOR SELECT TO authenticated USING (public._service_request_can_view(auth.uid()));
-- Writes are RPC-only.

-- Candidates of the current round, for the console.
CREATE OR REPLACE FUNCTION public._service_request_candidates_json(_request_id uuid, _round integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', c.id, 'rank', c.rank, 'expertId', c.expert_id, 'expertName', e.display_name,
    'expertSlug', e.slug, 'headline', e.headline, 'reason', c.reason, 'status', c.status,
    'availability', c.availability, 'proposedAt', c.proposed_at,
    'decidedAt', c.decided_at, 'decisionNote', c.decision_note
  ) ORDER BY c.rank), '[]'::jsonb)
  FROM public.expert_assignment_candidates c JOIN public.experts e ON e.id = c.expert_id
  WHERE c.request_id = _request_id AND c.round = _round
$$;
REVOKE ALL ON FUNCTION public._service_request_candidates_json(uuid, integer) FROM PUBLIC, anon, authenticated;

-- Live check of one candidate for a request (published, inbox, no conflict, free on the dates).
CREATE OR REPLACE FUNCTION public._assert_assignable_expert(_req public.expert_service_requests, _expert_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_check jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.experts e WHERE e.id = _expert_id
                  AND e.current_status = 'published' AND e.visibility = 'public') THEN
    RAISE EXCEPTION 'expert_not_available';
  END IF;
  IF EXISTS (SELECT 1 FROM public.experts e WHERE e.id = _expert_id
              AND (e.original_contributor_id = _req.requester_id OR e.created_by = _req.requester_id)) THEN
    RAISE EXCEPTION 'conflict_of_interest: expert adalah pemohon sendiri';
  END IF;
  IF NOT public._expert_has_active_portal(_expert_id) THEN
    RAISE EXCEPTION 'expert_has_no_active_portal: expert belum berstatus trainer aktif sehingga tidak dapat menerima permintaan';
  END IF;
  v_check := public._expert_availability_check(_expert_id, _req.activity_starts_on, _req.activity_ends_on, _req.id);
  IF (v_check->>'blocked')::boolean THEN
    RAISE EXCEPTION 'expert_unavailable_on_dates: expert mencatat tidak tersedia pada tanggal kegiatan';
  END IF;
  RETURN v_check;
END $$;
REVOKE ALL ON FUNCTION public._assert_assignable_expert(public.expert_service_requests, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- propose
CREATE OR REPLACE FUNCTION public.service_request_propose_candidates(
  _request_id uuid, _candidates jsonb, _starts_on date, _ends_on date,
  _expected_updated_at timestamptz DEFAULT NULL, _note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_before public.expert_service_requests%ROWTYPE;
  v_req public.expert_service_requests%ROWTYPE;
  v_ends date := COALESCE(_ends_on, _starts_on);
  v_ids uuid[];
  v_item jsonb;
  v_rank int := 0;
  v_round int;
  v_check jsonb;
  v_names text;
BEGIN
  IF NOT public._service_request_can_operate(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _candidates IS NULL OR jsonb_typeof(_candidates) <> 'array'
     OR jsonb_array_length(_candidates) NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'candidates_count_invalid';
  END IF;
  SELECT array_agg((x->>'expertId')::uuid) INTO v_ids FROM jsonb_array_elements(_candidates) x;
  IF array_position(v_ids, NULL) IS NOT NULL
     OR (SELECT count(DISTINCT u) FROM unnest(v_ids) u) <> array_length(v_ids, 1) THEN
    RAISE EXCEPTION 'candidates_duplicate';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_candidates) x
              WHERE char_length(btrim(COALESCE(x->>'reason', ''))) NOT BETWEEN 10 AND 1000) THEN
    RAISE EXCEPTION 'candidate_reason_required';
  END IF;
  IF char_length(COALESCE(_note, '')) > 2000 THEN RAISE EXCEPTION 'message_too_long'; END IF;
  IF _starts_on IS NULL OR v_ends < _starts_on THEN RAISE EXCEPTION 'activity_dates_required'; END IF;
  IF v_ends - _starts_on > 366 THEN RAISE EXCEPTION 'activity_dates_too_long'; END IF;
  IF _starts_on < current_date THEN RAISE EXCEPTION 'activity_dates_in_past'; END IF;

  SELECT * INTO v_before FROM public.expert_service_requests WHERE id = _request_id FOR UPDATE;
  IF v_before.id IS NULL OR v_before.status = 'draft' THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_before.requester_id = v_uid THEN RAISE EXCEPTION 'cannot_process_own_request'; END IF;

  -- Replay (double click, second device): the same proposal is already waiting.
  IF v_before.status = 'assignment_review' AND v_before.proposed_by = v_uid
     AND (SELECT array_agg(c.expert_id ORDER BY c.rank) FROM public.expert_assignment_candidates c
           WHERE c.request_id = _request_id AND c.round = v_before.assignment_round) = v_ids THEN
    RETURN jsonb_build_object('id', v_before.id, 'status', v_before.status, 'round', v_before.assignment_round);
  END IF;
  IF _expected_updated_at IS NOT NULL AND v_before.updated_at <> _expected_updated_at THEN
    RAISE EXCEPTION 'stale_request: data telah diubah oleh pengguna lain, muat ulang.';
  END IF;
  IF v_before.status NOT IN ('submitted','under_review','expert_matching') THEN
    RAISE EXCEPTION 'invalid_transition: usulan kandidat tidak dapat dibuat dari status %', v_before.status;
  END IF;

  v_round := v_before.assignment_round + 1;
  UPDATE public.expert_service_requests
     SET activity_starts_on = _starts_on, activity_ends_on = v_ends, status = 'assignment_review',
         assignment_round = v_round, proposed_by = v_uid, proposed_at = now()
   WHERE id = _request_id RETURNING * INTO v_req;

  FOR v_item IN SELECT * FROM jsonb_array_elements(_candidates) LOOP
    v_rank := v_rank + 1;
    v_check := public._assert_assignable_expert(v_req, (v_item->>'expertId')::uuid);
    INSERT INTO public.expert_assignment_candidates(request_id, round, rank, expert_id, reason, availability, proposed_by)
    VALUES (_request_id, v_round, v_rank, (v_item->>'expertId')::uuid, btrim(v_item->>'reason'), v_check, v_uid);
  END LOOP;

  SELECT string_agg(e.display_name, ', ' ORDER BY array_position(v_ids, e.id)) INTO v_names
    FROM public.experts e WHERE e.id = ANY (v_ids);
  PERFORM public._service_request_log(_request_id, v_uid, 'admin', 'propose', v_before.status, 'assignment_review',
    'Kandidat diusulkan: ' || v_names || CASE WHEN NULLIF(btrim(COALESCE(_note, '')), '') IS NOT NULL THEN '. ' || btrim(_note) ELSE '' END);
  INSERT INTO public.admin_audit_log(event_type, actor_id, target_user_id, entity_type, entity_id, before_data, after_data, metadata)
  VALUES ('expert_service_request.propose', v_uid, v_before.requester_id, 'expert_service_request', _request_id::text,
          to_jsonb(v_before), to_jsonb(v_req), jsonb_build_object('round', v_round, 'candidates', _candidates));
  RETURN jsonb_build_object('id', _request_id, 'status', 'assignment_review', 'round', v_round);
END $$;

-- ---------------------------------------------------------------- decide
CREATE OR REPLACE FUNCTION public.service_request_decide_assignment(
  _request_id uuid, _decision text, _candidate_id uuid DEFAULT NULL,
  _note text DEFAULT NULL, _expected_updated_at timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_before public.expert_service_requests%ROWTYPE;
  v_cand public.expert_assignment_candidates%ROWTYPE;
  v_name text;
BEGIN
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _decision IS NULL OR _decision NOT IN ('approve','return') THEN RAISE EXCEPTION 'invalid_action'; END IF;
  IF _decision = 'approve' AND _candidate_id IS NULL THEN RAISE EXCEPTION 'expert_required'; END IF;
  IF _decision = 'return' AND char_length(btrim(COALESCE(_note, ''))) < 5 THEN RAISE EXCEPTION 'message_required'; END IF;
  IF char_length(COALESCE(_note, '')) > 2000 THEN RAISE EXCEPTION 'message_too_long'; END IF;

  SELECT * INTO v_before FROM public.expert_service_requests WHERE id = _request_id FOR UPDATE;
  IF v_before.id IS NULL OR v_before.status = 'draft' THEN RAISE EXCEPTION 'request_not_found'; END IF;

  -- Replays: the same decision by the same person already went through.
  IF v_before.status <> 'assignment_review' THEN
    IF _decision = 'approve' AND EXISTS (SELECT 1 FROM public.expert_assignment_candidates c
         WHERE c.id = _candidate_id AND c.request_id = _request_id AND c.status = 'approved' AND c.decided_by = v_uid) THEN
      RETURN jsonb_build_object('id', _request_id, 'status', v_before.status);
    END IF;
    IF _decision = 'return' AND EXISTS (SELECT 1 FROM public.expert_assignment_candidates c
         WHERE c.request_id = _request_id AND c.round = v_before.assignment_round
           AND c.status = 'returned' AND c.decided_by = v_uid) AND v_before.status = 'expert_matching' THEN
      RETURN jsonb_build_object('id', _request_id, 'status', v_before.status);
    END IF;
    RAISE EXCEPTION 'invalid_transition: tidak ada usulan kandidat yang menunggu keputusan (status %)', v_before.status;
  END IF;
  IF _expected_updated_at IS NOT NULL AND v_before.updated_at <> _expected_updated_at THEN
    RAISE EXCEPTION 'stale_request: data telah diubah oleh pengguna lain, muat ulang.';
  END IF;
  IF v_before.proposed_by = v_uid THEN RAISE EXCEPTION 'self_approval_forbidden'; END IF;
  IF v_before.requester_id = v_uid THEN RAISE EXCEPTION 'cannot_process_own_request'; END IF;

  IF _decision = 'approve' THEN
    SELECT * INTO v_cand FROM public.expert_assignment_candidates
     WHERE id = _candidate_id AND request_id = _request_id AND round = v_before.assignment_round AND status = 'proposed';
    IF v_cand.id IS NULL THEN RAISE EXCEPTION 'candidate_not_found'; END IF;
    -- Re-checked now: the expert may have recorded leave since the proposal.
    PERFORM public._assert_assignable_expert(v_before, v_cand.expert_id);

    UPDATE public.expert_assignment_candidates
       SET status = CASE WHEN id = v_cand.id THEN 'approved' ELSE 'not_selected' END,
           decided_by = v_uid, decided_at = now(),
           decision_note = CASE WHEN id = v_cand.id THEN NULLIF(btrim(COALESCE(_note, '')), '') ELSE decision_note END
     WHERE request_id = _request_id AND round = v_before.assignment_round AND status = 'proposed';
    UPDATE public.expert_service_requests
       SET target_expert_id = v_cand.expert_id, status = 'expert_contacted', assigned_by = v_uid,
           assigned_at = now(), responded_at = NULL
     WHERE id = _request_id;
    SELECT display_name INTO v_name FROM public.experts WHERE id = v_cand.expert_id;
    -- 'assign' is the event the expert and the requester are notified about.
    PERFORM public._service_request_log(_request_id, v_uid, 'admin', 'assign', 'assignment_review', 'expert_contacted',
      'Penugasan disetujui: ' || v_name || CASE WHEN NULLIF(btrim(COALESCE(_note, '')), '') IS NOT NULL THEN '. ' || btrim(_note) ELSE '' END);
  ELSE
    UPDATE public.expert_assignment_candidates
       SET status = 'returned', decided_by = v_uid, decided_at = now(), decision_note = btrim(_note)
     WHERE request_id = _request_id AND round = v_before.assignment_round AND status = 'proposed';
    UPDATE public.expert_service_requests SET status = 'expert_matching' WHERE id = _request_id;
    PERFORM public._service_request_log(_request_id, v_uid, 'admin', 'return_proposal', 'assignment_review', 'expert_matching', _note);
  END IF;

  INSERT INTO public.admin_audit_log(event_type, actor_id, target_user_id, entity_type, entity_id, before_data, after_data, metadata)
  SELECT 'expert_service_request.assignment_' || _decision, v_uid, v_before.requester_id, 'expert_service_request',
         r.id::text, to_jsonb(v_before), to_jsonb(r), jsonb_build_object('candidate', _candidate_id, 'note', _note)
    FROM public.expert_service_requests r WHERE r.id = _request_id;
  RETURN jsonb_build_object('id', _request_id, 'status', CASE WHEN _decision = 'approve' THEN 'expert_contacted' ELSE 'expert_matching' END);
END $$;

-- ---------------------------------------------------------------- transition
-- Latest definition from 20261123030000; 'assign' closed, 'unassign' added,
-- role per action.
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
BEGIN
  IF NOT public._service_request_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _action = 'assign' THEN
    RAISE EXCEPTION 'direct_assign_disabled: usulkan kandidat lalu minta persetujuan Approver/Admin lain';
  END IF;
  IF _action IN ('decline','cancel') AND NOT public._can_decide_review(v_uid) THEN
    RAISE EXCEPTION 'forbidden: menutup permintaan adalah keputusan Approver/Admin' USING ERRCODE = '42501';
  END IF;
  IF _action IN ('review','matching','request_info','schedule','complete','unassign')
     AND NOT public._service_request_can_operate(v_uid) THEN
    RAISE EXCEPTION 'forbidden: langkah ini dijalankan Operator/Admin' USING ERRCODE = '42501';
  END IF;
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
    WHEN 'unassign' THEN v_to := 'expert_matching'; v_allowed := ARRAY['expert_contacted'];
    WHEN 'request_info' THEN v_to := 'information_requested';
      v_allowed := ARRAY['submitted','under_review','expert_matching'];
    WHEN 'schedule' THEN v_to := 'scheduled'; v_allowed := ARRAY['confirmed'];
    WHEN 'complete' THEN v_to := 'completed'; v_allowed := ARRAY['confirmed','scheduled'];
    WHEN 'decline' THEN v_to := 'declined';
      v_allowed := ARRAY['submitted','under_review','expert_matching','assignment_review','expert_contacted','information_requested'];
    WHEN 'cancel' THEN v_to := 'cancelled';
      v_allowed := ARRAY['submitted','under_review','expert_matching','assignment_review','expert_contacted','information_requested','confirmed','scheduled'];
    ELSE RAISE EXCEPTION 'invalid_action';
  END CASE;

  IF NOT (v_before.status = ANY (v_allowed)) THEN
    RAISE EXCEPTION 'invalid_transition: % tidak dapat dilakukan dari status %', _action, v_before.status;
  END IF;
  IF _action IN ('request_info','decline','cancel','unassign') AND char_length(btrim(COALESCE(_message, ''))) < 5 THEN
    RAISE EXCEPTION 'message_required';
  END IF;
  IF _action = 'schedule' AND v_before.activity_starts_on IS NULL THEN
    RAISE EXCEPTION 'activity_dates_required';
  END IF;

  IF _action = 'unassign' THEN
    UPDATE public.expert_service_requests
       SET status = v_to, target_expert_id = NULL, assigned_at = NULL, assigned_by = NULL, responded_at = NULL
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
    -- Closing during approval: the pending candidates are withdrawn.
    IF v_before.status = 'assignment_review' THEN
      UPDATE public.expert_assignment_candidates SET status = 'withdrawn', decided_by = v_uid, decided_at = now()
       WHERE request_id = _request_id AND round = v_before.assignment_round AND status = 'proposed';
    END IF;
  END IF;

  PERFORM public._service_request_log(_request_id, v_uid, 'admin', _action, v_before.status, v_to, _message);
  INSERT INTO public.admin_audit_log(event_type,actor_id,target_user_id,entity_type,entity_id,before_data,after_data,metadata)
  SELECT 'expert_service_request.admin_' || _action, v_uid, v_before.requester_id, 'expert_service_request',
         r.id::text, to_jsonb(v_before), to_jsonb(r), jsonb_build_object('message', _message)
    FROM public.expert_service_requests r WHERE r.id = _request_id;

  RETURN jsonb_build_object('id', _request_id, 'status', v_to);
END $$;

-- ---------------------------------------------------------------- console reads
-- Latest definition from 20261123030000; open to the whole lane, carries the
-- proposal and what the signed-in person may do.
CREATE OR REPLACE FUNCTION public.admin_service_requests_list(
  _status text DEFAULT NULL, _search text DEFAULT NULL, _limit int DEFAULT 50, _offset int DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_items jsonb; v_total int; v_counts jsonb; v_q text := lower(NULLIF(btrim(COALESCE(_search, '')), ''));
BEGIN
  IF NOT public._service_request_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  _limit := LEAST(GREATEST(COALESCE(_limit, 50), 1), 200);
  _offset := GREATEST(COALESCE(_offset, 0), 0);

  WITH base AS (
    SELECT r.*, p.display_name AS requester_name, u.email AS requester_email,
           e.display_name AS expert_name, e.slug AS expert_slug, pp.display_name AS proposer_name
    FROM public.expert_service_requests r
    LEFT JOIN public.profiles p ON p.id = r.requester_id
    LEFT JOIN auth.users u ON u.id = r.requester_id
    LEFT JOIN public.experts e ON e.id = r.target_expert_id
    LEFT JOIN public.profiles pp ON pp.id = r.proposed_by
    WHERE r.status <> 'draft'
      AND (_status IS NULL OR _status = 'all' OR r.status = _status
           OR (_status = 'open' AND r.status IN ('submitted','under_review','expert_matching','assignment_review','expert_contacted','information_requested'))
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
             'assignmentRound', b.assignment_round, 'proposedAt', b.proposed_at,
             'proposedByName', b.proposer_name, 'proposedByMe', b.proposed_by = v_uid,
             'candidates', CASE WHEN b.assignment_round > 0
                                THEN public._service_request_candidates_json(b.id, b.assignment_round) ELSE '[]'::jsonb END,
             'events', public._service_request_events_json(b.id)
           ) AS obj
           FROM base b ORDER BY b.updated_at DESC LIMIT _limit OFFSET _offset
         ) x), '[]'::jsonb)
    INTO v_total, v_items;

  SELECT jsonb_build_object(
    'open', count(*) FILTER (WHERE status IN ('submitted','under_review','expert_matching','assignment_review','expert_contacted','information_requested')),
    'unassigned', count(*) FILTER (WHERE assigned_at IS NULL AND status NOT IN ('completed','declined','cancelled')),
    'awaitingApproval', count(*) FILTER (WHERE status = 'assignment_review'),
    'confirmed', count(*) FILTER (WHERE status IN ('confirmed','scheduled')),
    'completed', count(*) FILTER (WHERE status = 'completed'),
    'closed', count(*) FILTER (WHERE status IN ('declined','cancelled'))
  ) INTO v_counts
  FROM public.expert_service_requests WHERE status <> 'draft';

  RETURN jsonb_build_object('items', v_items, 'total', v_total, 'counts', v_counts,
    'access', jsonb_build_object('canOperate', public._service_request_can_operate(v_uid),
                                 'canDecide', public._can_decide_review(v_uid)));
END $$;

-- Latest definition from 20261123030000; open to the lane.
CREATE OR REPLACE FUNCTION public.admin_service_request_assignable_experts(_search text DEFAULT NULL, _request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_q text := lower(NULLIF(btrim(COALESCE(_search, '')), '')); v_result jsonb; v_req public.expert_service_requests%ROWTYPE;
BEGIN
  IF NOT public._service_request_can_view(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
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

-- Availability of chosen experts for chosen dates (the proposal form checks
-- before the dates are saved on the request).
CREATE OR REPLACE FUNCTION public.service_request_check_availability(
  _request_id uuid, _expert_ids uuid[], _starts_on date, _ends_on date
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public._service_request_can_view(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF COALESCE(array_length(_expert_ids, 1), 0) > 10 THEN RAISE EXCEPTION 'too_many_experts'; END IF;
  RETURN COALESCE((SELECT jsonb_object_agg(x, public._expert_availability_check(x, _starts_on, _ends_on, _request_id))
                     FROM unnest(_expert_ids) x), '{}'::jsonb);
END $$;

-- Latest definition from 20261123030000; operators set dates too.
CREATE OR REPLACE FUNCTION public.admin_service_request_set_dates(
  _request_id uuid, _starts_on date, _ends_on date, _expected_updated_at timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_before public.expert_service_requests%ROWTYPE; v_row public.expert_service_requests%ROWTYPE;
        v_ends date := COALESCE(_ends_on, _starts_on);
BEGIN
  IF NOT public._service_request_can_operate(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _starts_on IS NULL OR v_ends < _starts_on THEN RAISE EXCEPTION 'activity_dates_invalid'; END IF;
  IF v_ends - _starts_on > 366 THEN RAISE EXCEPTION 'activity_dates_too_long'; END IF;

  SELECT * INTO v_before FROM public.expert_service_requests WHERE id = _request_id FOR UPDATE;
  IF v_before.id IS NULL OR v_before.status = 'draft' THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_before.requester_id = v_uid THEN RAISE EXCEPTION 'cannot_process_own_request'; END IF;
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
  -- The approver decides on the dates that were proposed; change them by returning the proposal.
  IF v_before.status = 'assignment_review' THEN
    RAISE EXCEPTION 'invalid_transition: tanggal tidak dapat diubah saat usulan menunggu persetujuan';
  END IF;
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

-- ---------------------------------------------------------------- internal steps stay internal
-- The proposal round (candidate names, reasons, the approver's return note) is
-- the team's deliberation: the requester and the expert see the status only.
-- The expert decline path (20261120010000) is unchanged: it returns the
-- request to expert_matching for a new proposal round.
CREATE OR REPLACE FUNCTION public._service_request_events_json(_request_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', ev.id, 'actorRole', ev.actor_role, 'action', ev.action,
    'fromStatus', ev.from_status, 'toStatus', ev.to_status,
    'message', ev.message, 'createdAt', ev.created_at
  ) ORDER BY ev.created_at), '[]'::jsonb)
  FROM public.expert_service_request_events ev
  WHERE ev.request_id = _request_id
    AND (ev.action NOT IN ('propose','return_proposal') OR public._service_request_can_view(auth.uid()))
$$;
REVOKE ALL ON FUNCTION public._service_request_events_json(uuid) FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS expert_service_request_events_read ON public.expert_service_request_events;
CREATE POLICY expert_service_request_events_read
  ON public.expert_service_request_events FOR SELECT TO authenticated
  USING (action NOT IN ('propose','return_proposal') AND EXISTS (
    SELECT 1 FROM public.expert_service_requests r
    WHERE r.id = request_id
      AND (r.requester_id = auth.uid()
           OR (r.target_expert_id IS NOT NULL AND r.assigned_at IS NOT NULL
               AND public._expert_is_owner(r.target_expert_id)))
  ));

-- ---------------------------------------------------------------- grants
REVOKE ALL ON FUNCTION public.service_request_propose_candidates(uuid, jsonb, date, date, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.service_request_decide_assignment(uuid, text, uuid, text, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.service_request_check_availability(uuid, uuid[], date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_request_transition(uuid, text, timestamptz, text, uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_requests_list(text, text, int, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_request_assignable_experts(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_service_request_set_dates(uuid, date, date, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_request_propose_candidates(uuid, jsonb, date, date, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.service_request_decide_assignment(uuid, text, uuid, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.service_request_check_availability(uuid, uuid[], date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_request_transition(uuid, text, timestamptz, text, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_requests_list(text, text, int, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_request_assignable_experts(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_service_request_set_dates(uuid, date, date, timestamptz) TO authenticated;

COMMIT;

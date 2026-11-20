-- FB-05 Duplicate Check (Slide 25 PB-ACA-06 and Slide 31 PB-KHU-02, Slide 14 BR-09;
-- ISS-16; CATATAN_PERBAIKAN 2cb).
--
-- Slide 25 and 31 put a "Duplicate Check -> Sudah ada program/resource serupa?" step right
-- after a request is stored, and both list "duplicate check dan audit trail wajib".
-- Before: Request a Training had no duplicate check at all (a double click or a second tab
-- produced two identical requests), and Knowledge Hub only refused a duplicate DOI, ISBN or
-- link, either when it was sent or when it was published, without warning the contributor
-- about a similar title.
-- Now:
--   * _dup_words / _dup_similarity: titles compared by their meaningful words (lower case,
--     words of 3+ letters, common Indonesian/English words and generic words such as
--     "pelatihan"/"training" ignored), similarity = shared words / all words (0..1);
--   * training_need_draft_submit refuses a NEW request whose words equal one of the
--     requester's own requests still in process (training_request_duplicate), under a
--     per-account lock, so a double click cannot slip through. Resubmissions after
--     "Minta Perbaikan" are not affected;
--   * every new request stores its duplicate check (similar own requests and similar
--     published course offerings) in review_subjects.metadata.duplicate_check, and the
--     submission event records the count (audit trail);
--   * training_request_similar(title): early warning for the requester while typing;
--   * training_request_duplicate_check(subject): the stored check plus a fresh one, for
--     the requester, an assigned reviewer, or an approver/admin (who also see similar
--     requests from other people, to group needs as Slide 25 asks);
--   * knowledge_resource_similar(title, url, exclude): published resources with a similar
--     title or the same link, for the contributor (warning before sending) and for
--     curators, who also see similar submissions still in the queue.
-- No table changes. Safe to run more than once.

-- ------------------------------------------------------------- similarity helpers
CREATE OR REPLACE FUNCTION public._dup_words(_t text)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT w ORDER BY w), '{}'::text[])
    FROM regexp_split_to_table(lower(COALESCE(_t, '')), '[^[:alnum:]]+') AS w
   WHERE char_length(w) >= 3
     AND w NOT IN ('dan', 'yang', 'untuk', 'dengan', 'dari', 'pada', 'dalam', 'bagi', 'atau', 'tentang', 'serta', 'oleh',
                   'the', 'and', 'for', 'with', 'from', 'into', 'about', 'its',
                   'pelatihan', 'training', 'kursus', 'course', 'program', 'programme')
$$;
REVOKE ALL ON FUNCTION public._dup_words(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._dup_similarity(_a text[], _b text[])
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN cardinality(_a) = 0 OR cardinality(_b) = 0 THEN 0::numeric
    ELSE round((SELECT count(*) FROM (SELECT unnest(_a) INTERSECT SELECT unnest(_b)) i)::numeric
               / (SELECT count(*) FROM (SELECT unnest(_a) UNION SELECT unnest(_b)) u), 2) END
$$;
REVOKE ALL ON FUNCTION public._dup_similarity(text[], text[]) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- Request a Training
-- Similar own requests in process, similar published course offerings, and (only when
-- asked, for curators) similar requests of other people in process.
CREATE OR REPLACE FUNCTION public._training_request_similar(_title text, _owner uuid, _exclude uuid, _with_others boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_w text[] := public._dup_words(_title);
BEGIN
  IF cardinality(v_w) = 0 THEN
    RETURN jsonb_build_object('mine', '[]'::jsonb, 'programs', '[]'::jsonb, 'others', '[]'::jsonb);
  END IF;
  RETURN jsonb_build_object(
    'mine', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', q.id, 'title', q.title, 'status', q.current_status,
                                          'createdAt', q.created_at, 'similarity', q.sim) ORDER BY q.sim DESC, q.created_at DESC)
        FROM (SELECT s.id, s.title, s.current_status, s.created_at, public._dup_similarity(v_w, public._dup_words(s.title)) AS sim
                FROM public.review_subjects s
               WHERE s.kind = 'training_need' AND s.submitted_by = _owner AND s.id IS DISTINCT FROM _exclude
                 AND s.current_status IN ('pending', 'under_review', 'decision_pending')) q
       WHERE q.sim >= 0.5), '[]'::jsonb),
    'programs', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('code', q.offering_code, 'title', q.offering_title, 'learningModel', q.learning_model,
                                          'similarity', q.sim) ORDER BY q.sim DESC)
        FROM (SELECT o.offering_code, o.offering_title, o.learning_model, public._dup_similarity(v_w, public._dup_words(o.offering_title)) AS sim
                FROM public.course_offerings o
               WHERE o.status = 'published' AND o.publication_held_at IS NULL
               ORDER BY 4 DESC LIMIT 5) q
       WHERE q.sim >= 0.4), '[]'::jsonb),
    'others', CASE WHEN NOT _with_others THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', q.id, 'title', q.title, 'status', q.current_status,
                                          'createdAt', q.created_at, 'similarity', q.sim) ORDER BY q.sim DESC)
        FROM (SELECT s.id, s.title, s.current_status, s.created_at, public._dup_similarity(v_w, public._dup_words(s.title)) AS sim
                FROM public.review_subjects s
               WHERE s.kind = 'training_need' AND s.submitted_by IS DISTINCT FROM _owner AND s.id IS DISTINCT FROM _exclude
                 AND s.current_status IN ('pending', 'under_review', 'decision_pending')
               ORDER BY 5 DESC LIMIT 10) q
       WHERE q.sim >= 0.5), '[]'::jsonb) END);
END $$;
REVOKE ALL ON FUNCTION public._training_request_similar(text, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Early warning while the requester types the topic.
CREATE OR REPLACE FUNCTION public.training_request_similar(_title text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  RETURN public._training_request_similar(left(COALESCE(_title, ''), 300), v_uid, NULL, false);
END $$;
REVOKE ALL ON FUNCTION public.training_request_similar(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.training_request_similar(text) TO authenticated;

-- The check stored at submission plus a fresh one, for the requester, an assigned
-- reviewer, or a decider. Requests of other people are shown to curators only.
CREATE OR REPLACE FUNCTION public.training_request_duplicate_check(_subject_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_s public.review_subjects%ROWTYPE; v_curator boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_s FROM public.review_subjects WHERE id = _subject_id AND kind = 'training_need';
  IF v_s.id IS NULL THEN RAISE EXCEPTION 'subject_not_found'; END IF;
  v_curator := public._can_decide_review(v_uid)
    OR EXISTS (SELECT 1 FROM public.review_assignments a
                WHERE a.subject_id = _subject_id AND a.reviewer_id = v_uid AND a.status IN ('active', 'completed'));
  IF NOT v_curator AND v_s.submitted_by IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'atSubmission', v_s.metadata->'duplicate_check',
    'current', public._training_request_similar(v_s.title, v_s.submitted_by, v_s.id, v_curator));
END $$;
REVOKE ALL ON FUNCTION public.training_request_duplicate_check(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.training_request_duplicate_check(uuid) TO authenticated;

-- Latest definition (20260729001659) plus the duplicate check.
CREATE OR REPLACE FUNCTION public.training_need_draft_submit(_draft_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.review_drafts%ROWTYPE;
  v_subject_id uuid;
  v_approach text;
  v_funding text;
  v_src public.source_type_v1;
  v_words text[];
  v_dup jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO v_row FROM public.review_drafts WHERE id = _draft_id;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'draft_not_found'; END IF;
  IF v_row.submitter_id <> v_uid THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF v_row.subject_kind <> 'training_need' THEN RAISE EXCEPTION 'wrong_subject_kind'; END IF;

  -- Duplicate Check (Slide 25): a new request with the same topic as one of the
  -- requester's own requests still in process is refused. One lock per account, so two
  -- clicks or two tabs are checked one after the other.
  IF v_row.linked_subject_id IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('training_need_submit:' || v_uid::text, 0));
    v_words := public._dup_words(v_row.title);
    IF cardinality(v_words) > 0 AND EXISTS (
         SELECT 1 FROM public.review_subjects s
          WHERE s.kind = 'training_need' AND s.submitted_by = v_uid
            AND s.current_status IN ('pending', 'under_review', 'decision_pending')
            AND public._dup_words(s.title) = v_words) THEN
      RAISE EXCEPTION 'training_request_duplicate';
    END IF;
  END IF;

  v_subject_id := public.submit_draft_for_review(_draft_id);

  -- The check is kept with the request for the reviewers (audit trail).
  IF v_row.linked_subject_id IS NULL THEN
    v_dup := public._training_request_similar(v_row.title, v_uid, v_subject_id, false) || jsonb_build_object('checkedAt', now());
    UPDATE public.review_subjects
       SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('duplicate_check', v_dup)
     WHERE id = v_subject_id;
  END IF;

  v_approach := NULLIF(v_row.payload->>'requester_selected_learning_path', '');
  v_funding  := NULLIF(v_row.payload->>'funding_preference', '');
  v_src      := NULLIF(v_row.payload->>'source_type','')::public.source_type_v1;

  PERFORM public.emit_platform_event(
    'submission_submitted'::public.platform_event_type_v1,
    v_uid, v_subject_id, 'training_need', v_subject_id::text, 'training_needs',
    v_src, v_subject_id, NULL, NULL,
    jsonb_build_object('draft_id', _draft_id, 'learning_approach', v_approach,
      'duplicate_check', CASE WHEN v_dup IS NULL THEN NULL ELSE jsonb_build_object(
        'similar_own_requests', jsonb_array_length(v_dup->'mine'),
        'similar_programs', jsonb_array_length(v_dup->'programs')) END));

  IF v_approach = 'facilitated' THEN
    PERFORM public.emit_platform_event(
      'facilitated_training_requested'::public.platform_event_type_v1,
      v_uid, v_subject_id, 'training_need', v_subject_id::text, 'training_needs',
      v_src, v_subject_id, NULL, NULL,
      jsonb_build_object('draft_id', _draft_id));
  END IF;

  IF v_funding IS NOT NULL THEN
    PERFORM public.emit_platform_event(
      'funding_preference_selected'::public.platform_event_type_v1,
      v_uid, v_subject_id, 'training_need', v_subject_id::text, 'training_needs',
      v_src, v_subject_id, NULL, NULL,
      jsonb_build_object('draft_id', _draft_id, 'funding_preference', v_funding));
  END IF;

  RETURN v_subject_id;
END $function$;

-- ------------------------------------------------------------- Knowledge Hub
-- Published resources with a similar title or the same link. Curators also get
-- similar submissions still in the queue; contributors only their number.
CREATE OR REPLACE FUNCTION public.knowledge_resource_similar(_title text, _external_url text, _exclude_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_w text[] := public._dup_words(left(COALESCE(_title, ''), 300));
  v_url text := NULLIF(public._normalize_url(NULLIF(btrim(COALESCE(_external_url, '')), '')), '');
  v_curator boolean; v_queue jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  v_curator := public._can_decide_review(v_uid) OR public.has_rbac_role(v_uid, 'reviewer') OR public.has_rbac_role(v_uid, 'verifier');
  v_queue := COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', q.id, 'title', q.title, 'similarity', q.sim) ORDER BY q.sim DESC)
      FROM (SELECT s.id, s.title, public._dup_similarity(v_w, public._dup_words(s.title)) AS sim
              FROM public.review_subjects s
             WHERE s.kind = 'knowledge_resource' AND s.id IS DISTINCT FROM _exclude_subject
               AND s.current_status IN ('pending', 'under_review', 'decision_pending')
               AND cardinality(v_w) > 0
             ORDER BY 3 DESC LIMIT 10) q
     WHERE q.sim >= 0.5), '[]'::jsonb);
  RETURN jsonb_build_object(
    'published', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', q.id, 'title', q.title, 'resourceType', q.resource_type,
                                          'match', q.match, 'similarity', q.sim) ORDER BY q.match = 'url' DESC, q.sim DESC)
        FROM (SELECT * FROM (
                SELECT r.id, r.title, r.resource_type,
                       CASE WHEN v_url IS NOT NULL AND public._normalize_url(r.external_url) = v_url THEN 'url' ELSE 'title' END AS match,
                       public._dup_similarity(v_w, public._dup_words(r.title)) AS sim
                  FROM public.knowledge_resources r
                 WHERE r.current_status = 'published' AND r.visibility = 'public' AND r.publication_held_at IS NULL
                   AND (_exclude_subject IS NULL OR r.source_submission_id IS DISTINCT FROM _exclude_subject)) c
               WHERE c.match = 'url' OR c.sim >= 0.5
               ORDER BY c.match = 'url' DESC, c.sim DESC LIMIT 5) q), '[]'::jsonb),
    'inQueue', CASE WHEN v_curator THEN v_queue ELSE '[]'::jsonb END,
    'inQueueCount', jsonb_array_length(v_queue));
END $$;
REVOKE ALL ON FUNCTION public.knowledge_resource_similar(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.knowledge_resource_similar(text, text, uuid) TO authenticated;

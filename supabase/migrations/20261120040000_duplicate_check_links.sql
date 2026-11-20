-- FB-05 follow-up (CATATAN_PERBAIKAN 2cb): the same link must be recognised however it is
-- written. Found by test:duplicate-check on the real data: the only published link is a
-- YouTube share link (https://youtu.be/<id>?si=<token>); the token changes on every share,
-- and _normalize_url (20260728130734) only strips a lower-case "https://".
-- _dup_url (used only by the duplicate warning; _normalize_url stays as it is because the
-- unique index ux_kr_extern_url_active is built on it):
--   * lower case, scheme of any case and "www." removed, "#fragment" and trailing "/" removed;
--   * YouTube (youtu.be/<id>, youtube.com/watch?v=<id>, /shorts/, /embed/, /live/) -> youtube:<id>;
--   * Vimeo (vimeo.com/<n>, vimeo.com/video/<n>, player.vimeo.com/video/<n>) -> vimeo:<n>;
--     the same rule the server applies when a contribution is sent.
-- knowledge_resource_similar is replaced whole (same signature) to use it.
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public._dup_url(_u text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE s text; id text;
BEGIN
  IF _u IS NULL OR btrim(_u) = '' THEN RETURN NULL; END IF;
  s := lower(btrim(_u));
  s := regexp_replace(s, '^[a-z][a-z0-9+.-]*://', '');
  s := regexp_replace(s, '^www\.', '');
  s := regexp_replace(s, '#.*$', '');
  id := substring(s from '^(?:m\.)?youtu\.be/([a-z0-9_-]{6,})');
  IF id IS NULL THEN id := substring(s from '^(?:m\.|music\.)?youtube(?:-nocookie)?\.com/watch\?(?:.*&)?v=([a-z0-9_-]{6,})'); END IF;
  IF id IS NULL THEN id := substring(s from '^(?:m\.)?youtube(?:-nocookie)?\.com/(?:shorts|embed|live)/([a-z0-9_-]{6,})'); END IF;
  IF id IS NOT NULL THEN RETURN 'youtube:' || id; END IF;
  id := substring(s from '^(?:player\.)?vimeo\.com/(?:video/)?([0-9]{5,})');
  IF id IS NOT NULL THEN RETURN 'vimeo:' || id; END IF;
  RETURN NULLIF(regexp_replace(s, '/+$', ''), '');
END $$;
REVOKE ALL ON FUNCTION public._dup_url(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.knowledge_resource_similar(_title text, _external_url text, _exclude_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_w text[] := public._dup_words(left(COALESCE(_title, ''), 300));
  v_url text := public._dup_url(left(COALESCE(_external_url, ''), 2000));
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
                       CASE WHEN v_url IS NOT NULL AND public._dup_url(r.external_url) = v_url THEN 'url' ELSE 'title' END AS match,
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

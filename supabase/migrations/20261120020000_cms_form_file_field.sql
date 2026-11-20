-- Dynamic CMS: "Unggah PDF" field for CMS forms (kurikulum 3.1, Form Builder; rancangan
-- RANCANGAN_DYNAMIC_CMS bagian 7: "unggah PDF <= 10 MB"; CATATAN_PERBAIKAN 2ca).
--
-- Before: a form could only ask for typed values (7 field types). A Fellowship or
-- Partnership form that needs a CV or proposal could not receive it.
-- Now:
--   * field type 'file' in a form definition (no choice list, no length limit);
--   * private bucket cms-form-files: PDF only, 10 MB (AGENTS.md rule 6);
--   * the visitor uploads to cms-forms/<own user id>/<random>.pdf through a signed upload
--     URL made by the server; the submitted value is {"path": ..., "name": ...};
--   * cms_form_submit checks every file again: the visitor's own folder, really in the
--     bucket, PDF, 1 byte to 10 MB, and not already sent in another submission;
--   * cms_form_submission_file gives the stored path only to the sender or to whoever may
--     review that menu's submissions; the server turns it into a 10-minute link.
-- _cms_form_problem, _cms_submission_problem and cms_form_submit are replaced whole with
-- the same signatures, so the seven existing field types keep exactly the same rules.
-- No table changes. Safe to run more than once.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('cms-form-files', 'cms-form-files', false, 10485760, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760, allowed_mime_types = ARRAY['application/pdf'];

-- ------------------------------------------------------------- form definition
CREATE OR REPLACE FUNCTION public._cms_form_problem(_p jsonb, _target uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_domain text := _p->>'domain'; v_slug text := btrim(COALESCE(_p->>'slug', '')); v_f jsonb; v_i integer := 0;
  v_keys text[] := '{}'; v_key text; v_type text; v_opt jsonb; v_opts text[]; v_live public.cms_forms%ROWTYPE;
BEGIN
  IF jsonb_typeof(_p) IS DISTINCT FROM 'object' THEN RETURN 'cms_payload_invalid'; END IF;
  IF v_domain IS NULL OR v_domain NOT IN ('about', 'community', 'fellowship', 'partnership', 'events') THEN RETURN 'cms_domain_invalid'; END IF;
  IF _target IS NOT NULL THEN
    SELECT * INTO v_live FROM public.cms_forms WHERE id = _target;
    IF v_live.id IS NULL THEN RETURN 'cms_target_not_found'; END IF;
    IF v_slug <> v_live.slug OR v_domain <> v_live.domain THEN RETURN 'cms_slug_immutable'; END IF;
  ELSE
    IF NOT public._cms_slug_ok(v_slug) THEN RETURN 'cms_slug_invalid'; END IF;
    IF EXISTS (SELECT 1 FROM public.cms_forms WHERE slug = v_slug) THEN RETURN 'cms_slug_exists'; END IF;
  END IF;
  IF NOT public._cms_s(_p, 'title_id', 3, 160) THEN RETURN 'cms_title_invalid'; END IF;
  IF NOT public._cms_s(_p, 'title_en', 0, 160) THEN RETURN 'cms_title_en_invalid'; END IF;
  IF NOT public._cms_s(_p, 'description_id', 0, 2000) OR NOT public._cms_s(_p, 'description_en', 0, 2000) THEN RETURN 'cms_description_invalid'; END IF;
  IF jsonb_typeof(_p->'notify_on_submit') IS DISTINCT FROM 'boolean' THEN RETURN 'cms_payload_invalid'; END IF;
  IF jsonb_typeof(_p->'max_per_user_per_day') IS DISTINCT FROM 'number'
     OR (_p->>'max_per_user_per_day')::numeric NOT BETWEEN 1 AND 20
     OR (_p->>'max_per_user_per_day')::numeric <> trunc((_p->>'max_per_user_per_day')::numeric) THEN RETURN 'cms_form_limit_invalid'; END IF;
  IF jsonb_typeof(_p->'fields') IS DISTINCT FROM 'array' OR jsonb_array_length(_p->'fields') < 1 THEN RETURN 'cms_form_fields_required'; END IF;
  IF jsonb_array_length(_p->'fields') > 30 THEN RETURN 'cms_form_fields_too_many'; END IF;
  FOR v_f IN SELECT * FROM jsonb_array_elements(_p->'fields') LOOP
    v_i := v_i + 1;
    IF jsonb_typeof(v_f) IS DISTINCT FROM 'object' THEN RETURN 'cms_field_invalid:' || v_i; END IF;
    v_key := v_f->>'key';
    IF v_key IS NULL OR v_key !~ '^[a-z][a-z0-9_]{1,39}$' THEN RETURN 'cms_field_key_invalid:' || v_i; END IF;
    IF v_key = ANY (v_keys) THEN RETURN 'cms_field_key_duplicate:' || v_i; END IF;
    v_keys := array_append(v_keys, v_key);
    IF NOT public._cms_s(v_f, 'label_id', 2, 160) OR NOT public._cms_s(v_f, 'label_en', 0, 160) THEN RETURN 'cms_field_label_invalid:' || v_i; END IF;
    IF NOT public._cms_s(v_f, 'help_id', 0, 300) OR NOT public._cms_s(v_f, 'help_en', 0, 300) THEN RETURN 'cms_field_help_invalid:' || v_i; END IF;
    IF jsonb_typeof(v_f->'required') IS DISTINCT FROM 'boolean' THEN RETURN 'cms_field_invalid:' || v_i; END IF;
    v_type := v_f->>'type';
    IF v_type IS NULL OR v_type NOT IN ('text', 'textarea', 'email', 'number', 'date', 'select', 'checkbox', 'file') THEN RETURN 'cms_field_type_invalid:' || v_i; END IF;
    IF v_type = 'select' THEN
      IF jsonb_typeof(v_f->'options') IS DISTINCT FROM 'array' OR jsonb_array_length(v_f->'options') NOT BETWEEN 2 AND 30 THEN
        RETURN 'cms_field_options_invalid:' || v_i;
      END IF;
      v_opts := '{}';
      FOR v_opt IN SELECT * FROM jsonb_array_elements(v_f->'options') LOOP
        IF jsonb_typeof(v_opt) <> 'string' OR char_length(btrim(v_opt #>> '{}')) NOT BETWEEN 1 AND 100
           OR btrim(v_opt #>> '{}') = ANY (v_opts) THEN RETURN 'cms_field_options_invalid:' || v_i; END IF;
        v_opts := array_append(v_opts, btrim(v_opt #>> '{}'));
      END LOOP;
    END IF;
    IF v_f ? 'max_length' AND jsonb_typeof(v_f->'max_length') <> 'null' THEN
      IF v_type NOT IN ('text', 'textarea') OR jsonb_typeof(v_f->'max_length') <> 'number'
         OR (v_f->>'max_length')::numeric NOT BETWEEN 1 AND 5000 THEN RETURN 'cms_field_max_invalid:' || v_i; END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._cms_form_problem(jsonb, uuid) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- submitted values
-- Shape only (it cannot see who is sending); cms_form_submit checks owner and storage.
CREATE OR REPLACE FUNCTION public._cms_submission_problem(_fields jsonb, _data jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v_f jsonb; v_key text; v_type text; v_v jsonb; v_t text; v_max integer; v_req boolean; v_keys text[] := '{}'; k text;
BEGIN
  IF jsonb_typeof(_data) IS DISTINCT FROM 'object' OR octet_length(_data::text) > 60000 THEN RETURN 'cms_submission_invalid'; END IF;
  FOR v_f IN SELECT * FROM jsonb_array_elements(_fields) LOOP
    v_key := v_f->>'key'; v_type := v_f->>'type'; v_req := COALESCE((v_f->>'required')::boolean, false);
    v_keys := array_append(v_keys, v_key);
    v_v := _data -> v_key;
    IF v_type = 'checkbox' THEN
      IF v_v IS NOT NULL AND jsonb_typeof(v_v) NOT IN ('boolean', 'null') THEN RETURN 'cms_submission_invalid:' || v_key; END IF;
      IF v_req AND (v_v IS NULL OR jsonb_typeof(v_v) <> 'boolean' OR NOT (v_v::text)::boolean) THEN RETURN 'cms_submission_required:' || v_key; END IF;
      CONTINUE;
    END IF;
    IF v_v IS NULL OR jsonb_typeof(v_v) = 'null' OR (jsonb_typeof(v_v) = 'string' AND btrim(v_v #>> '{}') = '') THEN
      IF v_req THEN RETURN 'cms_submission_required:' || v_key; END IF;
      CONTINUE;
    END IF;
    IF v_type = 'file' THEN
      IF jsonb_typeof(v_v) <> 'object'
         OR (SELECT count(*) FROM jsonb_object_keys(v_v)) <> 2
         OR jsonb_typeof(v_v->'path') IS DISTINCT FROM 'string'
         OR (v_v->>'path') !~ '^cms-forms/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}\.pdf$'
         OR jsonb_typeof(v_v->'name') IS DISTINCT FROM 'string'
         OR char_length(btrim(v_v->>'name')) NOT BETWEEN 1 AND 200 THEN
        RETURN 'cms_submission_file_invalid:' || v_key;
      END IF;
      CONTINUE;
    END IF;
    IF v_type = 'number' THEN
      IF jsonb_typeof(v_v) <> 'number' THEN RETURN 'cms_submission_invalid:' || v_key; END IF;
      CONTINUE;
    END IF;
    IF jsonb_typeof(v_v) <> 'string' THEN RETURN 'cms_submission_invalid:' || v_key; END IF;
    v_t := btrim(v_v #>> '{}');
    IF v_type IN ('text', 'textarea') THEN
      v_max := COALESCE((v_f->>'max_length')::integer, CASE v_type WHEN 'text' THEN 500 ELSE 5000 END);
      IF char_length(v_t) > v_max THEN RETURN 'cms_submission_too_long:' || v_key; END IF;
    ELSIF v_type = 'email' THEN
      IF char_length(v_t) > 254 OR v_t !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RETURN 'cms_submission_invalid:' || v_key; END IF;
    ELSIF v_type = 'date' THEN
      IF v_t !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN 'cms_submission_invalid:' || v_key; END IF;
      BEGIN PERFORM v_t::date; EXCEPTION WHEN others THEN RETURN 'cms_submission_invalid:' || v_key; END;
    ELSIF v_type = 'select' THEN
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_f->'options') o WHERE btrim(o) = v_t) THEN
        RETURN 'cms_submission_invalid:' || v_key;
      END IF;
    END IF;
  END LOOP;
  FOR k IN SELECT jsonb_object_keys(_data) LOOP
    IF NOT (k = ANY (v_keys)) THEN RETURN 'cms_submission_unknown_field'; END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._cms_submission_problem(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cms_form_submit(_slug text, _data jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_f public.cms_forms%ROWTYPE; v_problem text; v_id uuid; v_count integer;
  v_field jsonb; v_key text; v_path text; v_clean jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_f FROM public.cms_forms WHERE slug = btrim(COALESCE(_slug, ''));
  IF v_f.id IS NULL OR v_f.status <> 'published' THEN RAISE EXCEPTION 'cms_form_not_open'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('cms_submit:' || v_f.id::text || ':' || v_uid::text, 0));
  SELECT count(*) INTO v_count FROM public.cms_form_submissions
   WHERE form_id = v_f.id AND submitter_id = v_uid AND created_at > now() - interval '1 day';
  IF v_count >= v_f.max_per_user_per_day THEN RAISE EXCEPTION 'cms_submission_limit'; END IF;
  v_problem := public._cms_submission_problem(v_f.fields, _data);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem; END IF;
  v_clean := _data;
  -- Every file: the sender's own folder, really uploaded, PDF of 1 byte to 10 MB, and not
  -- already part of an earlier submission (one upload = one submission).
  FOR v_field IN SELECT * FROM jsonb_array_elements(v_f.fields) WHERE value->>'type' = 'file' LOOP
    v_key := v_field->>'key';
    IF jsonb_typeof(_data->v_key) IS DISTINCT FROM 'object' THEN CONTINUE; END IF;
    v_path := _data->v_key->>'path';
    IF v_path NOT LIKE 'cms-forms/' || v_uid::text || '/%'
       OR NOT EXISTS (SELECT 1 FROM storage.objects so
                       WHERE so.bucket_id = 'cms-form-files' AND so.name = v_path
                         AND COALESCE(so.metadata->>'mimetype', '') = 'application/pdf'
                         AND COALESCE((so.metadata->>'size')::bigint, 0) BETWEEN 1 AND 10485760)
       OR EXISTS (SELECT 1 FROM public.cms_form_submissions s, jsonb_each(s.data) e
                   WHERE s.submitter_id = v_uid AND jsonb_typeof(e.value) = 'object' AND e.value->>'path' = v_path) THEN
      RAISE EXCEPTION 'cms_submission_file_invalid:%', v_key;
    END IF;
    v_clean := jsonb_set(v_clean, ARRAY[v_key], jsonb_build_object('path', v_path, 'name', btrim(_data->v_key->>'name')));
  END LOOP;
  INSERT INTO public.cms_form_submissions (form_id, form_version, submitter_id, data)
  VALUES (v_f.id, v_f.version, v_uid, v_clean) RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.cms_form_submit(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cms_form_submit(text, jsonb) TO authenticated;

-- ------------------------------------------------------------- opening a file
-- Stored path of one submitted file, for the sender or a reviewer of that menu's
-- submissions. The server signs it for 10 minutes; the bucket itself stays private.
CREATE OR REPLACE FUNCTION public.cms_form_submission_file(_submission_id uuid, _key text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_domain text; v_owner uuid; v_data jsonb; v_path text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT f.domain, s.submitter_id, s.data INTO v_domain, v_owner, v_data
    FROM public.cms_form_submissions s JOIN public.cms_forms f ON f.id = s.form_id
   WHERE s.id = _submission_id;
  IF v_domain IS NULL THEN RAISE EXCEPTION 'cms_target_not_found'; END IF;
  IF v_owner IS DISTINCT FROM v_uid AND NOT public._cms_can_review_submissions(v_uid, v_domain) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  v_path := CASE WHEN jsonb_typeof(v_data->_key) = 'object' THEN v_data->_key->>'path' END;
  IF v_path IS NULL OR v_path !~ '^cms-forms/[0-9a-f-]{36}/[0-9a-f]{32}\.pdf$' THEN RAISE EXCEPTION 'cms_file_not_found'; END IF;
  RETURN v_path;
END $$;
REVOKE ALL ON FUNCTION public.cms_form_submission_file(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cms_form_submission_file(uuid, text) TO authenticated;

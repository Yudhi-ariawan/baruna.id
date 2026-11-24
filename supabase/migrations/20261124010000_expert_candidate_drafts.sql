-- ============================================================================
-- Profile Claim #3a: profil expert tanpa akun ("Candidate Expert Draft")
-- Slide 37 (PB-EXP-02) dan Slide 38 (PB-EXP-03 "Perlu expert baru? -> Konversi ke
-- Expert Draft"); Gap Matrix D5; keputusan pemilik proyek 24 Nov 2026.
-- ============================================================================
-- Dicek 24 Nov 2026 (database intern-update): 4 profil expert, semuanya tertaut ke
-- akun. Profil tanpa akun hanya bisa dibuat lewat skrip (main: 11 expert KKP).
--
-- Perubahan:
-- * experts: kolom claim_code (kode tautan klaim, 24 heksa, unik), waktu terbitnya,
--   candidate_note (alasan dibuat) dan candidate_request_id (permintaan Penugasan
--   Expert asalnya). Tidak ada perubahan status: draf kandidat memakai nilai yang
--   sudah diizinkan experts_status_canonical_ck, yaitu current_status 'approved' +
--   visibility 'private' + source_type 'admin_direct' + original_contributor_id NULL.
--   Draf ini tidak tampil di direktori (view hanya published+public) dan tidak bisa
--   diusulkan untuk penugasan (tidak punya status trainer dan tidak punya akun).
-- * Pengelola: Operator dan Admin (_expert_profile_can_manage); yang melihat daftar:
--   Operator, Admin, Approver (_expert_profile_can_view). Keduanya sama dengan jalur
--   Penugasan Expert (20261123040000).
-- * RPC: admin_expert_profile_similar (peringatan duplikat saat mengetik),
--   admin_expert_candidate_create (cek duplikat wajib, klik ganda tidak membuat dua),
--   admin_expert_candidate_reissue_code, admin_expert_candidate_archive,
--   admin_expert_unlinked_list (draf kandidat + profil tayang tanpa akun + arsip).
-- * Jejak audit di admin_audit_log (expert.candidate_*).
-- Klaim oleh orangnya (formulir Join, verifikasi, penautan) ada di #3b
-- (20261124020000). Aman dijalankan lebih dari sekali.

BEGIN;

-- ------------------------------------------------------------- kolom
ALTER TABLE public.experts ADD COLUMN IF NOT EXISTS claim_code text;
ALTER TABLE public.experts ADD COLUMN IF NOT EXISTS claim_code_issued_at timestamptz;
ALTER TABLE public.experts ADD COLUMN IF NOT EXISTS candidate_note text;
ALTER TABLE public.experts ADD COLUMN IF NOT EXISTS candidate_request_id uuid
  REFERENCES public.expert_service_requests(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE public.experts ADD CONSTRAINT experts_claim_code_format
    CHECK (claim_code IS NULL OR claim_code ~ '^[0-9a-f]{24}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.experts ADD CONSTRAINT experts_candidate_note_len
    CHECK (candidate_note IS NULL OR char_length(candidate_note) <= 1000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS experts_claim_code_key ON public.experts (claim_code) WHERE claim_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS experts_unlinked_idx ON public.experts (created_at DESC) WHERE original_contributor_id IS NULL;
CREATE INDEX IF NOT EXISTS experts_candidate_request_idx ON public.experts (candidate_request_id) WHERE candidate_request_id IS NOT NULL;

-- ------------------------------------------------------------- pembantu
CREATE OR REPLACE FUNCTION public._expert_norm_name(_t text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(lower(regexp_replace(btrim(COALESCE(_t, '')), '\s+', ' ', 'g')), '')
$$;
REVOKE ALL ON FUNCTION public._expert_norm_name(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._expert_profile_can_manage(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public._service_request_can_operate(_user_id)
$$;
CREATE OR REPLACE FUNCTION public._expert_profile_can_view(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public._service_request_can_view(_user_id)
$$;
REVOKE ALL ON FUNCTION public._expert_profile_can_manage(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._expert_profile_can_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._expert_profile_can_manage(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._expert_profile_can_view(uuid) TO authenticated, service_role;

-- 'draft' (kandidat tanpa akun, belum tayang), 'published', 'archived', atau 'linked'.
CREATE OR REPLACE FUNCTION public._expert_profile_state(_e public.experts)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN _e.current_status = 'archived' THEN 'archived'
    WHEN _e.original_contributor_id IS NOT NULL THEN 'linked'
    WHEN _e.current_status = 'published' AND _e.visibility = 'public' THEN 'published'
    ELSE 'draft' END
$$;
REVOKE ALL ON FUNCTION public._expert_profile_state(public.experts) FROM PUBLIC, anon, authenticated;

-- Profil lain (tidak diarsipkan) yang mungkin orang yang sama: email kontak sama,
-- nama sama, atau nama mirip (kata bermakna, lihat _dup_words 20261120030000).
CREATE OR REPLACE FUNCTION public._expert_similar_profiles(_name text, _email text, _exclude uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_n text := public._expert_norm_name(left(COALESCE(_name, ''), 200));
  v_e text := NULLIF(lower(btrim(left(COALESCE(_email, ''), 254))), '');
  v_w text[] := public._dup_words(left(COALESCE(_name, ''), 200));
BEGIN
  IF v_n IS NULL AND v_e IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'id', q.id, 'displayName', q.display_name, 'slug', q.slug, 'state', q.state,
             'linked', q.linked, 'matchReason', q.reason, 'similarity', q.sim)
           ORDER BY q.rank, q.sim DESC, q.display_name)
      FROM (
        SELECT e.id, e.display_name, e.slug, public._expert_profile_state(e) AS state,
               e.original_contributor_id IS NOT NULL AS linked,
               CASE WHEN v_e IS NOT NULL AND lower(btrim(c.email)) = v_e THEN 'email'
                    WHEN public._expert_norm_name(e.display_name) = v_n THEN 'name'
                    ELSE 'similar_name' END AS reason,
               CASE WHEN v_e IS NOT NULL AND lower(btrim(c.email)) = v_e THEN 1
                    WHEN public._expert_norm_name(e.display_name) = v_n THEN 2 ELSE 3 END AS rank,
               public._dup_similarity(v_w, public._dup_words(e.display_name)) AS sim
          FROM public.experts e
          LEFT JOIN public.expert_contact_private c ON c.expert_id = e.id
         WHERE e.current_status <> 'archived'
           AND e.id IS DISTINCT FROM _exclude
           AND ((v_e IS NOT NULL AND lower(btrim(c.email)) = v_e)
                OR (v_n IS NOT NULL AND public._expert_norm_name(e.display_name) = v_n)
                OR (cardinality(v_w) > 0 AND public._dup_similarity(v_w, public._dup_words(e.display_name)) >= 0.6))
         ORDER BY 7, 8 DESC
         LIMIT 10
      ) q), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public._expert_similar_profiles(text, text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._expert_new_claim_code()
RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT left(md5(gen_random_uuid()::text || clock_timestamp()::text || random()::text), 24)
$$;
REVOKE ALL ON FUNCTION public._expert_new_claim_code() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- peringatan duplikat
CREATE OR REPLACE FUNCTION public.admin_expert_profile_similar(_name text, _email text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public._expert_profile_can_view(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN public._expert_similar_profiles(_name, _email, NULL);
END $$;
REVOKE ALL ON FUNCTION public.admin_expert_profile_similar(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_expert_profile_similar(text, text) TO authenticated;

-- ------------------------------------------------------------- buat draf kandidat
CREATE OR REPLACE FUNCTION public.admin_expert_candidate_create(
  _name text, _headline text, _institution text, _country text, _expertise text[],
  _email text, _note text, _request_id uuid DEFAULT NULL, _allow_duplicate boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := regexp_replace(btrim(COALESCE(_name, '')), '\s+', ' ', 'g');
  v_headline text := NULLIF(btrim(COALESCE(_headline, '')), '');
  v_inst text := NULLIF(btrim(COALESCE(_institution, '')), '');
  v_country text := NULLIF(btrim(COALESCE(_country, '')), '');
  v_email text := NULLIF(lower(btrim(COALESCE(_email, ''))), '');
  v_note text := btrim(COALESCE(_note, ''));
  v_expertise text[] := '{}';
  v_item text; v_canon text;
  v_req public.expert_service_requests%ROWTYPE;
  v_dups jsonb; v_exact jsonb; v_prev public.experts%ROWTYPE;
  v_base text; v_slug text; v_id uuid; v_code text;
BEGIN
  IF NOT public._expert_profile_can_manage(v_uid) THEN
    RAISE EXCEPTION 'forbidden: profil tanpa akun dibuat Operator/Admin' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) < 3 OR char_length(v_name) > 160 THEN RAISE EXCEPTION 'candidate_name_invalid'; END IF;
  IF char_length(COALESCE(v_headline, '')) > 160 OR char_length(COALESCE(v_inst, '')) > 200
     OR char_length(COALESCE(v_country, '')) > 80 THEN
    RAISE EXCEPTION 'candidate_field_too_long';
  END IF;
  IF v_email IS NOT NULL AND (char_length(v_email) > 254 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'candidate_email_invalid';
  END IF;
  IF char_length(v_note) < 10 OR char_length(v_note) > 1000 THEN RAISE EXCEPTION 'candidate_note_required'; END IF;

  -- Bidang keahlian hanya dari Data Master (sama dengan formulir Join, 20261023010000).
  IF cardinality(COALESCE(_expertise, '{}')) > 20 THEN RAISE EXCEPTION 'too_many_expertise'; END IF;
  FOREACH v_item IN ARRAY COALESCE(_expertise, '{}') LOOP
    CONTINUE WHEN btrim(COALESCE(v_item, '')) = '';
    SELECT t.name INTO v_canon FROM public.expertise_taxonomy t
     WHERE public._master_norm(t.name) = public._master_norm(v_item) LIMIT 1;
    IF v_canon IS NULL THEN RAISE EXCEPTION 'expertise_unknown: %', left(v_item, 120); END IF;
    IF NOT v_canon = ANY (v_expertise) THEN v_expertise := array_append(v_expertise, v_canon); END IF;
  END LOOP;

  IF _request_id IS NOT NULL THEN
    SELECT * INTO v_req FROM public.expert_service_requests WHERE id = _request_id;
    IF v_req.id IS NULL THEN RAISE EXCEPTION 'request_not_found'; END IF;
    IF v_req.status IN ('draft', 'completed', 'declined', 'cancelled') THEN RAISE EXCEPTION 'request_closed'; END IF;
  END IF;

  -- One lock per name: two clicks or two tabs are checked one after the other.
  PERFORM pg_advisory_xact_lock(hashtextextended('expert_candidate:' || public._expert_norm_name(v_name), 0));

  -- Replay of the same click (same person, same name, last 10 minutes): same answer.
  SELECT * INTO v_prev FROM public.experts
   WHERE created_by = v_uid AND original_contributor_id IS NULL AND source_type = 'admin_direct'
     AND current_status = 'approved' AND public._expert_norm_name(display_name) = public._expert_norm_name(v_name)
     AND created_at > now() - interval '10 minutes'
   ORDER BY created_at DESC LIMIT 1;
  IF v_prev.id IS NOT NULL THEN
    RETURN jsonb_build_object('expertId', v_prev.id, 'slug', v_prev.slug, 'claimCode', v_prev.claim_code,
                              'replayed', true, 'duplicates', '[]'::jsonb);
  END IF;

  -- Duplicate Check (Slide 37, wajib): same email or same name blocks unless confirmed.
  v_dups := public._expert_similar_profiles(v_name, v_email, NULL);
  SELECT COALESCE(jsonb_agg(d), '[]'::jsonb) INTO v_exact
    FROM jsonb_array_elements(v_dups) d WHERE d->>'matchReason' IN ('email', 'name');
  IF jsonb_array_length(v_exact) > 0 AND NOT COALESCE(_allow_duplicate, false) THEN
    RAISE EXCEPTION 'candidate_duplicate: %', (SELECT string_agg(d->>'displayName', ', ') FROM jsonb_array_elements(v_exact) d);
  END IF;

  v_base := public._expert_slugify(v_name);
  PERFORM pg_advisory_xact_lock(hashtext('expert_slug:' || v_base));
  v_slug := v_base;
  WHILE EXISTS (SELECT 1 FROM public.experts WHERE slug = v_slug) LOOP
    v_slug := v_base || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8);
  END LOOP;
  v_code := public._expert_new_claim_code();

  INSERT INTO public.experts (
    source_type, created_by, original_contributor_id, slug,
    verification_status, visibility, current_status,
    display_name, headline, country, expertise_areas,
    claim_code, claim_code_issued_at, candidate_note, candidate_request_id)
  VALUES (
    'admin_direct', v_uid, NULL, v_slug,
    'unverified', 'private', 'approved',
    v_name, v_headline, v_country, v_expertise,
    v_code, now(), v_note, _request_id)
  RETURNING id INTO v_id;

  IF v_inst IS NOT NULL THEN
    INSERT INTO public.expert_employment (expert_id, organization, role, is_current, visibility)
    VALUES (v_id, v_inst, COALESCE(v_headline, 'Expert'), true, 'private');
  END IF;
  IF v_email IS NOT NULL THEN
    INSERT INTO public.expert_contact_private (expert_id, email) VALUES (v_id, v_email)
    ON CONFLICT (expert_id) DO UPDATE SET email = EXCLUDED.email, updated_at = now();
  END IF;

  INSERT INTO public.admin_audit_log (event_type, actor_id, entity_type, entity_id, before_data, after_data, metadata)
  VALUES ('expert.candidate_created', v_uid, 'expert', v_id::text, NULL,
          jsonb_build_object('displayName', v_name, 'slug', v_slug, 'institution', v_inst, 'country', v_country,
                             'expertise', to_jsonb(v_expertise), 'note', v_note),
          jsonb_build_object('requestId', _request_id, 'requestNumber', v_req.request_number,
                             'duplicatesAcknowledged', CASE WHEN jsonb_array_length(v_exact) > 0 THEN v_exact END));

  RETURN jsonb_build_object('expertId', v_id, 'slug', v_slug, 'claimCode', v_code, 'replayed', false, 'duplicates', v_dups);
END $$;
REVOKE ALL ON FUNCTION public.admin_expert_candidate_create(text, text, text, text, text[], text, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_expert_candidate_create(text, text, text, text, text[], text, text, uuid, boolean) TO authenticated;

-- ------------------------------------------------------------- kode baru / arsip
-- Only unclaimed candidate drafts; a published profile without an account is claimed
-- from its public page, and a linked profile belongs to its owner.
CREATE OR REPLACE FUNCTION public._expert_lock_candidate(_expert_id uuid, _expected timestamptz)
RETURNS public.experts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.experts%ROWTYPE;
BEGIN
  SELECT * INTO v FROM public.experts WHERE id = _expert_id FOR UPDATE;
  IF v.id IS NULL THEN RAISE EXCEPTION 'candidate_not_found'; END IF;
  IF public._expert_profile_state(v) <> 'draft' THEN RAISE EXCEPTION 'candidate_not_draft'; END IF;
  IF _expected IS NOT NULL AND v.updated_at <> _expected THEN RAISE EXCEPTION 'stale_candidate'; END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public._expert_lock_candidate(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_expert_candidate_reissue_code(_expert_id uuid, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v public.experts%ROWTYPE; v_code text;
BEGIN
  IF NOT public._expert_profile_can_manage(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  v := public._expert_lock_candidate(_expert_id, _expected_updated_at);
  v_code := public._expert_new_claim_code();
  UPDATE public.experts SET claim_code = v_code, claim_code_issued_at = now() WHERE id = _expert_id;
  INSERT INTO public.admin_audit_log (event_type, actor_id, entity_type, entity_id, before_data, after_data, metadata)
  VALUES ('expert.candidate_code_reissued', v_uid, 'expert', _expert_id::text,
          jsonb_build_object('issuedAt', v.claim_code_issued_at), jsonb_build_object('issuedAt', now()),
          jsonb_build_object('displayName', v.display_name));
  RETURN jsonb_build_object('expertId', _expert_id, 'claimCode', v_code);
END $$;
REVOKE ALL ON FUNCTION public.admin_expert_candidate_reissue_code(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_expert_candidate_reissue_code(uuid, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_expert_candidate_archive(_expert_id uuid, _reason text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v public.experts%ROWTYPE; v_reason text := btrim(COALESCE(_reason, ''));
BEGIN
  IF NOT public._expert_profile_can_manage(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF char_length(v_reason) < 5 OR char_length(v_reason) > 1000 THEN RAISE EXCEPTION 'message_required'; END IF;
  v := public._expert_lock_candidate(_expert_id, _expected_updated_at);
  -- A claim waiting for verification is decided first (#3b).
  IF EXISTS (SELECT 1 FROM public.review_subjects s
              WHERE s.kind = 'expert' AND s.current_status IN ('pending', 'under_review', 'decision_pending')
                AND s.metadata->>'link_expert_id' = _expert_id::text) THEN
    RAISE EXCEPTION 'candidate_has_open_claim';
  END IF;
  UPDATE public.experts SET current_status = 'archived', claim_code = NULL WHERE id = _expert_id;
  INSERT INTO public.admin_audit_log (event_type, actor_id, entity_type, entity_id, before_data, after_data, metadata)
  VALUES ('expert.candidate_archived', v_uid, 'expert', _expert_id::text,
          jsonb_build_object('status', v.current_status), jsonb_build_object('status', 'archived', 'reason', v_reason),
          jsonb_build_object('displayName', v.display_name));
  RETURN jsonb_build_object('expertId', _expert_id, 'status', 'archived');
END $$;
REVOKE ALL ON FUNCTION public.admin_expert_candidate_archive(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_expert_candidate_archive(uuid, text, timestamptz) TO authenticated;

-- ------------------------------------------------------------- daftar
-- Profiles without an account: candidate drafts, published profiles waiting for their
-- owner, and archived drafts. The claim code is given to managers only.
CREATE OR REPLACE FUNCTION public.admin_expert_unlinked_list(_search text DEFAULT NULL, _scope text DEFAULT 'open')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_manage boolean;
  v_q text := NULLIF(btrim(left(COALESCE(_search, ''), 120)), '');
  v_items jsonb;
BEGIN
  IF NOT public._expert_profile_can_view(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _scope NOT IN ('open', 'draft', 'published', 'archived') THEN RAISE EXCEPTION 'invalid_scope'; END IF;
  v_manage := public._expert_profile_can_manage(v_uid);
  v_q := CASE WHEN v_q IS NULL THEN NULL ELSE '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%' END;

  SELECT COALESCE(jsonb_agg(x.item ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_items
    FROM (
      SELECT e.created_at, jsonb_build_object(
        'id', e.id, 'displayName', e.display_name, 'slug', e.slug, 'headline', e.headline,
        'country', e.country, 'expertiseAreas', to_jsonb(e.expertise_areas),
        'institution', (SELECT em.organization FROM public.expert_employment em WHERE em.expert_id = e.id
                         ORDER BY em.is_current DESC, em.updated_at DESC LIMIT 1),
        'hasEmail', EXISTS (SELECT 1 FROM public.expert_contact_private c WHERE c.expert_id = e.id AND NULLIF(btrim(c.email), '') IS NOT NULL),
        'state', public._expert_profile_state(e),
        'claimCode', CASE WHEN v_manage AND public._expert_profile_state(e) = 'draft' THEN e.claim_code END,
        'claimCodeIssuedAt', e.claim_code_issued_at,
        'note', e.candidate_note,
        'createdAt', e.created_at, 'updatedAt', e.updated_at,
        'createdByName', (SELECT p.display_name FROM public.profiles p WHERE p.id = e.created_by),
        'request', CASE WHEN e.candidate_request_id IS NULL THEN NULL ELSE (
          SELECT jsonb_build_object('id', r.id, 'requestNumber', r.request_number, 'status', r.status)
            FROM public.expert_service_requests r WHERE r.id = e.candidate_request_id) END,
        'openClaims', (SELECT count(*) FROM public.review_subjects s
                        WHERE s.kind = 'expert' AND s.current_status IN ('pending', 'under_review', 'decision_pending')
                          AND s.metadata->>'link_expert_id' = e.id::text)
      ) AS item
        FROM public.experts e
       WHERE e.original_contributor_id IS NULL
         AND CASE _scope
               WHEN 'open' THEN public._expert_profile_state(e) IN ('draft', 'published')
               ELSE public._expert_profile_state(e) = _scope END
         AND (v_q IS NULL OR e.display_name ILIKE v_q OR COALESCE(e.headline, '') ILIKE v_q)
       ORDER BY e.created_at DESC
       LIMIT 200
    ) x;

  RETURN jsonb_build_object(
    'items', v_items,
    'canManage', v_manage,
    'counts', (SELECT jsonb_build_object(
                 'draft', count(*) FILTER (WHERE public._expert_profile_state(e) = 'draft'),
                 'published', count(*) FILTER (WHERE public._expert_profile_state(e) = 'published'),
                 'archived', count(*) FILTER (WHERE public._expert_profile_state(e) = 'archived'))
                 FROM public.experts e WHERE e.original_contributor_id IS NULL));
END $$;
REVOKE ALL ON FUNCTION public.admin_expert_unlinked_list(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_expert_unlinked_list(text, text) TO authenticated;

COMMIT;

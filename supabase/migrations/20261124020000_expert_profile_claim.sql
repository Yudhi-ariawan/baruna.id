-- ============================================================================
-- Profile Claim #3b: klaim profil lewat formulir Join, Match Check, dan penautan
-- Slide 37 (PB-EXP-02); Gap Matrix D5; keputusan pemilik proyek 24 Nov 2026.
-- Jalankan SETELAH 20261124010000.
-- ============================================================================
-- Alur:
-- * Pengklaim membuka tautan klaim (draf kandidat, kode) atau tombol "Klaim profil"
--   di halaman profil yang tayang tanpa akun, lalu mengisi formulir Join yang sudah
--   terisi data profil itu, menulis pernyataan klaim (20-2.000 karakter) dan
--   mengunggah minimal satu bukti identitas/afiliasi (dokumen kategori 'identity').
-- * expert_draft_submit memeriksa ulang semua itu di database (profil masih tanpa
--   akun, kode masih berlaku untuk draf), lalu mencatat di review_subjects.metadata:
--   claim (Profile Claim Record + Match Check saat dikirim) dan link_expert_id
--   (Link/Match Record). Pengajuan masuk antrean Verifikasi Expert yang sama.
-- * Match Check (_expert_claim_match): email akun / email formulir dibanding email
--   kontak profil, kemiripan nama, dan klaim lain atas profil yang sama.
-- * Approver/Admin (bukan pengklaim) memutuskan lewat admin_expert_decide yang sudah
--   ada. Sebelum memutuskan, ia bisa mengubah tautan (admin_expert_set_link_target):
--   pendaftaran biasa yang cocok dengan profil tanpa akun bisa ditautkan ke profil itu
--   ("Perlu profil baru? Tidak -> Link ke Profile Existing"), dan klaim bisa diubah
--   menjadi profil baru.
-- * Disetujui (_expert_publish_from_subject): profil yang ditautkan dipakai, bukan
--   profil baru. Alamat profil, status trainer, riwayat fasilitasi, dan penugasan
--   tetap; isi profil diperbarui dari pengajuan (versi naik); kode klaim dihapus.
--   Klaim lain atas profil itu otomatis ditolak dengan alasan; pendaftaran biasa yang
--   ditautkan ke profil itu dilepas tautannya (tetap di antrean).
-- Tombol klaim di halaman profil publik dibaca dari data profil (tanpa RPC baru).
-- Tidak ada tabel baru. Aman dijalankan lebih dari sekali.

BEGIN;

-- ------------------------------------------------------------- Match Check
CREATE OR REPLACE FUNCTION public._expert_claim_match(_expert_id uuid, _uid uuid, _payload jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_e public.experts%ROWTYPE; v_contact text; v_account text; v_form text; v_name text;
  v_sim numeric; v_same boolean; v_others integer;
BEGIN
  SELECT * INTO v_e FROM public.experts WHERE id = _expert_id;
  IF v_e.id IS NULL THEN RETURN NULL; END IF;
  SELECT NULLIF(lower(btrim(email)), '') INTO v_contact FROM public.expert_contact_private WHERE expert_id = _expert_id;
  SELECT NULLIF(lower(btrim(email)), '') INTO v_account FROM auth.users WHERE id = _uid;
  v_form := NULLIF(lower(btrim(COALESCE(public._jtext(_payload, 'email'), ''))), '');
  v_name := public._jtext(_payload, 'fullName');
  v_same := public._expert_norm_name(v_name) = public._expert_norm_name(v_e.display_name);
  v_sim := public._dup_similarity(public._dup_words(v_name), public._dup_words(v_e.display_name));
  SELECT count(*) INTO v_others FROM public.review_subjects s
   WHERE s.kind = 'expert' AND s.submitted_by IS DISTINCT FROM _uid
     AND s.current_status IN ('pending', 'under_review', 'decision_pending')
     AND s.metadata->>'link_expert_id' = _expert_id::text;
  RETURN jsonb_build_object(
    'profileHasEmail', v_contact IS NOT NULL,
    -- null = profile has no contact e-mail to compare with
    'accountEmailMatches', CASE WHEN v_contact IS NULL THEN NULL ELSE v_account = v_contact END,
    'formEmailMatches', CASE WHEN v_contact IS NULL OR v_form IS NULL THEN NULL ELSE v_form = v_contact END,
    'nameMatch', CASE WHEN COALESCE(v_same, false) THEN 'same' WHEN v_sim >= 0.5 THEN 'similar' ELSE 'different' END,
    'nameSimilarity', v_sim,
    'otherOpenClaims', v_others,
    'profileState', public._expert_profile_state(v_e),
    'checkedAt', now());
END $$;
REVOKE ALL ON FUNCTION public._expert_claim_match(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- The profile a claim may target: a candidate draft with its valid code, or a
-- published profile without an account.
-- Never NULL: callers test NOT _expert_claimable(...), and NOT NULL would let a claim
-- without a code through.
CREATE OR REPLACE FUNCTION public._expert_claimable(_e public.experts, _code text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(_e.id IS NOT NULL AND _e.original_contributor_id IS NULL AND (
    public._expert_profile_state(_e) = 'published'
    OR (public._expert_profile_state(_e) = 'draft' AND _code IS NOT NULL AND _e.claim_code IS NOT NULL AND _e.claim_code = _code)), false)
$$;
REVOKE ALL ON FUNCTION public._expert_claimable(public.experts, text) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- target for the form
CREATE OR REPLACE FUNCTION public.expert_claim_target(_code text, _slug text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v public.experts%ROWTYPE; v_code text := NULLIF(lower(btrim(COALESCE(_code, ''))), '');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF v_code IS NOT NULL THEN
    IF v_code !~ '^[0-9a-f]{24}$' THEN RAISE EXCEPTION 'claim_target_not_found'; END IF;
    SELECT * INTO v FROM public.experts WHERE claim_code = v_code;
  ELSIF NULLIF(btrim(COALESCE(_slug, '')), '') IS NOT NULL THEN
    SELECT * INTO v FROM public.experts WHERE slug = left(btrim(_slug), 200);
  END IF;
  IF NOT public._expert_claimable(v, v_code) THEN RAISE EXCEPTION 'claim_target_not_found'; END IF;
  RETURN jsonb_build_object(
    'expertId', v.id, 'displayName', v.display_name, 'slug', v.slug, 'headline', v.headline,
    'bio', v.bio, 'country', v.country, 'expertiseAreas', to_jsonb(v.expertise_areas),
    'institution', (SELECT em.organization FROM public.expert_employment em WHERE em.expert_id = v.id
                     ORDER BY em.is_current DESC, em.updated_at DESC LIMIT 1),
    'state', public._expert_profile_state(v), 'code', v_code);
END $$;
REVOKE ALL ON FUNCTION public.expert_claim_target(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expert_claim_target(text, text) TO authenticated;

-- ------------------------------------------------------------- submit
CREATE OR REPLACE FUNCTION public.expert_draft_submit(_draft_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_draft public.review_drafts%ROWTYPE; v_target public.experts%ROWTYPE;
  v_claim text; v_code text; v_statement text; v_subject uuid; v_match jsonb; v_is_claim boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_draft FROM public.review_drafts WHERE id = _draft_id;
  v_claim := public._jtext(v_draft.payload, 'claimExpertId');

  -- A new application that claims an existing profile (Slide 37). Revisions keep the
  -- claim recorded at the first submission.
  IF v_draft.id IS NOT NULL AND v_draft.subject_kind = 'expert' AND v_draft.submitter_id = v_uid
     AND v_draft.linked_subject_id IS NULL AND v_claim IS NOT NULL THEN
    IF v_claim !~ '^[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'claim_target_not_available'; END IF;
    v_code := NULLIF(lower(COALESCE(public._jtext(v_draft.payload, 'claimCode'), '')), '');
    -- Locked: a claim approved at the same moment is seen.
    SELECT * INTO v_target FROM public.experts WHERE id = v_claim::uuid FOR UPDATE;
    IF NOT public._expert_claimable(v_target, v_code) THEN RAISE EXCEPTION 'claim_target_not_available'; END IF;
    v_statement := public._jtext(v_draft.payload, 'claimStatement');
    IF char_length(COALESCE(v_statement, '')) < 20 OR char_length(v_statement) > 2000 THEN
      RAISE EXCEPTION 'claim_statement_required';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(
                     CASE WHEN jsonb_typeof(v_draft.payload->'documents') = 'array' THEN v_draft.payload->'documents' ELSE '[]'::jsonb END) d
                    WHERE jsonb_typeof(d) = 'object' AND d->>'category' = 'identity') THEN
      RAISE EXCEPTION 'claim_evidence_required';
    END IF;
    v_is_claim := true;
  END IF;

  -- Completeness, document ownership, one application per account (unchanged).
  v_subject := public.submit_draft_for_review(_draft_id);

  IF v_is_claim THEN
    v_match := public._expert_claim_match(v_target.id, v_uid, v_draft.payload);
    UPDATE public.review_subjects
       SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
             'claim', jsonb_build_object(
               'expertId', v_target.id, 'displayName', v_target.display_name, 'slug', v_target.slug,
               'state', public._expert_profile_state(v_target), 'statement', v_statement,
               'match', v_match, 'claimedAt', now()),
             'link_expert_id', v_target.id::text, 'link_source', 'claim',
             'link_set_by', v_uid, 'link_set_at', now())
     WHERE id = v_subject;
    PERFORM public._expert_audit('expert_profile_claim_submitted', v_uid, v_subject, v_target.id::text, NULL,
      jsonb_build_object('expertId', v_target.id, 'displayName', v_target.display_name, 'match', v_match));
  END IF;
  RETURN v_subject;
END $$;
REVOKE ALL ON FUNCTION public.expert_draft_submit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expert_draft_submit(uuid) TO authenticated;

-- ------------------------------------------------------------- verifier: link target
-- "Perlu profil baru?" (Slide 37): link a waiting application to a profile without an
-- account, or create a new profile (_expert_id NULL). Only before the first approval.
CREATE OR REPLACE FUNCTION public.admin_expert_set_link_target(
  _subject_id uuid, _expert_id uuid, _expected_updated_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_sub public.review_subjects%ROWTYPE; v_meta jsonb; v_target public.experts%ROWTYPE;
  v_prev text; v_source text; v_now timestamptz := now();
BEGIN
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_sub FROM public.review_subjects WHERE id = _subject_id FOR UPDATE;
  IF v_sub.id IS NULL OR v_sub.kind <> 'expert' THEN RAISE EXCEPTION 'expert_subject_not_found'; END IF;
  IF v_sub.submitted_by = v_uid THEN RAISE EXCEPTION 'self_decision_forbidden'; END IF;
  IF _expected_updated_at IS NOT NULL AND v_sub.updated_at <> _expected_updated_at THEN RAISE EXCEPTION 'stale_subject'; END IF;
  IF v_sub.current_status NOT IN ('pending', 'under_review', 'decision_pending') THEN RAISE EXCEPTION 'link_not_changeable'; END IF;
  -- An update of a profile that is already the applicant's own: nothing to link.
  IF EXISTS (SELECT 1 FROM public.experts WHERE source_submission_id = _subject_id) THEN RAISE EXCEPTION 'link_not_changeable'; END IF;
  v_meta := COALESCE(v_sub.metadata, '{}'::jsonb);
  v_prev := v_meta->>'link_expert_id';

  IF _expert_id IS NOT NULL THEN
    SELECT * INTO v_target FROM public.experts WHERE id = _expert_id FOR UPDATE;
    IF v_target.id IS NULL OR v_target.original_contributor_id IS NOT NULL
       OR public._expert_profile_state(v_target) NOT IN ('draft', 'published') THEN
      RAISE EXCEPTION 'link_target_unavailable';
    END IF;
  END IF;
  IF v_prev IS NOT DISTINCT FROM _expert_id::text THEN
    RETURN jsonb_build_object('subjectId', _subject_id, 'linkExpertId', _expert_id, 'updatedAt', v_sub.updated_at, 'changed', false);
  END IF;

  -- Kept as 'claim' only while it points at the profile the applicant claimed.
  v_source := CASE WHEN _expert_id IS NOT NULL AND v_meta->'claim'->>'expertId' = _expert_id::text THEN 'claim'
                   WHEN _expert_id IS NULL THEN NULL ELSE 'verifier' END;
  UPDATE public.review_subjects
     SET updated_at = v_now,
         metadata = (v_meta - 'link_expert_id' - 'link_source') || jsonb_build_object(
           'link_set_by', v_uid, 'link_set_at', v_now)
           || CASE WHEN _expert_id IS NULL THEN jsonb_build_object('link_new_profile', true)
                   ELSE jsonb_build_object('link_expert_id', _expert_id::text, 'link_source', v_source, 'link_new_profile', false) END
   WHERE id = _subject_id;
  PERFORM public._expert_audit('expert_profile_link_set', v_uid, _subject_id, COALESCE(_expert_id::text, 'new_profile'),
    jsonb_build_object('linkExpertId', v_prev), jsonb_build_object('linkExpertId', _expert_id, 'displayName', v_target.display_name));
  RETURN jsonb_build_object('subjectId', _subject_id, 'linkExpertId', _expert_id, 'updatedAt', v_now, 'changed', true);
END $$;
REVOKE ALL ON FUNCTION public.admin_expert_set_link_target(uuid, uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_expert_set_link_target(uuid, uuid, timestamptz) TO authenticated;

-- ------------------------------------------------------------- verifier: what to show
-- Curators of Verifikasi Expert (same roles as getExpertGovernanceAccess canRead).
CREATE OR REPLACE FUNCTION public.admin_expert_claim_info(_subject_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_sub public.review_subjects%ROWTYPE; v_meta jsonb; v_payload jsonb;
  v_link uuid; v_target public.experts%ROWTYPE; v_own boolean;
BEGIN
  IF NOT (public._can_decide_review(v_uid) OR public.has_rbac_role(v_uid, 'reviewer') OR public.has_rbac_role(v_uid, 'verifier')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_sub FROM public.review_subjects WHERE id = _subject_id AND kind = 'expert';
  IF v_sub.id IS NULL THEN RAISE EXCEPTION 'expert_subject_not_found'; END IF;
  v_meta := COALESCE(v_sub.metadata, '{}'::jsonb);
  v_payload := public._expert_subject_payload(_subject_id)->'payload';
  v_own := EXISTS (SELECT 1 FROM public.experts WHERE source_submission_id = _subject_id);
  v_link := CASE WHEN v_meta->>'link_expert_id' ~ '^[0-9a-f-]{36}$' THEN (v_meta->>'link_expert_id')::uuid END;
  IF v_link IS NOT NULL THEN SELECT * INTO v_target FROM public.experts WHERE id = v_link; END IF;
  RETURN jsonb_build_object(
    'claim', v_meta->'claim',
    'linkable', NOT v_own AND v_sub.current_status IN ('pending', 'under_review', 'decision_pending'),
    'link', CASE WHEN v_link IS NULL THEN NULL ELSE jsonb_build_object(
      'expertId', v_link, 'source', v_meta->>'link_source',
      'setByName', (SELECT p.display_name FROM public.profiles p WHERE p.id::text = v_meta->>'link_set_by'),
      'setAt', v_meta->>'link_set_at',
      'displayName', v_target.display_name, 'slug', v_target.slug, 'headline', v_target.headline,
      'state', CASE WHEN v_target.id IS NULL THEN 'missing' ELSE public._expert_profile_state(v_target) END,
      'matchNow', public._expert_claim_match(v_link, v_sub.submitted_by, v_payload)) END,
    'newProfileChosen', COALESCE((v_meta->>'link_new_profile')::boolean, false),
    -- Profiles without an account that may be this person (to link instead of a duplicate).
    'unlinkedMatches', CASE WHEN v_own THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(m) FROM jsonb_array_elements(
        public._expert_similar_profiles(public._jtext(v_payload, 'fullName'), public._jtext(v_payload, 'email'), NULL)) m
       WHERE (m->>'linked')::boolean = false AND m->>'state' IN ('draft', 'published')), '[]'::jsonb) END,
    'updatedAt', v_sub.updated_at);
END $$;
REVOKE ALL ON FUNCTION public.admin_expert_claim_info(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_expert_claim_info(uuid) TO authenticated;

-- ------------------------------------------------------------- publish: link instead of new
-- Same as 20261022050000 plus the Link/Match step: the profile chosen for this
-- application (claim or verifier) is linked to the applicant instead of a new one.
CREATE OR REPLACE FUNCTION public._expert_publish_from_subject(
  _subject_id uuid, _decision_id uuid, _actor uuid, _new_decision boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sub public.review_subjects%ROWTYPE;
  v_pl jsonb; v_draft_title text;
  v_name text; v_headline text; v_bio text; v_country text; v_city text; v_url text;
  v_institution text; v_langs text[]; v_expertise text[];
  v_existing public.experts%ROWTYPE; v_id uuid; v_slug text; v_base text; v_version integer;
  v_emp uuid; v_photo jsonb; v_email text; v_phone text;
  v_linking boolean := false; v_link uuid; v_other public.review_subjects%ROWTYPE; v_prev_dec uuid;
  v_reason text := 'Profil ini sudah diklaim dan ditautkan ke akun lain setelah verifikasi.';
BEGIN
  SELECT * INTO v_sub FROM public.review_subjects WHERE id = _subject_id;
  IF v_sub.id IS NULL OR v_sub.kind <> 'expert' THEN RAISE EXCEPTION 'expert_subject_not_found'; END IF;
  SELECT x->'payload', x->>'draft_title' INTO v_pl, v_draft_title FROM public._expert_subject_payload(_subject_id) x;

  v_name := COALESCE(public._jtext(v_pl, 'fullName'), public._jtext(v_pl, 'display_name'),
                     NULLIF(btrim(v_draft_title), ''), NULLIF(btrim(v_sub.title), ''), 'Marine Expert');
  v_headline := COALESCE(public._jtext(v_pl, 'title'), 'Marine & Fisheries Expert');
  v_bio := COALESCE(public._jtext(v_pl, 'biography'), public._jtext(v_pl, 'bio'), '');
  v_country := COALESCE(public._jtext(v_pl, 'country'), 'Indonesia');
  v_city := public._jtext(v_pl, 'city');
  v_url := public._jtext(v_pl, 'website');
  v_institution := public._jtext(v_pl, 'institution');
  v_email := public._jtext(v_pl, 'email');
  v_phone := public._jtext(v_pl, 'phone');

  IF jsonb_typeof(v_pl->'structuredLanguages') = 'array' AND jsonb_array_length(v_pl->'structuredLanguages') > 0 THEN
    v_langs := ARRAY(SELECT public._jtext(e, 'language') FROM jsonb_array_elements(v_pl->'structuredLanguages') WITH ORDINALITY t(e, o)
                      WHERE jsonb_typeof(e) = 'object' AND public._jtext(e, 'language') IS NOT NULL ORDER BY o);
  ELSIF jsonb_typeof(v_pl->'languages') = 'array' THEN
    v_langs := ARRAY(SELECT e #>> '{}' FROM jsonb_array_elements(v_pl->'languages') WITH ORDINALITY t(e, o)
                      WHERE jsonb_typeof(e) IN ('string', 'number') ORDER BY o);
  ELSIF public._jtext(v_pl, 'languages') IS NOT NULL THEN
    v_langs := ARRAY(SELECT btrim(regexp_replace(x, '\s*\([^)]*\)', '', 'g'))
                       FROM unnest(string_to_array(v_pl->>'languages', ',')) WITH ORDINALITY u(x, o)
                      WHERE btrim(regexp_replace(x, '\s*\([^)]*\)', '', 'g')) <> '' ORDER BY o);
  ELSE
    v_langs := '{}';
  END IF;
  v_expertise := CASE
    WHEN jsonb_typeof(v_pl->'expertise') = 'array' THEN
      ARRAY(SELECT e #>> '{}' FROM jsonb_array_elements(v_pl->'expertise') WITH ORDINALITY t(e, o)
             WHERE jsonb_typeof(e) IN ('string', 'number') ORDER BY o)
    WHEN jsonb_typeof(v_pl->'expertise_areas') = 'array' THEN
      ARRAY(SELECT e #>> '{}' FROM jsonb_array_elements(v_pl->'expertise_areas') WITH ORDINALITY t(e, o)
             WHERE jsonb_typeof(e) IN ('string', 'number') ORDER BY o)
    ELSE '{}' END;

  -- Satu profil per orang: baris dari subjek ini; atau profil tanpa akun yang dipilih
  -- untuk pengajuan ini (Profile Claim / Link ke Profile Existing, Slide 37); atau
  -- profil yang sudah dimiliki pemohon.
  SELECT * INTO v_existing FROM public.experts WHERE source_submission_id = _subject_id FOR UPDATE;
  IF v_existing.id IS NULL AND v_sub.metadata->>'link_expert_id' ~ '^[0-9a-f-]{36}$' THEN
    v_link := (v_sub.metadata->>'link_expert_id')::uuid;
    SELECT * INTO v_existing FROM public.experts WHERE id = v_link FOR UPDATE;
    IF v_existing.id IS NULL OR v_existing.current_status = 'archived'
       OR (v_existing.original_contributor_id IS NOT NULL AND v_existing.original_contributor_id <> v_sub.submitted_by) THEN
      RAISE EXCEPTION 'link_target_unavailable';
    END IF;
    v_linking := v_existing.original_contributor_id IS NULL;
  END IF;
  IF v_existing.id IS NULL THEN
    SELECT * INTO v_existing FROM public.experts
     WHERE original_contributor_id = v_sub.submitted_by AND created_by = v_sub.submitted_by
     ORDER BY updated_at DESC LIMIT 1 FOR UPDATE;
  END IF;

  IF v_existing.id IS NULL THEN
    v_base := public._expert_slugify(v_name);
    PERFORM pg_advisory_xact_lock(hashtext('expert_slug:' || v_base));
    v_slug := v_base;
    IF EXISTS (SELECT 1 FROM public.experts WHERE slug = v_slug) THEN
      v_slug := v_base || '-' || left(replace(_subject_id::text, '-', ''), 8);
    END IF;
    WHILE EXISTS (SELECT 1 FROM public.experts WHERE slug = v_slug) LOOP
      v_slug := v_base || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8);
    END LOOP;
    INSERT INTO public.experts (
      source_type, source_submission_id, original_contributor_id, created_by, approved_by, published_by,
      approval_date, publication_date, verification_status, visibility, current_status, audit_ref,
      display_name, slug, headline, bio, country, city, languages, expertise_areas, personal_url)
    VALUES ('external_submission', _subject_id, v_sub.submitted_by, v_sub.submitted_by,
            COALESCE(_actor, v_sub.submitted_by), COALESCE(_actor, v_sub.submitted_by), now(), now(),
            'governance_verified', 'public', 'published', _decision_id,
            v_name, v_slug, v_headline, v_bio, v_country, v_city, v_langs, v_expertise, v_url)
    RETURNING id INTO v_id;
  ELSE
    v_id := v_existing.id;
    v_slug := v_existing.slug;  -- URL publik tidak pernah berubah saat disetujui ulang atau diklaim.
  END IF;

  PERFORM public._expert_sync_languages(v_id, v_pl, v_langs);

  IF jsonb_typeof(v_pl->'structuredProjects') = 'array' AND jsonb_array_length(v_pl->'structuredProjects') > 0 THEN
    DELETE FROM public.expert_projects WHERE expert_id = v_id;
    INSERT INTO public.expert_projects (expert_id, project_name, institution_or_funder, role, description, evidence_ref, visibility)
    SELECT v_id, COALESCE(public._jtext(e, 'name'), public._jtext(e, 'title')),
           COALESCE(public._jtext(e, 'institution'), public._jtext(e, 'clientOrOrg')),
           public._jtext(e, 'role'),
           NULLIF(array_to_string(ARRAY[public._jtext(e, 'description'), public._jtext(e, 'outcome'),
                                        'Periode: ' || public._jtext(e, 'period')], E'\n'), ''),
           public._jtext(e, 'url'), 'public'
      FROM jsonb_array_elements(v_pl->'structuredProjects') WITH ORDINALITY t(e, o)
     WHERE jsonb_typeof(e) = 'object' AND COALESCE(public._jtext(e, 'name'), public._jtext(e, 'title')) IS NOT NULL
     ORDER BY o;
  END IF;

  IF jsonb_typeof(v_pl->'structuredPublications') = 'array' AND jsonb_array_length(v_pl->'structuredPublications') > 0 THEN
    DELETE FROM public.expert_publications WHERE expert_id = v_id;
    INSERT INTO public.expert_publications (expert_id, title, venue, year, url, visibility)
    SELECT v_id, public._jtext(e, 'title'),
           COALESCE(public._jtext(e, 'venue'), public._jtext(e, 'publisherOrJournal')),
           CASE WHEN yr BETWEEN 1901 AND 2099 THEN yr END,
           COALESCE(public._jtext(e, 'url'), public._jtext(e, 'doi')), 'public'
      FROM (
        SELECT e, o, CASE
                 WHEN jsonb_typeof(e->'year') = 'number' AND abs((e->>'year')::numeric) < 100000
                   THEN trunc((e->>'year')::numeric)::integer
                 WHEN jsonb_typeof(e->'year') = 'string' AND (e->>'year') ~ '^\s*[+-]?\d{1,6}'
                   THEN substring(e->>'year' FROM '^\s*([+-]?\d{1,6})')::integer
               END AS yr
          FROM jsonb_array_elements(v_pl->'structuredPublications') WITH ORDINALITY t(e, o)
         WHERE jsonb_typeof(e) = 'object'
      ) p
     WHERE public._jtext(e, 'title') IS NOT NULL
     ORDER BY o;
  END IF;

  SELECT id INTO v_emp FROM public.expert_employment WHERE expert_id = v_id
   ORDER BY is_current DESC, updated_at DESC LIMIT 1;
  IF v_emp IS NULL THEN
    INSERT INTO public.expert_employment (expert_id, organization, role, is_current, visibility)
    VALUES (v_id, COALESCE(v_institution, 'BARUNA Network'), v_headline, true, 'public');
  ELSE
    UPDATE public.expert_employment
       SET organization = COALESCE(v_institution, 'BARUNA Network'), role = v_headline, is_current = true, visibility = 'public'
     WHERE id = v_emp;
  END IF;

  IF v_existing.id IS NOT NULL THEN
    SELECT GREATEST(COALESCE(v_existing.version, 1),
                    COALESCE((SELECT max(version) FROM public.expert_versions WHERE expert_id = v_id), 0)) + 1
      INTO v_version;
    UPDATE public.experts
       SET source_type = 'external_submission', source_submission_id = _subject_id,
           original_contributor_id = v_sub.submitted_by, created_by = v_sub.submitted_by,
           approved_by = COALESCE(_actor, v_sub.submitted_by), published_by = COALESCE(_actor, v_sub.submitted_by),
           approval_date = now(), publication_date = now(), verification_status = 'governance_verified',
           visibility = 'public', current_status = 'published', audit_ref = _decision_id,
           display_name = v_name, headline = v_headline, bio = v_bio, country = v_country, city = v_city,
           languages = v_langs, expertise_areas = v_expertise, personal_url = v_url, version = v_version,
           claim_code = NULL, claim_code_issued_at = NULL
     WHERE id = v_id;
  END IF;

  IF v_email IS NOT NULL OR v_phone IS NOT NULL THEN
    INSERT INTO public.expert_contact_private (expert_id, email, phone)
    VALUES (v_id, v_email, v_phone)
    ON CONFLICT (expert_id) DO UPDATE
      SET email = COALESCE(EXCLUDED.email, public.expert_contact_private.email),
          phone = COALESCE(EXCLUDED.phone, public.expert_contact_private.phone),
          updated_at = now();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.expert_trainer_status WHERE expert_id = v_id) THEN
    PERFORM pg_advisory_xact_lock(hashtext('expert_trainer_status:' || v_id::text));
    IF public._expert_chose_trainer(v_pl)
       AND NOT EXISTS (SELECT 1 FROM public.expert_trainer_status WHERE expert_id = v_id) THEN
      INSERT INTO public.expert_trainer_status (expert_id, trainer_status, trainer_level, unique_graduated_participants,
                                                granted_by, granted_at, effective_from, rationale, version)
      VALUES (v_id, 'active', 'certified', 0, _actor, now(), now(), 'expert_application_approved', 1);
    END IF;
  ELSIF _new_decision THEN
    PERFORM public._expert_trainer_restore(v_id, _actor, 'expert_decision_deactivated;previous=', 'expert_reapproved');
  END IF;

  PERFORM public._expert_set_role(v_sub.submitted_by, _actor, true, 'expert_application_approved');

  UPDATE public.profiles
     SET organization = COALESCE(v_institution, organization),
         job_title = v_headline,
         phone = COALESCE(v_phone, phone)
   WHERE id = v_sub.submitted_by;

  -- Profile Claim: the profile now belongs to this account. Other claims on it are
  -- rejected with the reason; other applications that a verifier pointed at it are
  -- unlinked and stay in the queue (they get a new profile unless linked elsewhere).
  IF v_linking THEN
    FOR v_other IN SELECT * FROM public.review_subjects
                    WHERE kind = 'expert' AND id <> _subject_id
                      AND current_status IN ('pending', 'under_review', 'decision_pending')
                      AND metadata->>'link_expert_id' = v_id::text
                    FOR UPDATE LOOP
      IF v_other.metadata->>'link_source' = 'claim' THEN
        SELECT id INTO v_prev_dec FROM public.review_decisions WHERE subject_id = v_other.id
         ORDER BY created_at DESC, decided_at DESC LIMIT 1;
        INSERT INTO public.review_decisions (subject_id, decided_by, decision, rationale, supersedes_decision_id)
        VALUES (v_other.id, _actor, 'reject', v_reason, v_prev_dec);
        UPDATE public.review_subjects
           SET current_status = 'rejected',
               metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
                 'review_status', 'rejected', 'last_decision', 'reject', 'last_rationale', v_reason,
                 'rejected_at', now(), 'claim_closed', 'claimed_by_other')
         WHERE id = v_other.id;
        PERFORM public._expert_audit('expert_profile_claim_closed', _actor, v_other.id, v_id::text,
          jsonb_build_object('status', v_other.current_status), jsonb_build_object('status', 'rejected', 'reason', 'claimed_by_other'));
      ELSE
        UPDATE public.review_subjects
           SET updated_at = now(),
               metadata = (COALESCE(metadata, '{}'::jsonb) - 'link_expert_id' - 'link_source')
                          || jsonb_build_object('link_cleared_at', now(), 'link_cleared_reason', 'claimed_by_other')
         WHERE id = v_other.id;
      END IF;
    END LOOP;
    PERFORM public._expert_audit('expert_profile_claim_linked', _actor, _subject_id, v_id::text,
      jsonb_build_object('originalContributor', NULL),
      jsonb_build_object('originalContributor', v_sub.submitted_by, 'source', v_sub.metadata->>'link_source', 'slug', v_slug));
  END IF;

  SELECT d INTO v_photo FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(v_pl->'documents') = 'array' THEN v_pl->'documents' ELSE '[]'::jsonb END) d
   WHERE jsonb_typeof(d) = 'object' AND d->>'category' = 'photo' LIMIT 1;

  RETURN jsonb_build_object('expertId', v_id, 'slug', v_slug, 'photo', v_photo, 'linkedExisting', v_linking);
END $$;
REVOKE ALL ON FUNCTION public._expert_publish_from_subject(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

COMMIT;

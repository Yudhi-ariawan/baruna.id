-- ============================================================================
-- Saran uji coba LMS (sementara, uji internal kantor; permintaan pemilik proyek 11 Des,
-- CATATAN_PERBAIKAN 2dw)
-- ============================================================================
-- Saat peserta menunggu persetujuan sertifikat modul, popup mengajak memberi saran
-- (website masih tahap pengembangan). Saran tersimpan di sini atas AKUN YANG LOGIN
-- (auth.uid(), bukan isian peserta), lalu dibaca di Konsol Kurasi → "Saran Uji Coba"
-- lengkap dengan nama dan email akun, dan bisa diekspor CSV.
--   * lms_feedback: satu baris per kiriman. Tidak bisa dibaca/ditulis langsung dari
--     browser; hanya lewat fungsi di bawah.
--   * lms_feedback_settings: satu baris, popup_enabled. Approver/Admin mematikannya
--     setelah uji selesai, dan popup hilang tanpa mengubah kode.
--   * lms_feedback_submit: peserta yang login; maks. 3 kiriman per 24 jam; nilai 1-5,
--     saran 5-2000 karakter, pilihan bagian/perangkat dari daftar tetap.
--   * lms_feedback_state: untuk popup (aktif? sudah pernah mengirim?).
--   * lms_feedback_list: pembaca antrean kelulusan (approver/admin/operator/reviewer,
--     sama dengan module_completion_overview), berisi nama + email akun pengirim.
--   * lms_feedback_set_popup: approver/admin (_can_decide_review), tercatat di audit.
-- Re-runnable.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lms_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module_id uuid REFERENCES public.module_registry(id) ON DELETE SET NULL,
  module_title text,
  context text NOT NULL DEFAULT 'certificate_waiting' CHECK (context IN ('certificate_waiting')),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  problem_area text CHECK (problem_area IS NULL OR problem_area IN (
    'none', 'login', 'video', 'video_quiz', 'final_quiz', 'certificate', 'navigation', 'speed', 'other')),
  problem text CHECK (problem IS NULL OR char_length(problem) <= 2000),
  suggestion text NOT NULL CHECK (char_length(btrim(suggestion)) BETWEEN 5 AND 2000),
  device text CHECK (device IS NULL OR device IN ('laptop', 'android', 'iphone', 'tablet')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lms_feedback_created_idx ON public.lms_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS lms_feedback_user_idx ON public.lms_feedback (user_id, created_at DESC);
ALTER TABLE public.lms_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lms_feedback FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lms_feedback TO service_role;

CREATE TABLE IF NOT EXISTS public.lms_feedback_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  popup_enabled boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.lms_feedback_settings (id, popup_enabled) VALUES (true, true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.lms_feedback_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lms_feedback_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lms_feedback_settings TO service_role;

-- ------------------------------------------------------------------ who reads
CREATE OR REPLACE FUNCTION public._lms_feedback_can_read(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (public._can_decide_review(_uid)
    OR public.has_rbac_role(_uid, 'operator') OR public.has_rbac_role(_uid, 'reviewer'))
$$;
REVOKE ALL ON FUNCTION public._lms_feedback_can_read(uuid) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------ participant
CREATE OR REPLACE FUNCTION public.lms_feedback_state()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'popupEnabled', COALESCE((SELECT popup_enabled FROM public.lms_feedback_settings WHERE id), false),
    -- Shown as "Dikirim sebagai": the same name/email the console will list.
    'name', (SELECT COALESCE(NULLIF(btrim(b.nama), ''), NULLIF(btrim(p.display_name), ''), u.email)
               FROM auth.users u
               LEFT JOIN public.profiles p ON p.id = u.id
               LEFT JOIN public.participant_biodata b ON b.user_id = u.id
              WHERE u.id = v_uid),
    'email', (SELECT email FROM auth.users WHERE id = v_uid),
    'sentCount', (SELECT count(*) FROM public.lms_feedback WHERE user_id = v_uid),
    'sentToday', (SELECT count(*) FROM public.lms_feedback WHERE user_id = v_uid AND created_at > now() - interval '1 day'),
    'limitPerDay', 3);
END $$;

CREATE OR REPLACE FUNCTION public.lms_feedback_submit(
  _module_id uuid, _rating integer, _problem_area text, _problem text, _suggestion text, _device text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_id uuid; v_title text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT COALESCE((SELECT popup_enabled FROM public.lms_feedback_settings WHERE id), false) THEN
    RAISE EXCEPTION 'lms_feedback_closed';
  END IF;
  -- One participant at a time (double click, two tabs): the daily limit stays exact.
  PERFORM pg_advisory_xact_lock(hashtext('lms_feedback:' || v_uid::text));
  IF (SELECT count(*) FROM public.lms_feedback WHERE user_id = v_uid AND created_at > now() - interval '1 day') >= 3 THEN
    RAISE EXCEPTION 'lms_feedback_limit';
  END IF;
  IF _rating IS NULL OR _rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'lms_feedback_rating_invalid'; END IF;
  IF _suggestion IS NULL OR char_length(btrim(_suggestion)) NOT BETWEEN 5 AND 2000 THEN RAISE EXCEPTION 'lms_feedback_suggestion_invalid'; END IF;
  IF _problem IS NOT NULL AND char_length(_problem) > 2000 THEN RAISE EXCEPTION 'lms_feedback_problem_invalid'; END IF;
  IF _problem_area IS NOT NULL AND _problem_area NOT IN ('none', 'login', 'video', 'video_quiz', 'final_quiz', 'certificate', 'navigation', 'speed', 'other') THEN
    RAISE EXCEPTION 'lms_feedback_choice_invalid';
  END IF;
  IF _device IS NOT NULL AND _device NOT IN ('laptop', 'android', 'iphone', 'tablet') THEN RAISE EXCEPTION 'lms_feedback_choice_invalid'; END IF;
  IF _module_id IS NOT NULL THEN
    SELECT title INTO v_title FROM public.module_registry WHERE id = _module_id;
  END IF;
  INSERT INTO public.lms_feedback (user_id, module_id, module_title, rating, problem_area, problem, suggestion, device)
  VALUES (v_uid, CASE WHEN v_title IS NULL THEN NULL ELSE _module_id END, v_title, _rating, _problem_area,
          NULLIF(btrim(COALESCE(_problem, '')), ''), btrim(_suggestion), _device)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- ------------------------------------------------------------------ console
CREATE OR REPLACE FUNCTION public.lms_feedback_list(_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_limit integer := LEAST(GREATEST(COALESCE(_limit, 500), 1), 2000);
BEGIN
  IF NOT public._lms_feedback_can_read(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'popupEnabled', COALESCE((SELECT popup_enabled FROM public.lms_feedback_settings WHERE id), false),
    'canToggle', public._can_decide_review(v_uid),
    'total', (SELECT count(*) FROM public.lms_feedback),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', f.id, 'createdAt', f.created_at, 'rating', f.rating, 'problemArea', f.problem_area,
        'problem', f.problem, 'suggestion', f.suggestion, 'device', f.device,
        'moduleId', f.module_id, 'moduleTitle', f.module_title,
        -- Name and email of the signed-in account that sent it (never typed by the participant).
        'name', COALESCE(NULLIF(btrim(b.nama), ''), NULLIF(btrim(p.display_name), ''), u.email),
        'email', u.email) ORDER BY f.created_at DESC)
      FROM (SELECT * FROM public.lms_feedback ORDER BY created_at DESC LIMIT v_limit) f
      LEFT JOIN auth.users u ON u.id = f.user_id
      LEFT JOIN public.profiles p ON p.id = f.user_id
      LEFT JOIN public.participant_biodata b ON b.user_id = f.user_id), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.lms_feedback_set_popup(_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_old boolean;
BEGIN
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _enabled IS NULL THEN RAISE EXCEPTION 'lms_feedback_choice_invalid'; END IF;
  SELECT popup_enabled INTO v_old FROM public.lms_feedback_settings WHERE id FOR UPDATE;
  UPDATE public.lms_feedback_settings SET popup_enabled = _enabled, updated_by = v_uid, updated_at = now() WHERE id;
  IF v_old IS DISTINCT FROM _enabled THEN
    INSERT INTO public.governance_audit_log (event_type, actor_id, subject_id, entity_type, entity_id, before, after)
    VALUES (CASE WHEN _enabled THEN 'lms_feedback_popup_on' ELSE 'lms_feedback_popup_off' END, v_uid, NULL,
            'lms_feedback_settings', NULL, jsonb_build_object('popup_enabled', v_old), jsonb_build_object('popup_enabled', _enabled));
  END IF;
  RETURN _enabled;
END $$;

REVOKE ALL ON FUNCTION public.lms_feedback_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lms_feedback_state() TO authenticated;
REVOKE ALL ON FUNCTION public.lms_feedback_submit(uuid, integer, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lms_feedback_submit(uuid, integer, text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.lms_feedback_list(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lms_feedback_list(integer) TO authenticated;
REVOKE ALL ON FUNCTION public.lms_feedback_set_popup(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lms_feedback_set_popup(boolean) TO authenticated;

COMMIT;

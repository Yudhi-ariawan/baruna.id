-- ============================================================================
-- Saran uji coba: kolom saran tidak wajib (permintaan pemilik proyek 11 Des,
-- CATATAN_PERBAIKAN 2dw)
-- ============================================================================
-- Peserta boleh mengirim hanya penilaian (1-5) tanpa menulis saran, atau menutup
-- popup tanpa mengirim apa pun. Penilaian tetap wajib agar tidak ada kiriman kosong.
--   * lms_feedback.suggestion boleh NULL (teks kosong/spasi disimpan NULL), maks. 2000.
--   * lms_feedback_submit: aturan lain sama dengan 20261211010000.
-- Re-runnable.

BEGIN;

ALTER TABLE public.lms_feedback ALTER COLUMN suggestion DROP NOT NULL;
ALTER TABLE public.lms_feedback DROP CONSTRAINT IF EXISTS lms_feedback_suggestion_check;
ALTER TABLE public.lms_feedback ADD CONSTRAINT lms_feedback_suggestion_check
  CHECK (suggestion IS NULL OR char_length(btrim(suggestion)) BETWEEN 1 AND 2000);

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
  -- Optional since 20261211020000: empty or blank is stored as NULL.
  IF _suggestion IS NOT NULL AND char_length(btrim(_suggestion)) > 2000 THEN RAISE EXCEPTION 'lms_feedback_suggestion_invalid'; END IF;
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
          NULLIF(btrim(COALESCE(_problem, '')), ''), NULLIF(btrim(COALESCE(_suggestion, '')), ''), _device)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.lms_feedback_submit(uuid, integer, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lms_feedback_submit(uuid, integer, text, text, text, text) TO authenticated;

COMMIT;

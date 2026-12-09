-- ============================================================================
-- Batas percobaan kuis akhir modul dari trainer (permintaan pemilik proyek 9 Des;
-- tes bahasa Inggris internal: "kirim sekali")
-- ============================================================================
-- Dulu penilaian selalu mengirim _max_attempts = NULL ke learning_record_quiz_attempt
-- (20261021100000), jadi peserta bisa mengulang tanpa batas dan admin hanya melihat
-- nilai terbaik. Sekarang:
--   * assessment_approach.max_attempts (1-10; kosong/0 = tanpa batas), diisi trainer,
--     ikut draf -> review -> tayang seperti batas waktu (20261209010000);
--   * module_quiz_session_open menolak memulai bila kesempatan sudah habis
--     (quiz_attempts_exhausted), sehingga peserta tidak mengerjakan 50 soal yang lalu
--     ditolak saat dikirim;
--   * module_quiz_status: jumlah percobaan terpakai, batas, status lulus, dan sesi
--     terbuka (bila masih boleh) untuk halaman pembuka kuis.
-- Pencatatan nilai tetap di learning_record_quiz_attempt (advisory lock, menolak
-- percobaan melebihi batas); server mengirim batas dari modul, bukan dari browser.

BEGIN;

CREATE OR REPLACE FUNCTION public._module_quiz_max_attempts(_module_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN COALESCE(m.assessment_approach->>'max_attempts', '') ~ '^\d{1,2}$'
               AND (m.assessment_approach->>'max_attempts')::int BETWEEN 1 AND 10
              THEN (m.assessment_approach->>'max_attempts')::int END
    FROM public.module_registry m
   WHERE m.id = _module_id AND m.current_status = 'published' AND m.visibility = 'public';
$$;

CREATE OR REPLACE FUNCTION public._module_quiz_attempts_used(_uid uuid, _module_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM public.module_quiz_attempts
   WHERE user_id = _uid AND module_code = _module_id::text;
$$;

CREATE OR REPLACE FUNCTION public._module_quiz_passed(_uid uuid, _module_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.self_paced_enrollments s
                  WHERE s.user_id = _uid AND s.code = _module_id::text
                    AND s.completed AND s.completion_source = 'server_quiz');
$$;

-- Halaman pembuka kuis: berapa kesempatan tersisa, dan sesi yang bisa dilanjutkan.
CREATE OR REPLACE FUNCTION public.module_quiz_status(_uid uuid, _module_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions; v_max integer; v_used integer; v_passed boolean;
BEGIN
  v_max := public._module_quiz_max_attempts(_module_id);
  v_used := public._module_quiz_attempts_used(_uid, _module_id);
  v_passed := public._module_quiz_passed(_uid, _module_id);
  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open';
  RETURN jsonb_build_object(
    'attemptsUsed', v_used,
    'maxAttempts', v_max,
    'passed', v_passed,
    'session', CASE WHEN v.id IS NULL OR (v_max IS NOT NULL AND v_used >= v_max AND NOT v_passed) THEN NULL
                    ELSE public._module_quiz_session_state(v) END);
END $$;

-- Sama dengan 20261209010000, ditambah penolakan bila kesempatan habis.
CREATE OR REPLACE FUNCTION public.module_quiz_session_open(_uid uuid, _module_id uuid, _question_count integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions; v_limit integer; v_max integer;
BEGIN
  PERFORM public._module_video_assert_access(_uid, _module_id);
  IF NOT EXISTS (SELECT 1 FROM public.module_registry m WHERE m.id = _module_id
                   AND m.current_status = 'published' AND m.visibility = 'public') THEN
    RAISE EXCEPTION 'module_not_published' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.module_video_quiz_ready(_uid, _module_id) THEN
    RAISE EXCEPTION 'quiz_video_not_done' USING ERRCODE = 'P0001';
  END IF;
  IF _question_count IS NULL OR _question_count NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'quiz_question_count_invalid' USING ERRCODE = '22023';
  END IF;
  v_limit := public._module_quiz_time_limit(_module_id);
  v_max := public._module_quiz_max_attempts(_module_id);

  -- Satu pemanggil per peserta per modul pada satu waktu (klik ganda / dua tab).
  PERFORM pg_advisory_xact_lock(hashtextextended('module_quiz_session:' || _uid::text || ':' || _module_id::text, 0));

  -- Sesi terbuka yang tersisa (batas baru diturunkan trainer) tidak dikembalikan oleh
  -- module_quiz_status dan tidak bisa dinilai (learning_record_quiz_attempt menolak).
  IF v_max IS NOT NULL AND NOT public._module_quiz_passed(_uid, _module_id)
     AND public._module_quiz_attempts_used(_uid, _module_id) >= v_max THEN
    RAISE EXCEPTION 'quiz_attempts_exhausted' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open'
   FOR UPDATE;
  IF FOUND THEN
    IF v.question_count = _question_count AND v.time_limit_minutes IS NOT DISTINCT FROM v_limit THEN
      RETURN public._module_quiz_session_state(v);
    END IF;
    UPDATE public.module_quiz_sessions SET status = 'abandoned', updated_at = now() WHERE id = v.id;
  END IF;

  INSERT INTO public.module_quiz_sessions (user_id, module_id, question_count, time_limit_minutes, deadline_at)
  VALUES (_uid, _module_id, _question_count, v_limit,
          CASE WHEN v_limit IS NULL THEN NULL ELSE now() + make_interval(mins => v_limit) END)
  ON CONFLICT (user_id, module_id) WHERE status = 'open' DO NOTHING;

  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open';
  RETURN public._module_quiz_session_state(v);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public._module_quiz_max_attempts(uuid)',
    'public._module_quiz_attempts_used(uuid, uuid)',
    'public._module_quiz_passed(uuid, uuid)',
    'public.module_quiz_status(uuid, uuid)',
    'public.module_quiz_session_open(uuid, uuid, integer)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;

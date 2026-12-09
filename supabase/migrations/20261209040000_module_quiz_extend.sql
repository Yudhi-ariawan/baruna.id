-- ============================================================================
-- Tambah waktu kuis yang sedang berjalan (persiapan tes bahasa Inggris internal, 9 Des)
-- ============================================================================
-- Masalah (20261209030000): saat Mulai, jam tutup ikut "dikunci" ke deadline_at sesi,
-- jadi admin hanya bisa MEMAJUKAN jam tutup. Bila internet/listrik/server terganggu
-- 15 menit di tengah tes, peserta yang sudah mulai tidak bisa diberi ganti waktu.
-- Perbaikan (PB-ACA-04 Slide 23, Admin/Operator "Kelola Jadwal & Materi"):
--   * deadline_at sesi kini HANYA batas waktu pribadi (mulai + batas waktu trainer;
--     NULL bila tanpa batas). Jam tutup dibaca langsung dari jadwal (tenggat efektif =
--     LEAST(deadline_at, closes_at saat ini), _module_quiz_deadline tidak berubah), jadi
--     jam tutup yang dimundurkan langsung berlaku untuk sesi yang sedang berjalan.
--   * module_quiz_extend: "Tambah waktu X menit" untuk semua yang sedang mengerjakan:
--     batas pribadi sesi terbuka + X menit dan jam tutup + X menit, dalam satu transaksi.
--     _expected_closes_at mencegah klik ganda / dua admin menambah dua kali.
--   * Sesi terbuka yang sudah ada dinormalkan ke aturan baru.

BEGIN;

-- ------------------------------------------------------------- 1. sesi baru
-- Sama dengan 20261209030000, kecuali deadline_at = batas pribadi saja.
CREATE OR REPLACE FUNCTION public.module_quiz_session_open(_uid uuid, _module_id uuid, _question_count integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions; v_limit integer; v_max integer; v_opens timestamptz; v_closes timestamptz;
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
  SELECT s.opens_at, s.closes_at INTO v_opens, v_closes FROM public.module_quiz_schedules s WHERE s.module_id = _module_id;

  PERFORM pg_advisory_xact_lock(hashtextextended('module_quiz_session:' || _uid::text || ':' || _module_id::text, 0));

  IF v_max IS NOT NULL AND NOT public._module_quiz_passed(_uid, _module_id)
     AND public._module_quiz_attempts_used(_uid, _module_id) >= v_max THEN
    RAISE EXCEPTION 'quiz_attempts_exhausted' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open'
   FOR UPDATE;
  IF FOUND THEN
    -- A session already started may be resumed until its (effective) deadline.
    IF v.question_count = _question_count AND v.time_limit_minutes IS NOT DISTINCT FROM v_limit THEN
      RETURN public._module_quiz_session_state(v);
    END IF;
    UPDATE public.module_quiz_sessions SET status = 'abandoned', updated_at = now() WHERE id = v.id;
  END IF;

  -- Only a new attempt is bound to the schedule.
  IF v_opens IS NOT NULL AND now() < v_opens THEN
    RAISE EXCEPTION 'quiz_not_open_yet' USING ERRCODE = 'P0001';
  END IF;
  IF v_closes IS NOT NULL AND now() >= v_closes THEN
    RAISE EXCEPTION 'quiz_closed' USING ERRCODE = 'P0001';
  END IF;

  -- The closing time is NOT copied here: it is read live (_module_quiz_deadline), so
  -- moving it later also gives running sessions more time.
  INSERT INTO public.module_quiz_sessions (user_id, module_id, question_count, time_limit_minutes, deadline_at)
  VALUES (_uid, _module_id, _question_count, v_limit,
          CASE WHEN v_limit IS NULL THEN NULL ELSE now() + make_interval(mins => v_limit) END)
  ON CONFLICT (user_id, module_id) WHERE status = 'open' DO NOTHING;

  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open';
  RETURN public._module_quiz_session_state(v);
END $$;

-- ------------------------------------------------------------- 2. sesi yang sudah ada
-- Sesi terbuka dari aturan lama (jam tutup tersalin ke deadline_at) -> batas pribadi saja.
-- Sesi yang deadline_at-nya sudah diperpanjang belum ada (fungsi tambah waktu baru dibuat di bawah).
UPDATE public.module_quiz_sessions
   SET deadline_at = CASE WHEN time_limit_minutes IS NULL THEN NULL
                          ELSE started_at + make_interval(mins => time_limit_minutes) END,
       updated_at = now()
 WHERE status = 'open';

-- ------------------------------------------------------------- 3. tambah waktu
CREATE OR REPLACE FUNCTION public.module_quiz_extend(
  _uid uuid, _module_id uuid, _minutes integer, _expected_closes_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.module_quiz_schedules; v_count integer; v_step interval;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF _minutes IS NULL OR _minutes NOT BETWEEN 1 AND 180 THEN
    RAISE EXCEPTION 'quiz_extend_minutes_invalid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.module_registry m WHERE m.id = _module_id) THEN
    RAISE EXCEPTION 'module_not_found' USING ERRCODE = 'P0002';
  END IF;
  v_step := make_interval(mins => _minutes);

  -- One extension at a time per module; a stale screen (double click, second admin) is refused.
  PERFORM pg_advisory_xact_lock(hashtextextended('module_quiz_extend:' || _module_id::text, 0));
  SELECT * INTO s FROM public.module_quiz_schedules WHERE module_id = _module_id FOR UPDATE;
  IF s.closes_at IS DISTINCT FROM _expected_closes_at THEN
    RAISE EXCEPTION 'quiz_schedule_stale' USING ERRCODE = 'P0001';
  END IF;

  IF s.closes_at IS NOT NULL THEN
    UPDATE public.module_quiz_schedules
       SET closes_at = closes_at + v_step, updated_by = _uid, updated_at = now()
     WHERE module_id = _module_id;
  END IF;

  -- Personal limits of everyone still working (also a session that just ran out of
  -- time but was not submitted yet: it gets the minutes back).
  UPDATE public.module_quiz_sessions
     SET deadline_at = deadline_at + v_step, updated_at = now()
   WHERE module_id = _module_id AND status = 'open' AND deadline_at IS NOT NULL;
  SELECT count(*)::int INTO v_count FROM public.module_quiz_sessions
   WHERE module_id = _module_id AND status = 'open';

  RETURN jsonb_build_object(
    'openSessions', v_count,
    'schedule', public._module_quiz_schedule_json(_module_id));
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.module_quiz_session_open(uuid, uuid, integer)',
    'public.module_quiz_extend(uuid, uuid, integer, timestamptz)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

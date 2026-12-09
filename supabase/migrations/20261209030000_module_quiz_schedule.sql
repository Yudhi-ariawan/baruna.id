-- ============================================================================
-- Jadwal buka-tutup kuis akhir modul (permintaan pemilik proyek 9 Des; tes bahasa
-- Inggris internal: "tes dibuka 09.00, ditutup 10.30 WIB")
-- ============================================================================
-- PB-ACA-04 (Slide 23), jalur Admin Console / Operator: "Kelola Jadwal & Materi".
-- Jadwal diatur Admin/Operator di Konsol (bukan trainer di formulir modul), jadi bisa
-- diubah tanpa revisi dan review modul.
--   * module_quiz_schedules: satu jadwal per modul (jam buka dan/atau jam tutup).
--     Semua pengguna masuk boleh membaca (peserta melihat jadwalnya); perubahan lewat
--     module_quiz_schedule_set (service role, setelah server memeriksa peran staf).
--   * module_quiz_session_open menolak sebelum jam buka (quiz_not_open_yet) dan
--     sesudah jam tutup (quiz_closed).
--   * Tenggat efektif sesi = yang paling awal dari (mulai + batas waktu) dan jam tutup
--     SAAT INI, sehingga jam tutup yang dimajukan admin berlaku juga untuk sesi berjalan.
--     Penyimpanan jawaban dan penilaian memakai tenggat efektif yang sama.
--   * module_quiz_status ikut mengirim jadwal dan jam server.
--   * module_quiz_session_finish mengirim 'scheduled' agar penilaian mewajibkan sesi
--     untuk modul berjadwal (tab lama tanpa sesi tidak bisa mengirim di luar jadwal).

BEGIN;

-- ------------------------------------------------------------- 1. tabel
CREATE TABLE IF NOT EXISTS public.module_quiz_schedules (
  module_id uuid PRIMARY KEY REFERENCES public.module_registry(id) ON DELETE CASCADE,
  opens_at timestamptz,
  closes_at timestamptz,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT module_quiz_schedules_not_empty CHECK (opens_at IS NOT NULL OR closes_at IS NOT NULL),
  CONSTRAINT module_quiz_schedules_order CHECK (opens_at IS NULL OR closes_at IS NULL OR closes_at > opens_at)
);
ALTER TABLE public.module_quiz_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.module_quiz_schedules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.module_quiz_schedules TO authenticated;
GRANT ALL ON public.module_quiz_schedules TO service_role;
DROP POLICY IF EXISTS module_quiz_schedules_read ON public.module_quiz_schedules;
CREATE POLICY module_quiz_schedules_read ON public.module_quiz_schedules
  FOR SELECT TO authenticated USING (true);

-- Sesi tanpa batas waktu kini boleh punya tenggat (jam tutup jadwal).
ALTER TABLE public.module_quiz_sessions DROP CONSTRAINT IF EXISTS module_quiz_sessions_check;
ALTER TABLE public.module_quiz_sessions DROP CONSTRAINT IF EXISTS module_quiz_sessions_deadline_ok;
ALTER TABLE public.module_quiz_sessions ADD CONSTRAINT module_quiz_sessions_deadline_ok
  CHECK (time_limit_minutes IS NULL OR deadline_at IS NOT NULL);

-- ------------------------------------------------------------- 2. aturan
CREATE OR REPLACE FUNCTION public._module_quiz_closes_at(_module_id uuid)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT closes_at FROM public.module_quiz_schedules WHERE module_id = _module_id;
$$;

-- Tenggat efektif: LEAST mengabaikan NULL (tanpa batas waktu / tanpa jam tutup).
CREATE OR REPLACE FUNCTION public._module_quiz_deadline(_s public.module_quiz_sessions)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT LEAST(_s.deadline_at, public._module_quiz_closes_at(_s.module_id));
$$;

CREATE OR REPLACE FUNCTION public._module_quiz_schedule_json(_module_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('opensAt', s.opens_at, 'closesAt', s.closes_at, 'updatedAt', s.updated_at)
    FROM public.module_quiz_schedules s WHERE s.module_id = _module_id;
$$;

-- Sama dengan 20261209010000, tetapi tenggat yang dikirim adalah tenggat efektif.
CREATE OR REPLACE FUNCTION public._module_quiz_session_state(_s public.module_quiz_sessions)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', _s.id,
    'status', _s.status,
    'questionCount', _s.question_count,
    'timeLimitMinutes', _s.time_limit_minutes,
    'startedAt', _s.started_at,
    'deadlineAt', public._module_quiz_deadline(_s),
    'serverNow', now(),
    'answers', _s.answers,
    'currentIndex', _s.current_index);
$$;

-- Sama dengan 20261209020000, ditambah jadwal dan jam server.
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
    'schedule', public._module_quiz_schedule_json(_module_id),
    'serverNow', now(),
    'session', CASE WHEN v.id IS NULL OR (v_max IS NOT NULL AND v_used >= v_max AND NOT v_passed) THEN NULL
                    ELSE public._module_quiz_session_state(v) END);
END $$;

-- Sama dengan 20261209020000, ditambah jadwal buka-tutup.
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

  INSERT INTO public.module_quiz_sessions (user_id, module_id, question_count, time_limit_minutes, deadline_at)
  VALUES (_uid, _module_id, _question_count, v_limit,
          LEAST(CASE WHEN v_limit IS NULL THEN NULL ELSE now() + make_interval(mins => v_limit) END, v_closes))
  ON CONFLICT (user_id, module_id) WHERE status = 'open' DO NOTHING;

  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open';
  RETURN public._module_quiz_session_state(v);
END $$;

-- Sama dengan 20261209010000, dengan tenggat efektif.
CREATE OR REPLACE FUNCTION public.module_quiz_session_save(
  _uid uuid, _module_id uuid, _index integer, _choice integer, _current_index integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions; v_deadline timestamptz;
BEGIN
  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open'
   FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('saved', false, 'reason', 'no_session'); END IF;
  v_deadline := public._module_quiz_deadline(v);
  IF v_deadline IS NOT NULL AND now() > v_deadline + interval '5 seconds' THEN
    RETURN jsonb_build_object('saved', false, 'reason', 'time_up', 'deadlineAt', v_deadline, 'serverNow', now());
  END IF;
  IF _index IS NOT NULL AND (_index < 0 OR _index >= v.question_count OR _choice IS NULL OR _choice NOT BETWEEN 0 AND 25) THEN
    RAISE EXCEPTION 'quiz_answer_invalid' USING ERRCODE = '22023';
  END IF;

  UPDATE public.module_quiz_sessions
     SET answers = CASE WHEN _index IS NULL THEN answers
                        ELSE answers || jsonb_build_object(_index::text, _choice) END,
         current_index = CASE WHEN _current_index IS NULL THEN current_index
                              ELSE LEAST(GREATEST(_current_index, 0), question_count - 1) END,
         updated_at = now()
   WHERE id = v.id;
  RETURN jsonb_build_object('saved', true, 'deadlineAt', v_deadline, 'serverNow', now());
END $$;

-- Sama dengan 20261209010000, dengan tenggat efektif dan tanda 'scheduled'.
CREATE OR REPLACE FUNCTION public.module_quiz_session_finish(_uid uuid, _module_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions; v_deadline timestamptz; v_scheduled boolean;
BEGIN
  v_scheduled := EXISTS (SELECT 1 FROM public.module_quiz_schedules s WHERE s.module_id = _module_id);
  UPDATE public.module_quiz_sessions
     SET status = 'submitted', submitted_at = now(), updated_at = now()
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open'
  RETURNING * INTO v;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false, 'scheduled', v_scheduled); END IF;
  v_deadline := public._module_quiz_deadline(v);
  RETURN jsonb_build_object(
    'found', true,
    'scheduled', v_scheduled,
    'sessionId', v.id,
    'questionCount', v.question_count,
    'answers', v.answers,
    'timeUp', v_deadline IS NOT NULL AND now() >= v_deadline - interval '15 seconds',
    'late', v_deadline IS NOT NULL AND now() > v_deadline + interval '60 seconds');
END $$;

-- Simpan / hapus jadwal (kedua nilai NULL = hapus). Peran staf diperiksa server
-- (assertAdminAccess: super_admin, admin, operator, approver) sebelum memanggil.
CREATE OR REPLACE FUNCTION public.module_quiz_schedule_set(
  _uid uuid, _module_id uuid, _opens_at timestamptz, _closes_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.module_registry m WHERE m.id = _module_id) THEN
    RAISE EXCEPTION 'module_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF _opens_at IS NULL AND _closes_at IS NULL THEN
    DELETE FROM public.module_quiz_schedules WHERE module_id = _module_id;
    RETURN NULL;
  END IF;
  IF _opens_at IS NOT NULL AND _closes_at IS NOT NULL AND _closes_at <= _opens_at THEN
    RAISE EXCEPTION 'quiz_schedule_order' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.module_quiz_schedules (module_id, opens_at, closes_at, updated_by, updated_at)
  VALUES (_module_id, _opens_at, _closes_at, _uid, now())
  ON CONFLICT (module_id) DO UPDATE
    SET opens_at = EXCLUDED.opens_at, closes_at = EXCLUDED.closes_at,
        updated_by = EXCLUDED.updated_by, updated_at = now();
  RETURN public._module_quiz_schedule_json(_module_id);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public._module_quiz_closes_at(uuid)',
    'public._module_quiz_deadline(public.module_quiz_sessions)',
    'public._module_quiz_schedule_json(uuid)',
    'public._module_quiz_session_state(public.module_quiz_sessions)',
    'public.module_quiz_status(uuid, uuid)',
    'public.module_quiz_session_open(uuid, uuid, integer)',
    'public.module_quiz_session_save(uuid, uuid, integer, integer, integer)',
    'public.module_quiz_session_finish(uuid, uuid)',
    'public.module_quiz_schedule_set(uuid, uuid, timestamptz, timestamptz)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- API Supabase langsung mengenali fungsi baru (pengalaman migrasi 20261209020000).
NOTIFY pgrst, 'reload schema';

COMMIT;

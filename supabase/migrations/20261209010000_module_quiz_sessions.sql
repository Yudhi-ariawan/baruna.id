-- ============================================================================
-- Sesi kuis akhir modul: satu soal per layar, batas waktu, lanjut setelah refresh
-- (permintaan pemilik proyek 9 Des; uji coba tes bahasa Inggris internal kantor)
-- ============================================================================
-- PB-ACA-04 (Slide 23): backend "Buat Assessment Attempt" lalu "Simpan Assessment
-- Submission". Dulu jawaban kuis hanya ada di browser sampai dikirim, sehingga:
--   * refresh / tab tertutup = semua jawaban hilang dan kuis mulai dari awal;
--   * tidak ada batas waktu (waktu di browser saja bisa diulang dengan refresh).
-- Sekarang:
--   * module_quiz_sessions: satu sesi terbuka per peserta per modul (indeks unik
--     parsial). Waktu mulai dan tenggat dicatat server; jawaban disimpan per soal.
--   * Batas waktu dari trainer: assessment_approach.time_limit_minutes (1-300 menit;
--     kosong/0 = tanpa batas), ikut alur draf -> review -> tayang seperti isian lain.
--   * Jawaban yang datang setelah tenggat (+5 detik toleransi jaringan) ditolak.
--   * Selesai (finish) menutup sesi secara atomik: kirim ganda tidak membuat dua nilai.
--     Bila terlambat lebih dari 60 detik, penilaian memakai jawaban yang tersimpan
--     di server, bukan jawaban kiriman browser.
-- Semua fungsi hanya untuk service role (dipanggil server BARUNA setelah sesi masuk
-- diperiksa); peserta hanya bisa MEMBACA sesinya sendiri.

BEGIN;

-- ------------------------------------------------------------- 1. tabel
CREATE TABLE IF NOT EXISTS public.module_quiz_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.module_registry(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'submitted', 'abandoned')),
  question_count integer NOT NULL CHECK (question_count BETWEEN 1 AND 500),
  time_limit_minutes integer CHECK (time_limit_minutes IS NULL OR time_limit_minutes BETWEEN 1 AND 300),
  started_at timestamptz NOT NULL DEFAULT now(),
  deadline_at timestamptz,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
  current_index integer NOT NULL DEFAULT 0 CHECK (current_index >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  CHECK ((time_limit_minutes IS NULL) = (deadline_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS module_quiz_sessions_one_open
  ON public.module_quiz_sessions (user_id, module_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS module_quiz_sessions_module_idx ON public.module_quiz_sessions (module_id);

ALTER TABLE public.module_quiz_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.module_quiz_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.module_quiz_sessions TO authenticated;
GRANT ALL ON public.module_quiz_sessions TO service_role;
-- Peserta hanya membaca miliknya sendiri; tidak ada izin tulis langsung.
DROP POLICY IF EXISTS module_quiz_sessions_own_read ON public.module_quiz_sessions;
CREATE POLICY module_quiz_sessions_own_read ON public.module_quiz_sessions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ------------------------------------------------------------- 2. aturan
-- Batas waktu modul yang sedang tayang: 1-300 menit, selain itu NULL (tanpa batas).
CREATE OR REPLACE FUNCTION public._module_quiz_time_limit(_module_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN COALESCE(m.assessment_approach->>'time_limit_minutes', '') ~ '^\d{1,3}$'
               AND (m.assessment_approach->>'time_limit_minutes')::int BETWEEN 1 AND 300
              THEN (m.assessment_approach->>'time_limit_minutes')::int END
    FROM public.module_registry m
   WHERE m.id = _module_id AND m.current_status = 'published' AND m.visibility = 'public';
$$;

-- Keadaan sesi yang dikirim ke browser (tanpa kunci jawaban; kunci tidak ada di sini).
CREATE OR REPLACE FUNCTION public._module_quiz_session_state(_s public.module_quiz_sessions)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', _s.id,
    'status', _s.status,
    'questionCount', _s.question_count,
    'timeLimitMinutes', _s.time_limit_minutes,
    'startedAt', _s.started_at,
    'deadlineAt', _s.deadline_at,
    'serverNow', now(),
    'answers', _s.answers,
    'currentIndex', _s.current_index);
$$;

-- Sesi terbuka (bila ada) - untuk melanjutkan setelah refresh. Tidak membuat sesi baru.
CREATE OR REPLACE FUNCTION public.module_quiz_session_get(_uid uuid, _module_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions;
BEGIN
  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open';
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN public._module_quiz_session_state(v);
END $$;

-- Mulai (atau lanjutkan) sesi. Idempoten: dua klik / dua tab mendapat sesi yang sama.
-- Sesi lama ditinggalkan bila jumlah soal atau batas waktu modul sudah berubah (revisi).
CREATE OR REPLACE FUNCTION public.module_quiz_session_open(_uid uuid, _module_id uuid, _question_count integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions; v_limit integer;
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

-- Simpan satu jawaban dan posisi soal. Jawaban sesudah tenggat (+5 detik) ditolak.
-- _index/_choice NULL = hanya pindah soal. Penggabungan per soal (||) membuat dua tab
-- tidak saling menghapus jawaban.
CREATE OR REPLACE FUNCTION public.module_quiz_session_save(
  _uid uuid, _module_id uuid, _index integer, _choice integer, _current_index integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions;
BEGIN
  SELECT * INTO v FROM public.module_quiz_sessions
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open'
   FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('saved', false, 'reason', 'no_session'); END IF;
  IF v.deadline_at IS NOT NULL AND now() > v.deadline_at + interval '5 seconds' THEN
    RETURN jsonb_build_object('saved', false, 'reason', 'time_up', 'deadlineAt', v.deadline_at, 'serverNow', now());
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
  RETURN jsonb_build_object('saved', true, 'deadlineAt', v.deadline_at, 'serverNow', now());
END $$;

-- Tutup sesi untuk dinilai (atomik: hanya satu pemanggil yang mendapat found=true).
--   timeUp: waktu habis (atau hampir: 15 detik terakhir) -> soal kosong boleh, dinilai salah;
--   late:   lewat lebih dari 60 detik dari tenggat -> nilai dari jawaban tersimpan saja.
CREATE OR REPLACE FUNCTION public.module_quiz_session_finish(_uid uuid, _module_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.module_quiz_sessions;
BEGIN
  UPDATE public.module_quiz_sessions
     SET status = 'submitted', submitted_at = now(), updated_at = now()
   WHERE user_id = _uid AND module_id = _module_id AND status = 'open'
  RETURNING * INTO v;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  RETURN jsonb_build_object(
    'found', true,
    'sessionId', v.id,
    'questionCount', v.question_count,
    'answers', v.answers,
    'timeUp', v.deadline_at IS NOT NULL AND now() >= v.deadline_at - interval '15 seconds',
    'late', v.deadline_at IS NOT NULL AND now() > v.deadline_at + interval '60 seconds');
END $$;

-- Buka kembali sesi yang baru ditutup bila penilaian gagal dicatat (galat sementara),
-- supaya jawaban peserta tidak hilang. Tidak berlaku bila sudah ada sesi terbuka lain.
CREATE OR REPLACE FUNCTION public.module_quiz_session_reopen(_uid uuid, _session_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.module_quiz_sessions s
     SET status = 'open', submitted_at = NULL, updated_at = now()
   WHERE s.id = _session_id AND s.user_id = _uid AND s.status = 'submitted'
     AND NOT EXISTS (SELECT 1 FROM public.module_quiz_sessions o
                      WHERE o.user_id = s.user_id AND o.module_id = s.module_id AND o.status = 'open');
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public._module_quiz_time_limit(uuid)',
    'public._module_quiz_session_state(public.module_quiz_sessions)',
    'public.module_quiz_session_get(uuid, uuid)',
    'public.module_quiz_session_open(uuid, uuid, integer)',
    'public.module_quiz_session_save(uuid, uuid, integer, integer, integer)',
    'public.module_quiz_session_finish(uuid, uuid)',
    'public.module_quiz_session_reopen(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;

-- ============================================================================
-- Asisten BARUNA (kurikulum 4.1 AI Assistant; CATATAN_PERBAIKAN 2ed)
-- ============================================================================
-- Tanya-jawab dari konten BARUNA yang sudah terbit, dengan sitasi. Penyedia AI diatur
-- lewat pengaturan server (AI_PROVIDER/AI_API_KEY); tanpa itu asisten berjalan dalam
-- mode tanpa AI (daftar sumber dan kutipan). Migrasi ini hanya menyimpan aturan dan log:
--   * ai_assistant_settings: satu baris, enabled + daily_limit (1-200, bawaan 20).
--     Approver/Admin mengubahnya di Konsol Kurasi -> Asisten AI; tercatat di audit.
--   * ai_assistant_logs: satu baris per pertanyaan. Tidak bisa dibaca/ditulis langsung
--     dari browser.
--   * ai_assistant_begin: akun yang login; cek aktif, panjang pertanyaan, dan jatah hari
--     ini (WIB) di bawah kunci per akun (klik ganda / dua tab tidak melewati jatah), lalu
--     mencatat pertanyaan berstatus pending.
--   * ai_assistant_finish: HANYA service role (server), menutup catatan dengan jawaban,
--     sumber, mode, dan alasan; pengguna tidak bisa memalsukan isi log.
--   * ai_assistant_state: jatah untuk halaman asisten.
--   * ai_assistant_admin_list / ai_assistant_admin_set: Approver/Admin (_can_decide_review).
-- Re-runnable.

BEGIN;

CREATE TABLE IF NOT EXISTS public.ai_assistant_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  daily_limit integer NOT NULL DEFAULT 20 CHECK (daily_limit BETWEEN 1 AND 200),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.ai_assistant_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.ai_assistant_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_assistant_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_assistant_settings TO service_role;

CREATE TABLE IF NOT EXISTS public.ai_assistant_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The log outlives a deleted account (usage history), without the person.
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  question text NOT NULL CHECK (char_length(question) BETWEEN 3 AND 500),
  question_masked boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done')),
  mode text CHECK (mode IS NULL OR mode IN ('ai', 'sources')),
  reason text CHECK (reason IS NULL OR reason IN (
    'not_configured', 'no_sources', 'not_found', 'provider_error', 'provider_quota',
    'timeout', 'blocked', 'invalid_citation', 'error')),
  answer text CHECK (answer IS NULL OR char_length(answer) <= 8000),
  sources jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sources) = 'array'),
  provider text CHECK (provider IS NULL OR char_length(provider) <= 40),
  model text CHECK (model IS NULL OR char_length(model) <= 80),
  error_detail text CHECK (error_detail IS NULL OR char_length(error_detail) <= 500),
  latency_ms integer CHECK (latency_ms IS NULL OR latency_ms >= 0),
  input_tokens integer CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens integer CHECK (output_tokens IS NULL OR output_tokens >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS ai_assistant_logs_user_idx ON public.ai_assistant_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_assistant_logs_created_idx ON public.ai_assistant_logs (created_at DESC);
ALTER TABLE public.ai_assistant_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_assistant_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_assistant_logs TO service_role;

-- Start of "today" in WIB, as a timestamptz (the daily limit resets at 00:00 WIB).
CREATE OR REPLACE FUNCTION public._ai_assistant_day_start()
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'
$$;
REVOKE ALL ON FUNCTION public._ai_assistant_day_start() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------ user
CREATE OR REPLACE FUNCTION public.ai_assistant_state()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_enabled boolean; v_limit integer; v_used integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT enabled, daily_limit INTO v_enabled, v_limit FROM public.ai_assistant_settings WHERE id;
  SELECT count(*) INTO v_used FROM public.ai_assistant_logs
   WHERE user_id = v_uid AND created_at >= public._ai_assistant_day_start();
  RETURN jsonb_build_object(
    'enabled', COALESCE(v_enabled, false),
    'dailyLimit', COALESCE(v_limit, 20),
    'usedToday', v_used,
    'remaining', GREATEST(COALESCE(v_limit, 20) - v_used, 0));
END $$;

CREATE OR REPLACE FUNCTION public.ai_assistant_begin(_question text, _masked boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_enabled boolean; v_limit integer; v_used integer; v_id uuid;
        v_q text := btrim(COALESCE(_question, ''));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT enabled, daily_limit INTO v_enabled, v_limit FROM public.ai_assistant_settings WHERE id;
  IF NOT COALESCE(v_enabled, false) THEN RAISE EXCEPTION 'ai_assistant_disabled'; END IF;
  IF char_length(v_q) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'ai_assistant_question_invalid'; END IF;
  -- One question at a time per account (double click, two tabs, two devices).
  PERFORM pg_advisory_xact_lock(hashtext('ai_assistant:' || v_uid::text));
  SELECT count(*) INTO v_used FROM public.ai_assistant_logs
   WHERE user_id = v_uid AND created_at >= public._ai_assistant_day_start();
  IF v_used >= COALESCE(v_limit, 20) THEN RAISE EXCEPTION 'ai_assistant_limit'; END IF;
  INSERT INTO public.ai_assistant_logs (user_id, question, question_masked)
  VALUES (v_uid, v_q, COALESCE(_masked, false))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'dailyLimit', v_limit, 'remaining', GREATEST(v_limit - v_used - 1, 0));
END $$;

-- ------------------------------------------------------------------ server only
CREATE OR REPLACE FUNCTION public.ai_assistant_finish(
  _id uuid, _mode text, _reason text, _answer text, _sources jsonb, _provider text, _model text,
  _error_detail text, _latency_ms integer, _input_tokens integer, _output_tokens integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.ai_assistant_logs
     SET status = 'done', mode = _mode, reason = _reason,
         answer = left(_answer, 8000),
         sources = CASE WHEN jsonb_typeof(_sources) = 'array' THEN _sources ELSE '[]'::jsonb END,
         provider = left(_provider, 40), model = left(_model, 80), error_detail = left(_error_detail, 500),
         latency_ms = GREATEST(_latency_ms, 0), input_tokens = GREATEST(_input_tokens, 0),
         output_tokens = GREATEST(_output_tokens, 0), finished_at = now()
   WHERE id = _id AND status = 'pending';
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.ai_assistant_finish(uuid, text, text, text, jsonb, text, text, text, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_assistant_finish(uuid, text, text, text, jsonb, text, text, text, integer, integer, integer)
  TO service_role;

-- ------------------------------------------------------------------ console
CREATE OR REPLACE FUNCTION public.ai_assistant_admin_list(_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_limit integer := LEAST(GREATEST(COALESCE(_limit, 300), 1), 1000);
BEGIN
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'enabled', COALESCE((SELECT enabled FROM public.ai_assistant_settings WHERE id), false),
    'dailyLimit', COALESCE((SELECT daily_limit FROM public.ai_assistant_settings WHERE id), 20),
    'today', (SELECT count(*) FROM public.ai_assistant_logs WHERE created_at >= public._ai_assistant_day_start()),
    'last7Days', (SELECT count(*) FROM public.ai_assistant_logs WHERE created_at >= public._ai_assistant_day_start() - interval '6 days'),
    'total', (SELECT count(*) FROM public.ai_assistant_logs),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', l.id, 'createdAt', l.created_at, 'status', l.status, 'mode', l.mode, 'reason', l.reason,
        'question', l.question, 'questionMasked', l.question_masked, 'answer', l.answer, 'sources', l.sources,
        'provider', l.provider, 'model', l.model, 'errorDetail', l.error_detail, 'latencyMs', l.latency_ms,
        'inputTokens', l.input_tokens, 'outputTokens', l.output_tokens,
        'name', COALESCE(NULLIF(btrim(b.nama), ''), NULLIF(btrim(p.display_name), ''), u.email),
        'email', u.email) ORDER BY l.created_at DESC)
      FROM (SELECT * FROM public.ai_assistant_logs ORDER BY created_at DESC LIMIT v_limit) l
      LEFT JOIN auth.users u ON u.id = l.user_id
      LEFT JOIN public.profiles p ON p.id = l.user_id
      LEFT JOIN public.participant_biodata b ON b.user_id = l.user_id), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.ai_assistant_admin_set(_enabled boolean, _daily_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_old public.ai_assistant_settings;
BEGIN
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _enabled IS NULL OR _daily_limit IS NULL OR _daily_limit NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'ai_assistant_settings_invalid';
  END IF;
  SELECT * INTO v_old FROM public.ai_assistant_settings WHERE id FOR UPDATE;
  UPDATE public.ai_assistant_settings
     SET enabled = _enabled, daily_limit = _daily_limit, updated_by = v_uid, updated_at = now()
   WHERE id;
  IF v_old.enabled IS DISTINCT FROM _enabled OR v_old.daily_limit IS DISTINCT FROM _daily_limit THEN
    INSERT INTO public.governance_audit_log (event_type, actor_id, subject_id, entity_type, entity_id, before, after)
    VALUES ('ai_assistant_settings_changed', v_uid, NULL, 'ai_assistant_settings', NULL,
            jsonb_build_object('enabled', v_old.enabled, 'daily_limit', v_old.daily_limit),
            jsonb_build_object('enabled', _enabled, 'daily_limit', _daily_limit));
  END IF;
  RETURN jsonb_build_object('enabled', _enabled, 'dailyLimit', _daily_limit);
END $$;

REVOKE ALL ON FUNCTION public.ai_assistant_state() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ai_assistant_begin(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ai_assistant_admin_list(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ai_assistant_admin_set(boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_assistant_state() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_assistant_begin(text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_assistant_admin_list(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_assistant_admin_set(boolean, integer) TO authenticated;

COMMIT;

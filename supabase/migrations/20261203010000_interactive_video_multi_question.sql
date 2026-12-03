-- ============================================================================
-- Video interaktif: beberapa soal per titik kuis (permintaan pemilik proyek, 3 Des 2026)
-- ============================================================================
-- Lanjutan 20261202010000. Satu titik kuis kini boleh berisi 1–10 soal:
--   metadata.video_checkpoints = [{ id, at, questions: [{ id, question, options[], correctAnswer }] }]
-- Bentuk lama (satu soal langsung di titik: { id, at, question, options, correctAnswer })
-- tetap dibaca sebagai satu soal, jadi modul yang sudah ada tidak rusak.
--
-- Aturan:
--   * Peserta harus menjawab SEMUA soal di titik itu dengan benar untuk melanjutkan.
--     Satu saja salah = percobaan salah (aturan mundur/coba lagi seperti sebelumnya),
--     dan percobaan berikutnya mengacak ulang urutan soal dan urutan pilihan.
--   * Server hanya memberi tahu jumlah soal yang salah, bukan soal mana.
--   * Kunci jawaban: module_video_answer_keys.checkpoints = [{ id, q, correctAnswer }]
--     (q = nomor soal di titik itu, mulai 0; baris lama tanpa q dibaca sebagai q = 0).
--   * module_video_answer kini menerima _choices integer[] (satu jawaban per soal,
--     sesuai urutan tampil); fungsi lama dengan _choice integer dihapus.
-- Hanya service_role, sama seperti sebelumnya.

BEGIN;

-- ------------------------------------------------------------- kunci jawaban
CREATE OR REPLACE FUNCTION public.module_registry_extract_video_keys()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cps jsonb := NEW.metadata->'video_checkpoints'; v_has boolean;
BEGIN
  IF v_cps IS NULL OR jsonb_typeof(v_cps) <> 'array' THEN RETURN NEW; END IF;
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_cps) e
     WHERE jsonb_typeof(e) = 'object'
       AND (e ? 'correctAnswer'
            OR (jsonb_typeof(e->'questions') = 'array'
                AND EXISTS (SELECT 1 FROM jsonb_array_elements(e->'questions') q
                             WHERE jsonb_typeof(q) = 'object' AND q ? 'correctAnswer'))))
    INTO v_has;
  IF v_has THEN
    INSERT INTO public.module_video_answer_keys (module_id, checkpoints, updated_at)
    VALUES (NEW.id, (
      SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM (
        -- new shape: one key per question
        SELECT jsonb_build_object('id', e->>'id', 'q', qo - 1, 'correctAnswer', q->'correctAnswer') AS k
          FROM jsonb_array_elements(v_cps) e
          CROSS JOIN LATERAL jsonb_array_elements(e->'questions') WITH ORDINALITY t(q, qo)
         WHERE jsonb_typeof(e) = 'object' AND COALESCE(e->>'id', '') <> ''
           AND jsonb_typeof(e->'questions') = 'array' AND jsonb_typeof(q) = 'object'
        UNION ALL
        -- old shape: the checkpoint itself is the question
        SELECT jsonb_build_object('id', e->>'id', 'q', 0, 'correctAnswer', e->'correctAnswer')
          FROM jsonb_array_elements(v_cps) e
         WHERE jsonb_typeof(e) = 'object' AND COALESCE(e->>'id', '') <> ''
           AND jsonb_typeof(e->'questions') IS DISTINCT FROM 'array' AND e ? 'correctAnswer'
      ) keys), now())
    ON CONFLICT (module_id) DO UPDATE SET checkpoints = EXCLUDED.checkpoints, updated_at = now();
  END IF;
  NEW.metadata := jsonb_set(NEW.metadata, '{video_checkpoints}', (
    SELECT COALESCE(jsonb_agg(
      CASE WHEN jsonb_typeof(e) <> 'object' THEN e
           WHEN jsonb_typeof(e->'questions') = 'array' THEN
             (e - 'correctAnswer' - 'explanation') || jsonb_build_object('questions', (
               SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(q) = 'object' THEN q - 'correctAnswer' - 'explanation' ELSE q END
                                         ORDER BY qo), '[]'::jsonb)
                 FROM jsonb_array_elements(e->'questions') WITH ORDINALITY t(q, qo)))
           ELSE e - 'correctAnswer' - 'explanation' END
      ORDER BY ord), '[]'::jsonb)
      FROM jsonb_array_elements(v_cps) WITH ORDINALITY t(e, ord)));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.module_registry_extract_video_keys() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- rancangan tayang
-- checkpoints = [{ id, at, questions: [{ question, options, correct }] }], urut menurut at.
-- Titik dengan soal tidak sah atau tanpa kunci tidak dipakai (tidak bisa mengunci peserta).
CREATE OR REPLACE FUNCTION public._module_video_config(_module_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_meta jsonb; v_vi jsonb; v_key text; v_duration numeric; v_keys jsonb; v_cps jsonb := '[]'::jsonb;
  v_e jsonb; v_at numeric; v_qs jsonb; v_q jsonb; v_out jsonb; v_ok boolean; v_n integer; v_k text; i integer;
BEGIN
  SELECT m.metadata INTO v_meta FROM public.module_registry m
   WHERE m.id = _module_id AND m.current_status = 'published' AND m.visibility = 'public';
  IF v_meta IS NULL THEN RETURN NULL; END IF;
  v_vi := v_meta->'video_interactive';
  IF v_vi IS NULL OR jsonb_typeof(v_vi) <> 'object' THEN RETURN NULL; END IF;
  v_key := NULLIF(btrim(COALESCE(v_vi->>'video_path', '')), '');
  v_duration := CASE WHEN COALESCE(v_vi->>'duration_seconds', '') ~ '^\d+(\.\d+)?$'
                     THEN (v_vi->>'duration_seconds')::numeric END;
  IF v_key IS NULL OR v_duration IS NULL OR v_duration <= 0 THEN RETURN NULL; END IF;
  SELECT COALESCE(k.checkpoints, '[]'::jsonb) INTO v_keys FROM public.module_video_answer_keys k WHERE k.module_id = _module_id;
  v_keys := COALESCE(v_keys, '[]'::jsonb);

  FOR v_e IN SELECT e FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_meta->'video_checkpoints') = 'array' THEN v_meta->'video_checkpoints' ELSE '[]'::jsonb END) e LOOP
    CONTINUE WHEN jsonb_typeof(v_e) <> 'object' OR COALESCE(v_e->>'id', '') = '' OR COALESCE(v_e->>'at', '') !~ '^\d+(\.\d+)?$';
    v_at := (v_e->>'at')::numeric;
    CONTINUE WHEN v_at <= 0 OR v_at >= v_duration;
    v_qs := CASE WHEN jsonb_typeof(v_e->'questions') = 'array' THEN v_e->'questions'
                 ELSE jsonb_build_array(jsonb_build_object('question', v_e->'question', 'options', v_e->'options')) END;
    v_n := jsonb_array_length(v_qs);
    CONTINUE WHEN v_n < 1 OR v_n > 10;
    v_out := '[]'::jsonb; v_ok := true;
    FOR i IN 0 .. v_n - 1 LOOP
      v_q := v_qs->i;
      SELECT k->>'correctAnswer' INTO v_k FROM jsonb_array_elements(v_keys) k
       WHERE k->>'id' = v_e->>'id' AND COALESCE(NULLIF(k->>'q', ''), '0') = i::text LIMIT 1;
      IF jsonb_typeof(v_q) IS DISTINCT FROM 'object' OR COALESCE(btrim(v_q->>'question'), '') = ''
         OR jsonb_typeof(v_q->'options') IS DISTINCT FROM 'array' OR jsonb_array_length(v_q->'options') NOT BETWEEN 2 AND 6
         OR v_k IS NULL OR v_k !~ '^\d+$' OR v_k::int >= jsonb_array_length(v_q->'options') THEN
        v_ok := false; EXIT;
      END IF;
      v_out := v_out || jsonb_build_array(jsonb_build_object('question', v_q->>'question', 'options', v_q->'options', 'correct', v_k::int));
    END LOOP;
    CONTINUE WHEN NOT v_ok;
    v_cps := v_cps || jsonb_build_array(jsonb_build_object('id', v_e->>'id', 'at', v_at, 'questions', v_out));
  END LOOP;
  SELECT COALESCE(jsonb_agg(c ORDER BY (c->>'at')::numeric), '[]'::jsonb) INTO v_cps FROM jsonb_array_elements(v_cps) c;

  RETURN jsonb_build_object(
    'video_key', v_key,
    'duration', v_duration,
    'on_wrong', CASE WHEN v_vi->>'on_wrong' = 'retry' THEN 'retry' ELSE 'rewind' END,
    'checkpoints', v_cps);
END $$;

-- Keadaan untuk pemutar: kini juga jumlah soal per titik (penanda di video).
CREATE OR REPLACE FUNCTION public._module_video_state(_uid uuid, _module_id uuid, _cfg jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'videoKey', _cfg->>'video_key',
    'duration', (_cfg->>'duration')::numeric,
    'onWrong', _cfg->>'on_wrong',
    'furthest', COALESCE(p.furthest_seconds, 0),
    'resumeAt', COALESCE(p.resume_seconds, 0),
    'completed', p.completed_at IS NOT NULL,
    'completedAt', p.completed_at,
    'checkpoints', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', c->>'id', 'at', (c->>'at')::numeric,
               'questionCount', jsonb_array_length(c->'questions'),
               'passed', s.passed_at IS NOT NULL,
               'wrongAttempts', COALESCE(s.wrong_attempts, 0))
             ORDER BY (c->>'at')::numeric)
        FROM jsonb_array_elements(_cfg->'checkpoints') c
        LEFT JOIN public.module_video_checkpoint_state s
          ON s.user_id = _uid AND s.module_id = _module_id
         AND s.video_key = _cfg->>'video_key' AND s.checkpoint_id = c->>'id'), '[]'::jsonb))
  FROM (SELECT 1) one
  LEFT JOIN public.module_video_progress p
    ON p.user_id = _uid AND p.module_id = _module_id AND p.video_key = _cfg->>'video_key'
$$;

-- ------------------------------------------------------------- soal titik kuis
-- Semua soal di titik itu, urutan soal dan pilihan diacak per peserta dan per percobaan.
CREATE OR REPLACE FUNCTION public.module_video_question(_uid uuid, _module_id uuid, _video_key text, _checkpoint_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cfg jsonb; v_cp jsonb; v_row public.module_video_progress%ROWTYPE;
  v_state public.module_video_checkpoint_state%ROWTYPE; v_attempt integer; v_n integer;
  v_qorder integer[]; v_out jsonb := '[]'::jsonb; v_q jsonb; v_oorder integer[]; d integer;
BEGIN
  PERFORM public._module_video_assert_access(_uid, _module_id);
  v_cfg := public._module_video_config(_module_id);
  IF v_cfg IS NULL THEN RAISE EXCEPTION 'video_not_interactive'; END IF;
  IF _video_key IS DISTINCT FROM v_cfg->>'video_key' THEN RAISE EXCEPTION 'video_changed'; END IF;
  SELECT c INTO v_cp FROM jsonb_array_elements(v_cfg->'checkpoints') c WHERE c->>'id' = _checkpoint_id;
  IF v_cp IS NULL THEN RAISE EXCEPTION 'checkpoint_not_found'; END IF;

  SELECT * INTO v_row FROM public.module_video_progress
   WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key;
  IF v_row.user_id IS NULL OR v_row.furthest_seconds < (v_cp->>'at')::numeric - 1 THEN
    RAISE EXCEPTION 'checkpoint_not_reached';
  END IF;
  SELECT * INTO v_state FROM public.module_video_checkpoint_state
   WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key AND checkpoint_id = _checkpoint_id;
  v_attempt := COALESCE(v_state.wrong_attempts, 0);

  v_n := jsonb_array_length(v_cp->'questions');
  v_qorder := public._module_video_option_order(_uid, _checkpoint_id || ':questions', v_attempt, v_n);
  FOR d IN 1 .. v_n LOOP
    v_q := v_cp->'questions'->v_qorder[d];
    v_oorder := public._module_video_option_order(_uid, _checkpoint_id || ':' || v_qorder[d], v_attempt, jsonb_array_length(v_q->'options'));
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'question', v_q->>'question',
      'options', (SELECT jsonb_agg(v_q->'options'->>v_oorder[o] ORDER BY o) FROM generate_series(1, jsonb_array_length(v_q->'options')) o)));
  END LOOP;

  RETURN jsonb_build_object(
    'checkpointId', _checkpoint_id,
    'at', (v_cp->>'at')::numeric,
    'questions', v_out,
    'attempt', v_attempt,
    'passed', v_state.passed_at IS NOT NULL);
END $$;

-- ------------------------------------------------------------- jawaban
DROP FUNCTION IF EXISTS public.module_video_answer(uuid, uuid, text, text, integer, integer);

-- _choices[d] = pilihan (mulai 0) untuk soal tampil ke-d, sesuai urutan yang dilihat peserta.
CREATE OR REPLACE FUNCTION public.module_video_answer(
  _uid uuid, _module_id uuid, _video_key text, _checkpoint_id text, _attempt integer, _choices integer[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cfg jsonb; v_cp jsonb; v_row public.module_video_progress%ROWTYPE;
  v_state public.module_video_checkpoint_state%ROWTYPE; v_n integer; v_qorder integer[];
  v_q jsonb; v_oorder integer[]; v_choice integer; v_wrong integer := 0; v_correct boolean;
  v_rewind numeric := NULL; d integer;
BEGIN
  PERFORM public._module_video_assert_access(_uid, _module_id);
  v_cfg := public._module_video_config(_module_id);
  IF v_cfg IS NULL THEN RAISE EXCEPTION 'video_not_interactive'; END IF;
  IF _video_key IS DISTINCT FROM v_cfg->>'video_key' THEN RAISE EXCEPTION 'video_changed'; END IF;
  SELECT c INTO v_cp FROM jsonb_array_elements(v_cfg->'checkpoints') c WHERE c->>'id' = _checkpoint_id;
  IF v_cp IS NULL THEN RAISE EXCEPTION 'checkpoint_not_found'; END IF;

  -- One answer at a time per participant per video (two tabs / double click).
  SELECT * INTO v_row FROM public.module_video_progress
   WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key FOR UPDATE;
  IF v_row.user_id IS NULL OR v_row.furthest_seconds < (v_cp->>'at')::numeric - 1 THEN
    RAISE EXCEPTION 'checkpoint_not_reached';
  END IF;

  INSERT INTO public.module_video_checkpoint_state (user_id, module_id, video_key, checkpoint_id)
  VALUES (_uid, _module_id, _video_key, _checkpoint_id)
  ON CONFLICT DO NOTHING;
  SELECT * INTO v_state FROM public.module_video_checkpoint_state
   WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key AND checkpoint_id = _checkpoint_id
   FOR UPDATE;

  v_n := jsonb_array_length(v_cp->'questions');
  IF v_state.passed_at IS NOT NULL THEN
    RETURN jsonb_build_object('correct', true, 'alreadyPassed', true, 'wrongCount', 0, 'total', v_n, 'rewindTo', NULL)
           || jsonb_build_object('state', public._module_video_state(_uid, _module_id, v_cfg));
  END IF;
  IF _attempt IS DISTINCT FROM v_state.wrong_attempts THEN RAISE EXCEPTION 'stale_question'; END IF;
  IF _choices IS NULL OR COALESCE(array_length(_choices, 1), 0) <> v_n THEN RAISE EXCEPTION 'invalid_choice'; END IF;

  v_qorder := public._module_video_option_order(_uid, _checkpoint_id || ':questions', v_state.wrong_attempts, v_n);
  FOR d IN 1 .. v_n LOOP
    v_q := v_cp->'questions'->v_qorder[d];
    v_choice := _choices[d];
    IF v_choice IS NULL OR v_choice < 0 OR v_choice >= jsonb_array_length(v_q->'options') THEN
      RAISE EXCEPTION 'invalid_choice';
    END IF;
    v_oorder := public._module_video_option_order(_uid, _checkpoint_id || ':' || v_qorder[d], v_state.wrong_attempts, jsonb_array_length(v_q->'options'));
    IF v_oorder[v_choice + 1] IS DISTINCT FROM (v_q->>'correct')::int THEN v_wrong := v_wrong + 1; END IF;
  END LOOP;
  v_correct := v_wrong = 0;

  IF v_correct THEN
    UPDATE public.module_video_checkpoint_state SET passed_at = now(), updated_at = now()
     WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key AND checkpoint_id = _checkpoint_id;
    UPDATE public.module_video_progress
       SET resume_seconds = GREATEST(resume_seconds, (v_cp->>'at')::numeric), updated_at = now()
     WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key;
    PERFORM public._module_video_mark_complete(_uid, _module_id, v_cfg);
  ELSE
    UPDATE public.module_video_checkpoint_state SET wrong_attempts = wrong_attempts + 1, updated_at = now()
     WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key AND checkpoint_id = _checkpoint_id;
    IF v_cfg->>'on_wrong' = 'rewind' THEN
      SELECT COALESCE(max((c->>'at')::numeric), 0) INTO v_rewind
        FROM jsonb_array_elements(v_cfg->'checkpoints') c
       WHERE (c->>'at')::numeric < (v_cp->>'at')::numeric;
      UPDATE public.module_video_progress
         SET furthest_seconds = v_rewind, resume_seconds = v_rewind, last_seen_at = now(), updated_at = now()
       WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key;
    END IF;
  END IF;

  RETURN jsonb_build_object('correct', v_correct, 'alreadyPassed', false, 'wrongCount', v_wrong, 'total', v_n, 'rewindTo', v_rewind)
         || jsonb_build_object('state', public._module_video_state(_uid, _module_id, v_cfg));
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public._module_video_config(uuid)',
    'public._module_video_state(uuid, uuid, jsonb)',
    'public.module_video_question(uuid, uuid, text, text)',
    'public.module_video_answer(uuid, uuid, text, text, integer, integer[])'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;

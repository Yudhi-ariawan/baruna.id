-- ============================================================================
-- Video interaktif modul: tidak bisa dipercepat/dilompati, kuis sela wajib benar,
-- progres di server (permintaan trainer, 2 Des 2026). Sekaligus menyamakan batas
-- unggah video ke 50 MB.
-- ============================================================================
-- 1. Batas unggah. Diuji 2 Des pada proyek intern-update: 45 MB diterima, 60 MB
--    ditolak "The object exceeded the maximum allowed size" (batas global proyek
--    50 MB), padahal bucket module-attachments dan formulir menulis 100 MB.
--    Bucket dan pemeriksa lampiran disamakan ke 52428800 byte. Bucket juga
--    menerima subtitle WebVTT (text/vtt).
--
-- 2. Rancangan video interaktif (ditulis trainer lewat formulir Submit Module,
--    ikut alur review, lalu tersalin ke module_registry.metadata saat disetujui):
--      metadata.video_interactive = { video_path, duration_seconds,
--                                     on_wrong: 'rewind' | 'retry',
--                                     subtitles: [{ lang, label, path, bucket }] }
--      metadata.video_checkpoints = [{ id, at, question, options[], correctAnswer }]
--    Pemicu memindahkan correctAnswer ke module_video_answer_keys (hanya service
--    role), sama seperti kunci kuis akhir (20261015020000). Ke browser hanya
--    terkirim menit titik kuis; soal baru dikirim saat peserta sampai di titiknya.
--
-- 3. Progres per peserta per berkas video (video_key = path berkas; video diganti
--    = progres baru):
--      module_video_progress          : posisi terjauh yang diakui server, posisi
--                                       lanjut, waktu laporan terakhir, selesai.
--      module_video_checkpoint_state  : jumlah salah dan waktu lulus per titik.
--    Kuis yang sudah dijawab benar tersimpan permanen dan tidak ditanyakan lagi.
--
-- 4. Aturan server (pengaman sebenarnya; pemutar di browser hanya kenyamanan):
--    * Posisi terjauh hanya boleh maju sebanyak waktu nyata sejak laporan
--      terakhir (+2 detik toleransi, jeda dihitung paling lama 120 detik), jadi
--      mempercepat atau melompat tidak diakui.
--    * Posisi terjauh tidak bisa melewati titik kuis yang belum dijawab benar.
--    * Pilihan jawaban diacak per peserta dan per percobaan (md5 dari id peserta,
--      titik, nomor percobaan); salah = percobaan baru dengan urutan baru.
--      on_wrong 'rewind': posisi kembali ke titik kuis sebelumnya (atau awal).
--    * Selesai = semua titik lulus dan posisi terjauh >= durasi - 2 detik.
--    * Kuis akhir modul baru bisa dinilai setelah video selesai
--      (module_video_quiz_ready, dipanggil gradePublishedModuleQuiz).
--    Semua fungsi hanya untuk service_role; server function mengirim id pengguna
--    dari sesi (pola learning_record_quiz_attempt).

BEGIN;

-- ------------------------------------------------------------- 1. batas unggah
UPDATE storage.buckets
   SET file_size_limit = 52428800,
       allowed_mime_types = (
         SELECT array_agg(DISTINCT m ORDER BY m)
           FROM unnest(COALESCE(allowed_mime_types, '{}'::text[]) || ARRAY['text/vtt']) AS m)
 WHERE id = 'module-attachments';

-- Sama dengan assertModuleAttachments (module-submission-validation.ts), ditambah
-- berkas video interaktif dan subtitle harus milik pengunggah sendiri.
CREATE OR REPLACE FUNCTION public._assert_module_attachments(_payload jsonb, _uid uuid, _submit boolean)
RETURNS void LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_list jsonb; v_item jsonb; v_label text; v_path text; v_bucket text; v_size numeric;
  v_prefix text := 'users/' || _uid::text || '/';
BEGIN
  v_list := CASE
    WHEN jsonb_typeof(_payload->'attachments') = 'array' AND jsonb_array_length(_payload->'attachments') > 0 THEN _payload->'attachments'
    WHEN jsonb_typeof(_payload->'documents') = 'array' AND jsonb_array_length(_payload->'documents') > 0 THEN _payload->'documents'
    WHEN jsonb_typeof(_payload->'metadata'->'attached_resources') = 'array' THEN _payload->'metadata'->'attached_resources'
    ELSE '[]'::jsonb END;

  FOR v_item IN SELECT e FROM jsonb_array_elements(v_list) e WHERE jsonb_typeof(e) = 'object' LOOP
    v_label := COALESCE(v_item->>'fileName', v_item->>'name', v_item->>'type', 'lampiran');
    v_path := btrim(COALESCE(v_item->>'path', ''));
    v_size := CASE WHEN COALESCE(v_item->>'fileSize', v_item->>'size', '') ~ '^\d+(\.\d+)?$'
                   THEN COALESCE(v_item->>'fileSize', v_item->>'size')::numeric ELSE 0 END;
    IF v_size > 52428800 THEN RAISE EXCEPTION 'attachment_too_large: %', v_label; END IF;
    IF v_path = '' THEN
      IF _submit THEN RAISE EXCEPTION 'attachment_not_uploaded: %', v_label; END IF;
      CONTINUE;
    END IF;
    CONTINUE WHEN v_path ~* '^https?://';
    v_bucket := COALESCE(NULLIF(v_item->>'bucket', ''), 'module-attachments');
    IF v_bucket NOT IN ('module-attachments', 'expert-applications')
       OR left(v_path, char_length(v_prefix)) <> v_prefix
       OR position('..' IN v_path) > 0 THEN
      RAISE EXCEPTION 'attachment_not_owned: %', v_label;
    END IF;
  END LOOP;

  -- Video interaktif: berkas video dan subtitle hanya dari folder pengunggah.
  v_path := btrim(COALESCE(_payload->'metadata'->'video_interactive'->>'video_path', ''));
  IF v_path <> '' AND (left(v_path, char_length(v_prefix)) <> v_prefix OR position('..' IN v_path) > 0) THEN
    RAISE EXCEPTION 'attachment_not_owned: %', 'video interaktif';
  END IF;
  IF jsonb_typeof(_payload->'metadata'->'video_interactive'->'subtitles') = 'array' THEN
    FOR v_item IN SELECT e FROM jsonb_array_elements(_payload->'metadata'->'video_interactive'->'subtitles') e LOOP
      v_path := btrim(COALESCE(v_item->>'path', ''));
      IF v_path = '' OR left(v_path, char_length(v_prefix)) <> v_prefix OR position('..' IN v_path) > 0 THEN
        RAISE EXCEPTION 'attachment_not_owned: %', COALESCE(v_item->>'label', 'subtitle');
      END IF;
    END LOOP;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public._assert_module_attachments(jsonb, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------- 2. kunci jawaban kuis sela
-- Tanpa foreign key: pemicu BEFORE INSERT menulis kunci sebelum baris modul ada
-- (pola module_quiz_answer_keys); pembersihan lewat pemicu AFTER DELETE.
CREATE TABLE IF NOT EXISTS public.module_video_answer_keys (
  module_id uuid PRIMARY KEY,
  checkpoints jsonb NOT NULL,             -- [{ id, correctAnswer }]
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.module_video_answer_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.module_video_answer_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.module_video_answer_keys TO service_role;

CREATE OR REPLACE FUNCTION public.module_registry_extract_video_keys()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cps jsonb := NEW.metadata->'video_checkpoints';
BEGIN
  IF v_cps IS NULL OR jsonb_typeof(v_cps) <> 'array' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_cps) e
              WHERE jsonb_typeof(e) = 'object' AND e ? 'correctAnswer') THEN
    INSERT INTO public.module_video_answer_keys (module_id, checkpoints, updated_at)
    VALUES (NEW.id,
            (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', e->>'id', 'correctAnswer', e->'correctAnswer')), '[]'::jsonb)
               FROM jsonb_array_elements(v_cps) e
              WHERE jsonb_typeof(e) = 'object' AND COALESCE(e->>'id', '') <> ''),
            now())
    ON CONFLICT (module_id) DO UPDATE SET checkpoints = EXCLUDED.checkpoints, updated_at = now();
  END IF;
  NEW.metadata := jsonb_set(NEW.metadata, '{video_checkpoints}', (
    SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(e) = 'object' THEN e - 'correctAnswer' - 'explanation' ELSE e END
                              ORDER BY ord), '[]'::jsonb)
      FROM jsonb_array_elements(v_cps) WITH ORDINALITY t(e, ord)));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.module_registry_extract_video_keys() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_mr_extract_video_keys ON public.module_registry;
CREATE TRIGGER trg_mr_extract_video_keys
  BEFORE INSERT OR UPDATE ON public.module_registry
  FOR EACH ROW EXECUTE FUNCTION public.module_registry_extract_video_keys();

CREATE OR REPLACE FUNCTION public.module_registry_drop_video_keys()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.module_video_answer_keys WHERE module_id = OLD.id;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.module_registry_drop_video_keys() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_mr_drop_video_keys ON public.module_registry;
CREATE TRIGGER trg_mr_drop_video_keys
  AFTER DELETE ON public.module_registry
  FOR EACH ROW EXECUTE FUNCTION public.module_registry_drop_video_keys();

-- Salinan Knowledge Hub bertipe modul tidak membawa rancangan video interaktif
-- (definisi lain sama dengan 20261021010000).
CREATE OR REPLACE FUNCTION public._kr_module_public_metadata(_m jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT (COALESCE(_m, '{}'::jsonb)
            - 'attached_resources' - 'documents' - 'video_url' - 'quiz_questions'
            - 'video_checkpoints' - 'video_interactive'
            - 'file' - 'filePath' - 'uploadedFilePath' - 'externalUrl')
         || CASE WHEN jsonb_typeof(_m -> 'attached_resources') = 'array' THEN
              jsonb_build_object('attached_resources', (
                SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                         'name',     CASE WHEN e ->> 'name'     ~* '^https?://' THEN NULL ELSE e -> 'name' END,
                         'fileName', CASE WHEN e ->> 'fileName' ~* '^https?://' THEN NULL ELSE e -> 'fileName' END,
                         'type',     e -> 'type',
                         'category', e -> 'category',
                         'fileType', e -> 'fileType',
                         'fileSize', e -> 'fileSize',
                         'size',     e -> 'size'))), '[]'::jsonb)
                  FROM jsonb_array_elements(_m -> 'attached_resources') AS e
                 WHERE jsonb_typeof(e) = 'object'))
            ELSE '{}'::jsonb END
$$;
UPDATE public.knowledge_resources
   SET metadata = public._kr_module_public_metadata(metadata)
 WHERE resource_type::text = 'module'
   AND (metadata ? 'video_checkpoints' OR metadata ? 'video_interactive');

-- ------------------------------------------------------------- 3. progres
CREATE TABLE IF NOT EXISTS public.module_video_progress (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES public.module_registry(id) ON DELETE CASCADE,
  video_key text NOT NULL,
  furthest_seconds numeric NOT NULL DEFAULT 0 CHECK (furthest_seconds >= 0),
  resume_seconds numeric NOT NULL DEFAULT 0 CHECK (resume_seconds >= 0),
  last_seen_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, module_id, video_key)
);
CREATE TABLE IF NOT EXISTS public.module_video_checkpoint_state (
  user_id uuid NOT NULL,
  module_id uuid NOT NULL,
  video_key text NOT NULL,
  checkpoint_id text NOT NULL,
  wrong_attempts integer NOT NULL DEFAULT 0 CHECK (wrong_attempts >= 0),
  passed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, module_id, video_key, checkpoint_id),
  FOREIGN KEY (user_id, module_id, video_key)
    REFERENCES public.module_video_progress(user_id, module_id, video_key) ON DELETE CASCADE
);
ALTER TABLE public.module_video_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_video_checkpoint_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.module_video_progress FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.module_video_checkpoint_state FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.module_video_progress TO authenticated;
GRANT SELECT ON public.module_video_checkpoint_state TO authenticated;
GRANT ALL ON public.module_video_progress TO service_role;
GRANT ALL ON public.module_video_checkpoint_state TO service_role;

-- Peserta hanya membaca miliknya sendiri; laporan admin lewat service role.
-- Tidak ada izin tulis langsung: semua perubahan lewat fungsi di bawah.
DROP POLICY IF EXISTS module_video_progress_read ON public.module_video_progress;
CREATE POLICY module_video_progress_read ON public.module_video_progress
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS module_video_checkpoint_state_read ON public.module_video_checkpoint_state;
CREATE POLICY module_video_checkpoint_state_read ON public.module_video_checkpoint_state
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- ------------------------------------------------------------- 4. aturan
-- Rancangan video modul yang sedang tayang. Titik kuis tanpa kunci jawaban tidak
-- dipakai (tidak mungkin dijawab), jadi tidak bisa mengunci peserta.
CREATE OR REPLACE FUNCTION public._module_video_config(_module_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_meta jsonb; v_vi jsonb; v_key text; v_duration numeric; v_keys jsonb; v_cps jsonb;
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

  SELECT k.checkpoints INTO v_keys FROM public.module_video_answer_keys k WHERE k.module_id = _module_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', e->>'id',
           'at', (e->>'at')::numeric,
           'question', e->>'question',
           'options', e->'options',
           'correct', (SELECT (k->>'correctAnswer')::int FROM jsonb_array_elements(COALESCE(v_keys, '[]'::jsonb)) k
                        WHERE k->>'id' = e->>'id' AND COALESCE(k->>'correctAnswer', '') ~ '^\d+$' LIMIT 1))
           ORDER BY (e->>'at')::numeric), '[]'::jsonb)
    INTO v_cps
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_meta->'video_checkpoints') = 'array'
                                   THEN v_meta->'video_checkpoints' ELSE '[]'::jsonb END) e
   WHERE jsonb_typeof(e) = 'object'
     AND COALESCE(e->>'id', '') <> ''
     AND COALESCE(e->>'at', '') ~ '^\d+(\.\d+)?$'
     AND (e->>'at')::numeric > 0 AND (e->>'at')::numeric < v_duration
     AND COALESCE(btrim(e->>'question'), '') <> ''
     AND jsonb_typeof(e->'options') = 'array' AND jsonb_array_length(e->'options') BETWEEN 2 AND 6
     AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(v_keys, '[]'::jsonb)) k
                  WHERE k->>'id' = e->>'id' AND COALESCE(k->>'correctAnswer', '') ~ '^\d+$'
                    AND (k->>'correctAnswer')::int < jsonb_array_length(e->'options'));

  RETURN jsonb_build_object(
    'video_key', v_key,
    'duration', v_duration,
    'on_wrong', CASE WHEN v_vi->>'on_wrong' = 'retry' THEN 'retry' ELSE 'rewind' END,
    'checkpoints', v_cps);
END $$;

CREATE OR REPLACE FUNCTION public._module_video_assert_access(_uid uuid, _module_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _uid IS NULL OR NOT public.can_access_module_content(_uid, _module_id) THEN
    RAISE EXCEPTION 'module_access_denied' USING ERRCODE = '42501';
  END IF;
END $$;

-- Keadaan yang dikirim ke pemutar (tanpa soal dan tanpa kunci).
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

-- Titik kuis pertama yang belum lulus (batas maju posisi terjauh).
CREATE OR REPLACE FUNCTION public._module_video_next_gate(_uid uuid, _module_id uuid, _cfg jsonb)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT min((c->>'at')::numeric)
    FROM jsonb_array_elements(_cfg->'checkpoints') c
   WHERE NOT EXISTS (
     SELECT 1 FROM public.module_video_checkpoint_state s
      WHERE s.user_id = _uid AND s.module_id = _module_id AND s.video_key = _cfg->>'video_key'
        AND s.checkpoint_id = c->>'id' AND s.passed_at IS NOT NULL)
$$;

CREATE OR REPLACE FUNCTION public._module_video_mark_complete(_uid uuid, _module_id uuid, _cfg jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.module_video_progress p
     SET completed_at = now(), updated_at = now()
   WHERE p.user_id = _uid AND p.module_id = _module_id AND p.video_key = _cfg->>'video_key'
     AND p.completed_at IS NULL
     AND p.furthest_seconds >= (_cfg->>'duration')::numeric - 2
     AND public._module_video_next_gate(_uid, _module_id, _cfg) IS NULL
$$;

-- Membuka pemutar: memulai sesi baru (jeda sejak kunjungan lalu tidak diakui).
CREATE OR REPLACE FUNCTION public.module_video_session(_uid uuid, _module_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cfg jsonb;
BEGIN
  PERFORM public._module_video_assert_access(_uid, _module_id);
  v_cfg := public._module_video_config(_module_id);
  IF v_cfg IS NULL THEN RETURN jsonb_build_object('enabled', false); END IF;
  INSERT INTO public.module_video_progress (user_id, module_id, video_key, last_seen_at)
  VALUES (_uid, _module_id, v_cfg->>'video_key', now())
  ON CONFLICT (user_id, module_id, video_key) DO UPDATE SET last_seen_at = now(), updated_at = now();
  RETURN jsonb_build_object('enabled', true) || public._module_video_state(_uid, _module_id, v_cfg);
END $$;

-- Laporan posisi berkala (sekitar tiap 10 detik, saat jeda, dan saat halaman ditutup).
CREATE OR REPLACE FUNCTION public.module_video_heartbeat(_uid uuid, _module_id uuid, _video_key text, _position numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cfg jsonb; v_row public.module_video_progress%ROWTYPE;
  v_pos numeric; v_elapsed numeric; v_cap numeric; v_new numeric; v_duration numeric;
BEGIN
  PERFORM public._module_video_assert_access(_uid, _module_id);
  v_cfg := public._module_video_config(_module_id);
  IF v_cfg IS NULL THEN RAISE EXCEPTION 'video_not_interactive'; END IF;
  IF _video_key IS DISTINCT FROM v_cfg->>'video_key' THEN RAISE EXCEPTION 'video_changed'; END IF;
  v_duration := (v_cfg->>'duration')::numeric;
  v_pos := LEAST(GREATEST(COALESCE(_position, 0), 0), v_duration);

  INSERT INTO public.module_video_progress (user_id, module_id, video_key, last_seen_at)
  VALUES (_uid, _module_id, _video_key, now())
  ON CONFLICT (user_id, module_id, video_key) DO NOTHING;
  SELECT * INTO v_row FROM public.module_video_progress
   WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key FOR UPDATE;

  v_elapsed := LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - COALESCE(v_row.last_seen_at, now()))), 0), 120);
  v_cap := LEAST(COALESCE(public._module_video_next_gate(_uid, _module_id, v_cfg), v_duration), v_duration);
  v_new := GREATEST(v_row.furthest_seconds, LEAST(v_pos, v_row.furthest_seconds + v_elapsed + 2, v_cap));

  UPDATE public.module_video_progress
     SET furthest_seconds = v_new,
         resume_seconds = LEAST(v_pos, v_new),
         last_seen_at = now(), updated_at = now()
   WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key;
  PERFORM public._module_video_mark_complete(_uid, _module_id, v_cfg);
  RETURN jsonb_build_object('enabled', true) || public._module_video_state(_uid, _module_id, v_cfg);
END $$;

-- Urutan pilihan untuk peserta ini pada percobaan ini: display[i] = indeks asli.
CREATE OR REPLACE FUNCTION public._module_video_option_order(_uid uuid, _checkpoint_id text, _attempt integer, _n integer)
RETURNS integer[] LANGUAGE sql IMMUTABLE AS $$
  SELECT array_agg(i ORDER BY md5(_uid::text || ':' || _checkpoint_id || ':' || _attempt::text || ':' || i::text), i)
    FROM generate_series(0, _n - 1) i
$$;

-- Soal titik kuis, hanya bila peserta sudah sampai di titik itu.
CREATE OR REPLACE FUNCTION public.module_video_question(_uid uuid, _module_id uuid, _video_key text, _checkpoint_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cfg jsonb; v_cp jsonb; v_row public.module_video_progress%ROWTYPE;
  v_state public.module_video_checkpoint_state%ROWTYPE; v_order integer[]; v_n integer;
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

  v_n := jsonb_array_length(v_cp->'options');
  v_order := public._module_video_option_order(_uid, _checkpoint_id, COALESCE(v_state.wrong_attempts, 0), v_n);
  RETURN jsonb_build_object(
    'checkpointId', _checkpoint_id,
    'at', (v_cp->>'at')::numeric,
    'question', v_cp->>'question',
    'options', (SELECT jsonb_agg(v_cp->'options'->>v_order[d] ORDER BY d) FROM generate_series(1, v_n) d),
    'attempt', COALESCE(v_state.wrong_attempts, 0),
    'passed', v_state.passed_at IS NOT NULL);
END $$;

-- Jawaban peserta (_choice = nomor pilihan sesuai urutan yang ia lihat, mulai 0).
CREATE OR REPLACE FUNCTION public.module_video_answer(
  _uid uuid, _module_id uuid, _video_key text, _checkpoint_id text, _attempt integer, _choice integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cfg jsonb; v_cp jsonb; v_row public.module_video_progress%ROWTYPE;
  v_state public.module_video_checkpoint_state%ROWTYPE; v_order integer[]; v_n integer;
  v_correct boolean; v_rewind numeric := NULL;
BEGIN
  PERFORM public._module_video_assert_access(_uid, _module_id);
  v_cfg := public._module_video_config(_module_id);
  IF v_cfg IS NULL THEN RAISE EXCEPTION 'video_not_interactive'; END IF;
  IF _video_key IS DISTINCT FROM v_cfg->>'video_key' THEN RAISE EXCEPTION 'video_changed'; END IF;
  SELECT c INTO v_cp FROM jsonb_array_elements(v_cfg->'checkpoints') c WHERE c->>'id' = _checkpoint_id;
  IF v_cp IS NULL THEN RAISE EXCEPTION 'checkpoint_not_found'; END IF;

  -- Satu jawaban diproses pada satu waktu per peserta per video (dua tab / klik ganda).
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

  IF v_state.passed_at IS NOT NULL THEN
    RETURN jsonb_build_object('correct', true, 'alreadyPassed', true, 'rewindTo', NULL)
           || jsonb_build_object('state', public._module_video_state(_uid, _module_id, v_cfg));
  END IF;
  IF _attempt IS DISTINCT FROM v_state.wrong_attempts THEN RAISE EXCEPTION 'stale_question'; END IF;
  v_n := jsonb_array_length(v_cp->'options');
  IF _choice IS NULL OR _choice < 0 OR _choice >= v_n THEN RAISE EXCEPTION 'invalid_choice'; END IF;

  v_order := public._module_video_option_order(_uid, _checkpoint_id, v_state.wrong_attempts, v_n);
  v_correct := v_order[_choice + 1] = (v_cp->>'correct')::int;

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
      -- Kembali ke titik kuis sebelumnya (yang sudah lulus) atau ke awal video.
      SELECT COALESCE(max((c->>'at')::numeric), 0) INTO v_rewind
        FROM jsonb_array_elements(v_cfg->'checkpoints') c
       WHERE (c->>'at')::numeric < (v_cp->>'at')::numeric;
      UPDATE public.module_video_progress
         SET furthest_seconds = v_rewind, resume_seconds = v_rewind, last_seen_at = now(), updated_at = now()
       WHERE user_id = _uid AND module_id = _module_id AND video_key = _video_key;
    END IF;
  END IF;

  RETURN jsonb_build_object('correct', v_correct, 'alreadyPassed', false, 'rewindTo', v_rewind)
         || jsonb_build_object('state', public._module_video_state(_uid, _module_id, v_cfg));
END $$;

-- Kuis akhir boleh dinilai? Ya bila modul tanpa video interaktif, video sudah
-- selesai, atau pemanggil adalah penulis/pemutus (pratinjau, nilainya tidak dicatat).
CREATE OR REPLACE FUNCTION public.module_video_quiz_ready(_uid uuid, _module_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cfg jsonb;
BEGIN
  v_cfg := public._module_video_config(_module_id);
  IF v_cfg IS NULL THEN RETURN true; END IF;
  IF public._can_decide_review(_uid) OR EXISTS (
       SELECT 1 FROM public.module_registry m
        WHERE m.id = _module_id
          AND (m.original_contributor_id = _uid
               OR EXISTS (SELECT 1 FROM public.experts e
                           WHERE e.id = m.author_expert_id AND e.original_contributor_id = _uid))) THEN
    RETURN true;
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.module_video_progress p
                  WHERE p.user_id = _uid AND p.module_id = _module_id
                    AND p.video_key = v_cfg->>'video_key' AND p.completed_at IS NOT NULL);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public._module_video_config(uuid)',
    'public._module_video_assert_access(uuid, uuid)',
    'public._module_video_state(uuid, uuid, jsonb)',
    'public._module_video_next_gate(uuid, uuid, jsonb)',
    'public._module_video_mark_complete(uuid, uuid, jsonb)',
    'public._module_video_option_order(uuid, text, integer, integer)',
    'public.module_video_session(uuid, uuid)',
    'public.module_video_heartbeat(uuid, uuid, text, numeric)',
    'public.module_video_question(uuid, uuid, text, text)',
    'public.module_video_answer(uuid, uuid, text, text, integer, integer)',
    'public.module_video_quiz_ready(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

COMMIT;

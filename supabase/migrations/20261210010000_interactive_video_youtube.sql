-- ============================================================================
-- Video interaktif (kuis sela) dari YouTube (permintaan pemilik proyek, 10 Des)
-- ============================================================================
-- Sebelumnya video interaktif hanya untuk berkas yang diunggah ke BARUNA (memakai
-- kuota egress Supabase). Kini trainer juga bisa memakai video YouTube (disarankan
-- "Unlisted"): pemutar BARUNA mengendalikan YouTube lewat YouTube IFrame Player API
-- (jeda di titik kuis, tidak bisa melompat maju, kecepatan 1x).
--   * metadata.video_interactive.video_path = 'youtube:<id 11 karakter>'.
--   * Aturan database lain (module_video_session/heartbeat/question/answer/quiz_ready,
--     kunci jawaban, pengakuan tontonan berdasarkan waktu nyata) tidak berubah: semuanya
--     memakai video_key apa adanya.
--   * Hanya _assert_module_attachments yang diubah: 'youtube:<id>' bukan berkas, jadi
--     tidak diperiksa folder pengunggahnya. Bentuk lain tetap wajib berkas milik sendiri.
-- Selain itu sama dengan 20261202010000.

BEGIN;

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

  -- Video interaktif: berkas video dan subtitle hanya dari folder pengunggah, atau
  -- video YouTube ('youtube:<id>', tanpa subtitle unggahan; YouTube punya subtitle sendiri).
  v_path := btrim(COALESCE(_payload->'metadata'->'video_interactive'->>'video_path', ''));
  IF v_path ~ '^youtube:[A-Za-z0-9_-]{11}$' THEN
    IF jsonb_typeof(_payload->'metadata'->'video_interactive'->'subtitles') = 'array'
       AND jsonb_array_length(_payload->'metadata'->'video_interactive'->'subtitles') > 0 THEN
      RAISE EXCEPTION 'attachment_not_owned: %', 'subtitle video YouTube';
    END IF;
    RETURN;
  END IF;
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

NOTIFY pgrst, 'reload schema';

COMMIT;

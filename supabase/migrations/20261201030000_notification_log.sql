-- Notifikasi 3.2 hari 1: catatan pengiriman notifikasi (notification_log) dengan
-- status terkirim/gagal (kurikulum 3.2 "Notification Log, Delivery/Error Status";
-- CATATAN_PERBAIKAN 2co; rancangan di dokumen/output/bulan-3/RANCANGAN_NOTIFIKASI.md).
--
-- Notifikasi lonceng tetap disusun saat dibaca dari data pengajuan/keputusan
-- (notifications.functions.ts), jadi tidak perlu disimpan. Tabel ini untuk saluran
-- yang benar-benar MENGIRIM keluar (email mulai hari 2): setiap kiriman satu baris,
-- dengan status, jumlah percobaan, dan pesan error terakhir.
--
--   queued  -> menunggu dikirim (juga sesudah gagal sementara, dengan jeda percobaan)
--   sending -> sedang dikirim oleh satu pekerja (diklaim dengan token)
--   sent    -> terkirim (sent_at, provider_message_id)
--   failed  -> gagal permanen (percobaan habis atau error permanen)
--   skipped -> tidak dikirim dengan sengaja (mis. penerima tanpa email)
--
-- Aman untuk banyak pekerja/perangkat sekaligus:
--   * satu baris per (penerima, id notifikasi, saluran): antre dua kali tidak
--     mengirim dua kali;
--   * klaim memakai FOR UPDATE SKIP LOCKED dan token klaim; hasil dari pekerja yang
--     klaimnya sudah kedaluwarsa dan diambil pekerja lain ditolak.
-- Hanya server (service_role) yang menulis. Pengguna membaca kirimannya sendiri,
-- admin membaca semua (halaman log hari 5). Aman dijalankan ulang.

CREATE TABLE IF NOT EXISTS public.notification_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Same stable id as the bell notification (and notification_reads) it belongs to.
  notification_id text NOT NULL CHECK (char_length(notification_id) BETWEEN 1 AND 200),
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email')),
  category text NOT NULL CHECK (category IN (
    'account', 'application', 'document_revision', 'enrollment', 'payment', 'learning', 'assessment',
    'certificate', 'event', 'logistics', 'expert', 'knowledge', 'training_request', 'service_request',
    'reminder', 'other')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 4000),
  target_url text CHECK (target_url IS NULL OR (char_length(target_url) <= 500 AND target_url LIKE '/%')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 20),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  claim_token uuid,
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 1000),
  provider text CHECK (provider IS NULL OR char_length(provider) <= 50),
  provider_message_id text CHECK (provider_message_id IS NULL OR char_length(provider_message_id) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_log_once UNIQUE (recipient_id, notification_id, channel),
  CONSTRAINT notification_log_sent_has_time CHECK (status <> 'sent' OR sent_at IS NOT NULL),
  CONSTRAINT notification_log_sending_has_claim CHECK (status <> 'sending' OR (claim_token IS NOT NULL AND claimed_at IS NOT NULL))
);

-- The worker's queue (due rows) and the admin page (newest first, by status).
CREATE INDEX IF NOT EXISTS notification_log_due_idx
  ON public.notification_log (next_attempt_at) WHERE status IN ('queued', 'sending');
CREATE INDEX IF NOT EXISTS notification_log_status_idx ON public.notification_log (status, created_at DESC);
CREATE INDEX IF NOT EXISTS notification_log_recipient_idx ON public.notification_log (recipient_id, created_at DESC);

ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_log FROM anon, authenticated;
GRANT SELECT ON public.notification_log TO authenticated;
GRANT ALL ON public.notification_log TO service_role;
DROP POLICY IF EXISTS notification_log_read ON public.notification_log;
CREATE POLICY notification_log_read ON public.notification_log FOR SELECT TO authenticated
  USING (recipient_id = auth.uid()
         OR public.has_rbac_role(auth.uid(), 'admin') OR public.has_rbac_role(auth.uid(), 'super_admin'));

-- Queue one delivery. Queuing the same notification again returns the existing row
-- (whatever its status), so callers can retry freely.
CREATE OR REPLACE FUNCTION public.notification_log_enqueue(
  _recipient_id uuid, _notification_id text, _channel text, _category text,
  _title text, _body text, _target_url text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF _recipient_id IS NULL OR NULLIF(btrim(COALESCE(_notification_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'notification_invalid';
  END IF;
  INSERT INTO public.notification_log (recipient_id, notification_id, channel, category, title, body, target_url)
  VALUES (_recipient_id, btrim(_notification_id), COALESCE(_channel, 'email'), _category,
          btrim(COALESCE(_title, '')), left(COALESCE(_body, ''), 4000), NULLIF(btrim(COALESCE(_target_url, '')), ''))
  ON CONFLICT ON CONSTRAINT notification_log_once DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.notification_log
     WHERE recipient_id = _recipient_id AND notification_id = btrim(_notification_id) AND channel = COALESCE(_channel, 'email');
  END IF;
  RETURN v_id;
END $$;

-- A worker takes up to _limit due deliveries. A 'sending' row whose claim is older
-- than _lease_seconds (worker stopped) is taken again; its old token stops working.
CREATE OR REPLACE FUNCTION public.notification_log_claim(_limit integer, _lease_seconds integer DEFAULT 600)
RETURNS SETOF public.notification_log LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _limit IS NULL OR _limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'claim_limit_invalid'; END IF;
  RETURN QUERY
  WITH due AS (
    SELECT l.id FROM public.notification_log l
     WHERE (l.status = 'queued' AND l.next_attempt_at <= now())
        OR (l.status = 'sending' AND l.claimed_at < now() - make_interval(secs => GREATEST(COALESCE(_lease_seconds, 600), 60)))
     ORDER BY l.next_attempt_at
     LIMIT _limit
     FOR UPDATE SKIP LOCKED)
  UPDATE public.notification_log l
     SET status = 'sending', claim_token = gen_random_uuid(), claimed_at = now(),
         attempts = l.attempts + 1, updated_at = now()
    FROM due WHERE l.id = due.id
  RETURNING l.*;
END $$;

-- The worker reports the result of one claimed delivery:
--   'sent'      -> sent;
--   'error'     -> queued again after a growing pause (2, 4, 8, 16 ... max 60 minutes),
--                  or failed once max_attempts is used up;
--   'permanent' -> failed now (e.g. the address was rejected);
--   'skipped'   -> skipped (e.g. no email address).
-- Returns the new status. A token that is no longer current is refused.
CREATE OR REPLACE FUNCTION public.notification_log_mark(
  _id uuid, _claim_token uuid, _outcome text, _error text, _provider text, _provider_message_id text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.notification_log%ROWTYPE; v_status text;
BEGIN
  IF _outcome IS NULL OR _outcome NOT IN ('sent', 'error', 'permanent', 'skipped') THEN RAISE EXCEPTION 'outcome_invalid'; END IF;
  SELECT * INTO v FROM public.notification_log WHERE id = _id FOR UPDATE;
  IF v.id IS NULL THEN RAISE EXCEPTION 'notification_not_found'; END IF;
  IF v.status <> 'sending' OR v.claim_token IS DISTINCT FROM _claim_token THEN RAISE EXCEPTION 'claim_not_current'; END IF;
  v_status := CASE
    WHEN _outcome = 'sent' THEN 'sent'
    WHEN _outcome = 'skipped' THEN 'skipped'
    WHEN _outcome = 'permanent' OR v.attempts >= v.max_attempts THEN 'failed'
    ELSE 'queued' END;
  UPDATE public.notification_log
     SET status = v_status,
         claim_token = NULL, claimed_at = NULL,
         sent_at = CASE WHEN v_status = 'sent' THEN now() ELSE sent_at END,
         next_attempt_at = CASE WHEN v_status = 'queued'
                                THEN now() + make_interval(mins => LEAST(60, power(2, v.attempts)::integer))
                                ELSE next_attempt_at END,
         last_error = CASE WHEN _outcome = 'sent' THEN NULL ELSE left(NULLIF(btrim(COALESCE(_error, '')), ''), 1000) END,
         provider = COALESCE(left(NULLIF(btrim(COALESCE(_provider, '')), ''), 50), provider),
         provider_message_id = COALESCE(left(NULLIF(btrim(COALESCE(_provider_message_id, '')), ''), 200), provider_message_id),
         updated_at = now()
   WHERE id = _id;
  RETURN v_status;
END $$;

-- Only the server (service_role) queues, claims and reports.
REVOKE ALL ON FUNCTION public.notification_log_enqueue(uuid, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_log_claim(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_log_mark(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notification_log_enqueue(uuid, text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.notification_log_claim(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.notification_log_mark(uuid, uuid, text, text, text, text) TO service_role;

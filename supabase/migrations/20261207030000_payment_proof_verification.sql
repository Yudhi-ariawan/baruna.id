-- ============================================================================
-- Bukti bayar, verifikasi, dan akses belajar setelah lunas (kurikulum 3.3 hari 3;
-- Slide 46 "Verifikasi Bukti / Status Pembayaran", "Catat Status Pembayaran",
-- "Aktifkan Layanan"; Slide 22/24: payment terpisah dan tidak menentukan kelulusan)
-- ============================================================================
-- 1. Bukti bayar (PDF maks 10 MB, JPG/PNG maks 2 MB) di bucket privat "payment-proofs",
--    jalur proofs/<id tagihan>/<acak>.<ext>. Diunggah peserta pemilik tagihan (juga untuk
--    tagihan instansi/sponsor yang buktinya ia terima) atau pengelola program atas nama
--    pembayar. Database memeriksa berkasnya benar ada, jenis, dan ukurannya.
-- 2. Kirim bukti: menunggu/ditolak -> bukti dikirim. Kirim ulang setelah ditolak boleh.
-- 3. Verifikasi oleh Approver/Admin: lunas, atau ditolak dengan alasan. Orang yang
--    mengirim bukti tidak boleh memverifikasinya sendiri (empat mata).
-- 4. Akses belajar: selama peserta punya tagihan pendaftaran yang belum lunas (menunggu,
--    bukti dikirim, atau ditolak), progres belajar Course Offering itu tidak bisa
--    dicatat (learning_progress_mark). Peserta tanpa tagihan tidak terpengaruh.
--    Aturan kelulusan dan sertifikat TIDAK diubah (Slide 22/24); boleh tidaknya
--    sertifikat sebelum lunas menunggu mentor (MENUNGGU_ARAHAN_MENTOR 13, pertanyaan 4).

BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payment-proofs', 'payment-proofs', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png'];

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS proof_path text,
  ADD COLUMN IF NOT EXISTS proof_name text CHECK (proof_name IS NULL OR char_length(proof_name) <= 200),
  ADD COLUMN IF NOT EXISTS proof_mime text,
  ADD COLUMN IF NOT EXISTS proof_size bigint,
  ADD COLUMN IF NOT EXISTS payer_reference text CHECK (payer_reference IS NULL OR char_length(payer_reference) <= 120),
  ADD COLUMN IF NOT EXISTS paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.payment_transactions DROP CONSTRAINT IF EXISTS payment_transactions_proof_chk;
ALTER TABLE public.payment_transactions ADD CONSTRAINT payment_transactions_proof_chk CHECK (
  status NOT IN ('paid', 'verified') OR proof_path IS NOT NULL);

-- ------------------------------------------------------------- penjaga status
-- Sama dengan versi 20261207020000, ditambah: bukti terkunci setelah lunas.
CREATE OR REPLACE FUNCTION public._payment_transaction_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.reference IS DISTINCT FROM OLD.reference OR NEW.course_offering_id IS DISTINCT FROM OLD.course_offering_id
     OR NEW.payer_type IS DISTINCT FROM OLD.payer_type OR NEW.payment_for IS DISTINCT FROM OLD.payment_for
     OR NEW.share_percent IS DISTINCT FROM OLD.share_percent OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     OR (NEW.learner_id IS DISTINCT FROM OLD.learner_id AND NEW.learner_id IS NOT NULL) THEN
    RAISE EXCEPTION 'payment_field_immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending'  AND NEW.status IN ('paid', 'cancelled'))
    OR (OLD.status = 'paid'     AND NEW.status IN ('verified', 'rejected'))
    OR (OLD.status = 'rejected' AND NEW.status IN ('paid', 'cancelled'))) THEN
    RAISE EXCEPTION 'payment_status_transition_invalid';
  END IF;
  IF OLD.status = 'verified' AND (
       NEW.amount IS DISTINCT FROM OLD.amount OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.payer_name IS DISTINCT FROM OLD.payer_name OR NEW.instructions IS DISTINCT FROM OLD.instructions
    OR NEW.paid_at IS DISTINCT FROM OLD.paid_at OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
    OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
    OR NEW.proof_path IS DISTINCT FROM OLD.proof_path OR NEW.proof_name IS DISTINCT FROM OLD.proof_name
    OR NEW.proof_mime IS DISTINCT FROM OLD.proof_mime OR NEW.proof_size IS DISTINCT FROM OLD.proof_size
    OR NEW.payer_reference IS DISTINCT FROM OLD.payer_reference
    OR (NEW.issued_by IS DISTINCT FROM OLD.issued_by AND NEW.issued_by IS NOT NULL)
    OR (NEW.decided_by IS DISTINCT FROM OLD.decided_by AND NEW.decided_by IS NOT NULL)
    OR (NEW.paid_by IS DISTINCT FROM OLD.paid_by AND NEW.paid_by IS NOT NULL)
    OR (NEW.enrolment_id IS DISTINCT FROM OLD.enrolment_id AND NEW.enrolment_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'payment_verified_final';
  END IF;
  IF OLD.status IN ('paid', 'verified') AND NEW.amount IS DISTINCT FROM OLD.amount THEN
    RAISE EXCEPTION 'payment_amount_locked';
  END IF;
  -- The proof under review cannot be swapped: a new proof needs a rejection first.
  IF OLD.status = 'paid' AND NEW.status = 'paid' AND NEW.proof_path IS DISTINCT FROM OLD.proof_path THEN
    RAISE EXCEPTION 'payment_proof_under_review';
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;

-- ------------------------------------------------------------- akses belajar
CREATE OR REPLACE FUNCTION public._payment_access_open(_uid uuid, _offering_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.payment_transactions t
     WHERE t.course_offering_id = _offering_id AND t.learner_id = _uid
       AND t.payment_for = 'enrolment' AND t.status IN ('pending', 'paid', 'rejected'))
$$;

-- Sama dengan versi 20261020010000, ditambah syarat tagihan pendaftaran sudah lunas.
CREATE OR REPLACE FUNCTION public.learning_progress_mark(
  _enrolment_id uuid, _activity_id text, _status text DEFAULT 'completed', _progress numeric DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_enr public.enrolments; v_row public.progress_records; v_value numeric;
BEGIN
  v_enr := public._learning_own_active_enrolment(_enrolment_id);
  IF NOT public._payment_access_open(v_enr.user_id, v_enr.course_offering_id) THEN
    RAISE EXCEPTION 'payment_verification_required';
  END IF;
  IF _status NOT IN ('in-progress', 'completed') THEN RAISE EXCEPTION 'invalid_status'; END IF;
  IF _progress IS NOT NULL AND (_progress < 0 OR _progress > 100) THEN RAISE EXCEPTION 'invalid_progress'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public._learning_enrolment_activities(_enrolment_id) a WHERE a = _activity_id) THEN
    RAISE EXCEPTION 'activity_not_in_course';
  END IF;
  v_value := COALESCE(_progress, CASE WHEN _status = 'completed' THEN 100 ELSE 0 END);

  INSERT INTO public.progress_records (enrolment_id, learning_activity_id, status, progress_value, completed_at)
  VALUES (_enrolment_id, _activity_id, _status, v_value, CASE WHEN _status = 'completed' THEN now() END)
  ON CONFLICT (enrolment_id, learning_activity_id) DO UPDATE
    -- An activity that is already completed never falls back to in-progress.
    SET status = CASE WHEN public.progress_records.status = 'completed' THEN 'completed' ELSE EXCLUDED.status END,
        progress_value = GREATEST(public.progress_records.progress_value, EXCLUDED.progress_value),
        completed_at = COALESCE(public.progress_records.completed_at, EXCLUDED.completed_at),
        updated_at = now()
  RETURNING * INTO v_row;
  RETURN jsonb_build_object('id', v_row.id, 'status', v_row.status);
END $$;

-- ------------------------------------------------------------- kirim bukti
CREATE OR REPLACE FUNCTION public._payment_can_touch(_uid uuid, _row public.payment_transactions)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (_row.learner_id = _uid OR public._program_can_manage(_uid))
$$;

CREATE OR REPLACE FUNCTION public.payment_proof_submit(
  _id uuid, _path text, _file_name text, _reference text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_row public.payment_transactions; v_mime text; v_size bigint;
  v_ref text := NULLIF(btrim(COALESCE(_reference, '')), '');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM public.payment_transactions WHERE id = _id FOR UPDATE;
  IF v_row.id IS NULL OR NOT public._payment_can_touch(v_uid, v_row) THEN RAISE EXCEPTION 'payment_not_found'; END IF;
  IF _expected_updated_at IS NULL OR _expected_updated_at <> v_row.updated_at THEN RAISE EXCEPTION 'payment_stale'; END IF;
  IF v_row.status NOT IN ('pending', 'rejected') THEN RAISE EXCEPTION 'payment_proof_not_expected'; END IF;
  IF char_length(COALESCE(v_ref, '')) > 120 THEN RAISE EXCEPTION 'payment_reference_too_long'; END IF;
  IF _path IS NULL OR _path !~ ('^proofs/' || _id::text || '/[0-9a-f]{32}\.(pdf|jpg|png)$') THEN RAISE EXCEPTION 'payment_proof_invalid'; END IF;
  SELECT COALESCE(so.metadata->>'mimetype', ''), COALESCE((so.metadata->>'size')::bigint, 0) INTO v_mime, v_size
    FROM storage.objects so WHERE so.bucket_id = 'payment-proofs' AND so.name = _path;
  IF v_mime IS NULL OR v_size < 1
     OR NOT ((v_mime = 'application/pdf' AND v_size <= 10485760) OR (v_mime IN ('image/jpeg', 'image/png') AND v_size <= 2097152)) THEN
    RAISE EXCEPTION 'payment_proof_invalid';
  END IF;
  UPDATE public.payment_transactions
     SET status = 'paid', paid_at = clock_timestamp(), paid_by = v_uid, payer_reference = v_ref,
         proof_path = _path, proof_name = left(COALESCE(NULLIF(btrim(_file_name), ''), 'bukti-bayar'), 200),
         proof_mime = v_mime, proof_size = v_size, decided_by = NULL, decided_at = NULL, decision_note = NULL
   WHERE id = _id;
  PERFORM public.log_governance_event('payment_proof_submitted', v_uid, v_row.learner_id, 'payment_transaction', _id::text,
    jsonb_build_object('status', v_row.status, 'previous_note', v_row.decision_note),
    jsonb_build_object('status', 'paid', 'reference', v_row.reference, 'proof', _path, 'payer_reference', v_ref));
  RETURN jsonb_build_object('id', _id, 'status', 'paid');
END $$;

-- ------------------------------------------------------------- verifikasi
CREATE OR REPLACE FUNCTION public.payment_verify(_id uuid, _decision text, _note text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_row public.payment_transactions; v_note text := NULLIF(btrim(COALESCE(_note, '')), '');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _decision NOT IN ('verify', 'reject') THEN RAISE EXCEPTION 'payment_decision_invalid'; END IF;
  IF char_length(COALESCE(v_note, '')) > 2000 THEN RAISE EXCEPTION 'payment_note_too_long'; END IF;
  IF _decision = 'reject' AND (v_note IS NULL OR char_length(v_note) < 5) THEN RAISE EXCEPTION 'payment_note_required'; END IF;
  SELECT * INTO v_row FROM public.payment_transactions WHERE id = _id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'payment_not_found'; END IF;
  IF _expected_updated_at IS NULL OR _expected_updated_at <> v_row.updated_at THEN RAISE EXCEPTION 'payment_stale'; END IF;
  IF v_row.status <> 'paid' THEN RAISE EXCEPTION 'payment_not_awaiting_verification'; END IF;
  IF v_row.paid_by = v_uid OR v_row.learner_id = v_uid THEN RAISE EXCEPTION 'payment_self_verification_forbidden'; END IF;
  UPDATE public.payment_transactions
     SET status = CASE WHEN _decision = 'verify' THEN 'verified' ELSE 'rejected' END,
         decided_by = v_uid, decided_at = clock_timestamp(), decision_note = v_note
   WHERE id = _id;
  PERFORM public.log_governance_event(
    CASE WHEN _decision = 'verify' THEN 'payment_verified' ELSE 'payment_rejected' END, v_uid, v_row.learner_id,
    'payment_transaction', _id::text, jsonb_build_object('status', 'paid', 'reference', v_row.reference),
    jsonb_build_object('status', CASE WHEN _decision = 'verify' THEN 'verified' ELSE 'rejected' END, 'note', v_note));
  RETURN jsonb_build_object('id', _id, 'status', CASE WHEN _decision = 'verify' THEN 'verified' ELSE 'rejected' END);
END $$;

-- Location of the proof, for the bill's participant and program managers (signed URL in the app).
CREATE OR REPLACE FUNCTION public.payment_proof_path(_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_row public.payment_transactions;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM public.payment_transactions WHERE id = _id;
  IF v_row.id IS NULL OR v_row.proof_path IS NULL OR NOT public._payment_can_touch(v_uid, v_row) THEN RAISE EXCEPTION 'payment_not_found'; END IF;
  RETURN v_row.proof_path;
END $$;

-- ------------------------------------------------------------- konsol
-- Sama dengan versi 20261207020000, ditambah bukti, pengirim, dan hak verifikasi.
CREATE OR REPLACE FUNCTION public.payment_bills_overview(_offering_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_profile jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._program_can_manage(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.course_offerings WHERE id = _offering_id) THEN RAISE EXCEPTION 'payment_offering_not_found'; END IF;
  v_profile := public.offering_payment_profile(_offering_id);
  RETURN jsonb_build_object(
    'canCancel', public._can_decide_review(v_uid),
    'canVerify', public._can_decide_review(v_uid),
    'profile', v_profile,
    'payerName', (SELECT payer_name FROM public.course_offerings WHERE id = _offering_id),
    'unbilled', (SELECT count(*) FROM public.enrolments e
                  CROSS JOIN LATERAL jsonb_array_elements_text(v_profile->'billedTo') party
                  WHERE e.course_offering_id = _offering_id AND e.enrolment_status <> 'withdrawn'
                    AND NOT EXISTS (SELECT 1 FROM public.payment_transactions t
                                     WHERE t.course_offering_id = _offering_id AND t.learner_id = e.user_id
                                       AND t.payer_type = party AND t.payment_for = 'enrolment' AND t.status <> 'cancelled')),
    'counts', (SELECT jsonb_object_agg(s, (SELECT count(*) FROM public.payment_transactions t WHERE t.course_offering_id = _offering_id AND t.status = s))
                 FROM unnest(ARRAY['pending', 'paid', 'verified', 'rejected', 'cancelled']) s),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'reference', t.reference, 'status', t.status, 'payerType', t.payer_type, 'payerName', t.payer_name,
        'paymentFor', t.payment_for, 'sharePercent', t.share_percent, 'amount', t.amount, 'currency', t.currency,
        'participant', COALESCE(NULLIF(btrim(b.nama), ''), p.display_name),
        'enrolmentStatus', e.enrolment_status, 'issuedAt', t.issued_at, 'paidAt', t.paid_at,
        'decidedAt', t.decided_at, 'decisionNote', t.decision_note, 'updatedAt', t.updated_at,
        'hasProof', t.proof_path IS NOT NULL, 'proofName', t.proof_name, 'payerReference', t.payer_reference,
        'paidBy', (SELECT pp.display_name FROM public.profiles pp WHERE pp.id = t.paid_by),
        'decidedBy', (SELECT pd.display_name FROM public.profiles pd WHERE pd.id = t.decided_by),
        'mine', (t.paid_by = v_uid OR t.learner_id = v_uid))
        ORDER BY t.issued_at DESC, t.reference DESC)
      FROM public.payment_transactions t
      LEFT JOIN public.enrolments e ON e.id = t.enrolment_id
      LEFT JOIN public.participant_biodata b ON b.user_id = t.learner_id
      LEFT JOIN public.profiles p ON p.id = t.learner_id
      WHERE t.course_offering_id = _offering_id), '[]'::jsonb));
END $$;

-- ------------------------------------------------------------- hak eksekusi
REVOKE ALL ON FUNCTION public._payment_transaction_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._payment_access_open(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._payment_can_touch(uuid, public.payment_transactions) FROM PUBLIC, anon, authenticated;
-- The app prepares a proof upload with the service role after this same rights check.
GRANT EXECUTE ON FUNCTION public._program_can_manage(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.payment_proof_submit(uuid, text, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_proof_submit(uuid, text, text, text, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_verify(uuid, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_verify(uuid, text, text, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_proof_path(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_proof_path(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_bills_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_bills_overview(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.learning_progress_mark(uuid, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.learning_progress_mark(uuid, text, text, numeric) TO authenticated, service_role;

COMMIT;

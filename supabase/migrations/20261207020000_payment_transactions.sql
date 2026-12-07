-- ============================================================================
-- Tagihan (Billing Record) Course Offering (kurikulum 3.3 hari 2; Slide 46:
-- "Buat/Terbitkan Billing", "Generate Kode Billing/Tagihan", "Catat Status Pembayaran",
-- "Simpan Audit Trail"; Slide 22/24: payment terpisah dan tidak menentukan kelulusan)
-- ============================================================================
-- Satu baris = satu tagihan untuk SATU pihak pembayar atas SATU peserta:
--   * peserta membayar        -> 1 tagihan ke peserta (100%);
--   * instansi peserta        -> 1 tagihan ke instansi peserta itu (nama dari biodata/profil);
--   * sponsor/mitra           -> 1 tagihan ke sponsor per peserta;
--   * berbagi biaya           -> 2 tagihan: peserta (porsi peserta) dan pihak lain (sisanya);
--   * dana pemerintah / belum ditentukan / gratis -> tidak ada tagihan.
-- Siapa yang ditagih mengikuti public.offering_payment_profile (20261207010000).
--
-- Nomor referensi: BRN-<tahun WIB>-<urut 6 digit>, unik. Nominal (amount) boleh kosong:
-- tarif PNBP belum ditetapkan (MENUNGGU_ARAHAN_MENTOR 13), jadi tagihan berupa instruksi
-- dan porsi. Kode billing SIMPONI resmi menyusul saat integrasi (3.3 hari 5).
--
-- Status: pending (menunggu pembayaran) -> paid (bukti dikirim, 3.3 hari 3)
--         -> verified (diverifikasi) / rejected (ditolak, bisa dikirim ulang -> paid);
--         pending/rejected -> cancelled (dibatalkan Approver/Admin dengan alasan).
-- Perpindahan status dan kolom yang tidak boleh berubah dijaga trigger di database.

BEGIN;

CREATE SEQUENCE IF NOT EXISTS public.payment_reference_seq;

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  course_offering_id uuid NOT NULL REFERENCES public.course_offerings(id) ON DELETE RESTRICT,
  enrolment_id uuid REFERENCES public.enrolments(id) ON DELETE SET NULL,
  -- A financial record outlives the account: the payer name is a snapshot.
  learner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  payer_type text NOT NULL CHECK (payer_type IN ('participant', 'institution', 'sponsor')),
  payer_name text CHECK (payer_name IS NULL OR char_length(payer_name) <= 200),
  payment_for text NOT NULL CHECK (payment_for IN ('enrolment', 'certificate')),
  share_percent smallint NOT NULL CHECK (share_percent BETWEEN 1 AND 100),
  amount numeric(14, 2) CHECK (amount IS NULL OR amount >= 0),
  currency text NOT NULL DEFAULT 'IDR' CHECK (currency ~ '^[A-Z]{3}$'),
  instructions text CHECK (instructions IS NULL OR char_length(instructions) <= 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'verified', 'rejected', 'cancelled')),
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- One open bill per participant, payer and purpose (a cancelled bill may be reissued).
CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_open_uniq
  ON public.payment_transactions (course_offering_id, learner_id, payer_type, payment_for)
  WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS payment_transactions_offering_idx ON public.payment_transactions (course_offering_id, status);
CREATE INDEX IF NOT EXISTS payment_transactions_learner_idx ON public.payment_transactions (learner_id);

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.payment_transactions TO authenticated;
GRANT ALL ON public.payment_transactions TO service_role;
DROP POLICY IF EXISTS payment_transactions_own_read ON public.payment_transactions;
CREATE POLICY payment_transactions_own_read ON public.payment_transactions
  FOR SELECT TO authenticated USING (learner_id = auth.uid());

-- ------------------------------------------------------------- penjaga status
CREATE OR REPLACE FUNCTION public._payment_transaction_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.reference IS DISTINCT FROM OLD.reference OR NEW.course_offering_id IS DISTINCT FROM OLD.course_offering_id
     OR NEW.payer_type IS DISTINCT FROM OLD.payer_type OR NEW.payment_for IS DISTINCT FROM OLD.payment_for
     OR NEW.share_percent IS DISTINCT FROM OLD.share_percent OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     -- learner_id only becomes NULL when the account is deleted (ON DELETE SET NULL).
     OR (NEW.learner_id IS DISTINCT FROM OLD.learner_id AND NEW.learner_id IS NOT NULL) THEN
    RAISE EXCEPTION 'payment_field_immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending'  AND NEW.status IN ('paid', 'cancelled'))
    OR (OLD.status = 'paid'     AND NEW.status IN ('verified', 'rejected'))
    OR (OLD.status = 'rejected' AND NEW.status IN ('paid', 'cancelled'))) THEN
    RAISE EXCEPTION 'payment_status_transition_invalid';
  END IF;
  -- A verified payment is final. Only references to deleted accounts/enrolments may become
  -- NULL (ON DELETE SET NULL), so deleting an admin or participant account keeps working.
  IF OLD.status = 'verified' AND (
       NEW.amount IS DISTINCT FROM OLD.amount OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.payer_name IS DISTINCT FROM OLD.payer_name OR NEW.instructions IS DISTINCT FROM OLD.instructions
    OR NEW.paid_at IS DISTINCT FROM OLD.paid_at OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
    OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
    OR (NEW.issued_by IS DISTINCT FROM OLD.issued_by AND NEW.issued_by IS NOT NULL)
    OR (NEW.decided_by IS DISTINCT FROM OLD.decided_by AND NEW.decided_by IS NOT NULL)
    OR (NEW.enrolment_id IS DISTINCT FROM OLD.enrolment_id AND NEW.enrolment_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'payment_verified_final';
  END IF;
  IF OLD.status IN ('paid', 'verified') AND NEW.amount IS DISTINCT FROM OLD.amount THEN
    RAISE EXCEPTION 'payment_amount_locked';
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payment_transactions_guard ON public.payment_transactions;
CREATE TRIGGER payment_transactions_guard BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW EXECUTE FUNCTION public._payment_transaction_guard();

CREATE OR REPLACE FUNCTION public._payment_reference()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT 'BRN-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
         || lpad(nextval('public.payment_reference_seq')::text, 6, '0')
$$;

-- ------------------------------------------------------------- terbitkan tagihan
-- Program managers (Super Admin, Admin, Operator, Approver: _program_can_manage) issue
-- the bills of every enrolled participant that has none yet. Repeating it is safe.
CREATE OR REPLACE FUNCTION public.payment_bills_issue(_offering_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_o public.course_offerings; v_profile jsonb; v_party text; v_e record;
  v_created integer := 0; v_existing integer := 0; v_name text; v_share smallint; v_id uuid;
  v_note constant text := 'Nominal ditetapkan setelah tarif resmi (PNBP) berlaku. Pembayaran terpisah dan tidak menentukan kelulusan.';
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._program_can_manage(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  -- One issuer at a time per offering (two admins or a double click).
  SELECT * INTO v_o FROM public.course_offerings WHERE id = _offering_id FOR UPDATE;
  IF v_o.id IS NULL THEN RAISE EXCEPTION 'payment_offering_not_found'; END IF;
  v_profile := public.offering_payment_profile(_offering_id);
  IF NOT (v_profile->>'requiresBilling')::boolean THEN RAISE EXCEPTION 'payment_not_required'; END IF;
  -- Certificate fees ("Gratis belajar") are billed with the certificate (3.3 hari 4).
  IF v_profile->>'paymentFor' <> 'enrolment' THEN RAISE EXCEPTION 'payment_certificate_billing_later'; END IF;

  FOR v_e IN
    SELECT e.id, e.user_id, b.nama, b.instansi_unit_kerja, p.display_name, p.organization
      FROM public.enrolments e
      LEFT JOIN public.participant_biodata b ON b.user_id = e.user_id
      LEFT JOIN public.profiles p ON p.id = e.user_id
     WHERE e.course_offering_id = _offering_id AND e.enrolment_status <> 'withdrawn'
     ORDER BY e.enrolment_date, e.id
  LOOP
    FOR v_party IN SELECT jsonb_array_elements_text(v_profile->'billedTo') LOOP
      v_name := CASE v_party
        WHEN 'participant' THEN COALESCE(NULLIF(btrim(v_e.nama), ''), NULLIF(btrim(v_e.display_name), ''))
        WHEN 'institution' THEN COALESCE(NULLIF(btrim(v_e.instansi_unit_kerja), ''), NULLIF(btrim(v_e.organization), ''))
        ELSE v_o.payer_name END;
      v_share := CASE
        WHEN v_profile->>'participantPays' = 'share' AND v_party = 'participant' THEN (v_profile->>'participantSharePercent')::smallint
        WHEN v_profile->>'participantPays' = 'share' THEN 100 - (v_profile->>'participantSharePercent')::smallint
        ELSE 100 END;
      INSERT INTO public.payment_transactions AS t (reference, course_offering_id, enrolment_id, learner_id, payer_type, payer_name,
                                                    payment_for, share_percent, instructions, issued_by)
      VALUES (public._payment_reference(), _offering_id, v_e.id, v_e.user_id, v_party, left(v_name, 200),
              'enrolment', v_share, v_note, v_uid)
      ON CONFLICT (course_offering_id, learner_id, payer_type, payment_for) WHERE status <> 'cancelled' DO NOTHING
      RETURNING t.id INTO v_id;
      IF v_id IS NULL THEN v_existing := v_existing + 1; ELSE v_created := v_created + 1; END IF;
      v_id := NULL;
    END LOOP;
  END LOOP;

  IF v_created > 0 THEN
    PERFORM public.log_governance_event('payment_bills_issued', v_uid, NULL, 'course_offering', _offering_id::text,
      NULL, jsonb_build_object('created', v_created, 'existing', v_existing, 'profile', v_profile));
  END IF;
  RETURN jsonb_build_object('created', v_created, 'existing', v_existing);
END $$;

-- ------------------------------------------------------------- batalkan tagihan
-- Approver/Admin cancel a bill that was not paid (e.g. the participant withdrew).
CREATE OR REPLACE FUNCTION public.payment_bill_cancel(_id uuid, _note text, _expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_row public.payment_transactions; v_note text := NULLIF(btrim(COALESCE(_note, '')), '');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._can_decide_review(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF v_note IS NULL OR char_length(v_note) < 5 THEN RAISE EXCEPTION 'payment_note_required'; END IF;
  IF char_length(v_note) > 2000 THEN RAISE EXCEPTION 'payment_note_too_long'; END IF;
  SELECT * INTO v_row FROM public.payment_transactions WHERE id = _id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'payment_not_found'; END IF;
  IF _expected_updated_at IS NULL OR _expected_updated_at <> v_row.updated_at THEN RAISE EXCEPTION 'payment_stale'; END IF;
  IF v_row.status NOT IN ('pending', 'rejected') THEN RAISE EXCEPTION 'payment_not_cancellable'; END IF;
  UPDATE public.payment_transactions SET status = 'cancelled', decided_by = v_uid, decided_at = clock_timestamp(), decision_note = v_note
   WHERE id = _id;
  PERFORM public.log_governance_event('payment_bill_cancelled', v_uid, v_row.learner_id, 'payment_transaction', _id::text,
    jsonb_build_object('status', v_row.status, 'reference', v_row.reference), jsonb_build_object('status', 'cancelled', 'note', v_note));
  RETURN jsonb_build_object('id', _id, 'status', 'cancelled');
END $$;

-- ------------------------------------------------------------- konsol
-- Offerings that are billed (requiresBilling) with their counts, newest first.
CREATE OR REPLACE FUNCTION public.payment_billable_offerings()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._program_can_manage(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(x ORDER BY x->>'createdAt' DESC)
      FROM (
        SELECT jsonb_build_object(
          'id', o.id, 'code', o.offering_code, 'title', o.offering_title, 'courseTitle', m.title,
          'status', o.status, 'createdAt', o.created_at, 'profile', public.offering_payment_profile(o.id),
          'participants', (SELECT count(*) FROM public.enrolments e WHERE e.course_offering_id = o.id AND e.enrolment_status <> 'withdrawn'),
          'bills', (SELECT count(*) FROM public.payment_transactions t WHERE t.course_offering_id = o.id AND t.status <> 'cancelled')) AS x
          FROM public.course_offerings o
          JOIN public.master_courses m ON m.id = o.master_course_id
         WHERE (public.offering_payment_profile(o.id)->>'requiresBilling')::boolean
      ) s), '[]'::jsonb);
END $$;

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
    'profile', v_profile,
    'payerName', (SELECT payer_name FROM public.course_offerings WHERE id = _offering_id),
    -- Enrolled participants without an open bill for each billed party.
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
        'decidedAt', t.decided_at, 'decisionNote', t.decision_note, 'updatedAt', t.updated_at)
        ORDER BY t.issued_at DESC, t.reference DESC)
      FROM public.payment_transactions t
      LEFT JOIN public.enrolments e ON e.id = t.enrolment_id
      LEFT JOIN public.participant_biodata b ON b.user_id = t.learner_id
      LEFT JOIN public.profiles p ON p.id = t.learner_id
      WHERE t.course_offering_id = _offering_id), '[]'::jsonb));
END $$;

-- ------------------------------------------------------------- hak eksekusi
REVOKE ALL ON FUNCTION public._payment_transaction_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._payment_reference() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_bills_issue(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_bills_issue(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_bill_cancel(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_bill_cancel(uuid, text, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_billable_offerings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_billable_offerings() TO authenticated;
REVOKE ALL ON FUNCTION public.payment_bills_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_bills_overview(uuid) TO authenticated;

COMMIT;

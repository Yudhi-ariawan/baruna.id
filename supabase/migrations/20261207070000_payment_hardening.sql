-- ============================================================================
-- Pengerasan pembayaran (audit bom waktu 7 Des, CATATAN_PERBAIKAN 2dj)
-- ============================================================================
-- 1. Jalan buntu sertifikat: tagihan biaya sertifikat ("Gratis belajar") hanya terbit
--    otomatis sekali, saat lulus disetujui. Bila tagihan itu dibatalkan, tidak ada cara
--    menerbitkannya lagi dan sertifikat tertahan selamanya. Sekarang payment_bills_issue
--    pada offering biaya sertifikat menerbitkan (ulang) tagihan untuk peserta yang LULUS,
--    sertifikatnya masih ditahan, dan belum punya tagihan sertifikat terbuka. Ringkasan
--    konsol (payment_bills_overview) dan daftar kerja staf menghitung peserta itu saja,
--    bukan semua peserta yang belum lulus.
-- 2. Beban: _payment_staff_work (lonceng + angka menu, tiap 30 detik per staf) memanggil
--    offering_payment_profile untuk SETIAP baris peserta di semua offering dan mengembalikan
--    daftar bukti tanpa batas. Sekarang profil dihitung sekali per offering, dan daftar bukti
--    menunggu dibatasi 50 terbaru dengan jumlah totalnya (awaitingTotal).
-- Fungsi lain tidak berubah.

BEGIN;

-- Participants of a certificate-fee offering who passed, whose certificate is held for
-- payment and who have no open certificate bill (a cancelled one does not count).
CREATE OR REPLACE FUNCTION public._payment_certificate_unbilled(_offering_id uuid)
RETURNS SETOF public.enrolments LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.*
    FROM public.course_completions c
    JOIN public.enrolments e ON e.id = c.enrolment_id AND e.enrolment_status <> 'withdrawn'
   WHERE c.course_offering_id = _offering_id AND c.status = 'approved'
     AND c.certificate_id IS NULL AND c.certificate_held_reason = 'certificate_payment_required'
     AND NOT EXISTS (SELECT 1 FROM public.payment_transactions t
                      WHERE t.course_offering_id = _offering_id AND t.learner_id = c.user_id
                        AND t.payment_for = 'certificate' AND t.status <> 'cancelled')
$$;

-- ------------------------------------------------------------- terbitkan tagihan
-- Sama dengan versi 20261207020000, ditambah cabang biaya sertifikat.
CREATE OR REPLACE FUNCTION public.payment_bills_issue(_offering_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_o public.course_offerings; v_profile jsonb; v_party text; v_e record;
  v_created integer := 0; v_existing integer := 0; v_name text; v_share smallint; v_id uuid; v_enr public.enrolments;
  v_note constant text := 'Nominal ditetapkan setelah tarif resmi (PNBP) berlaku. Pembayaran terpisah dan tidak menentukan kelulusan.';
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT public._program_can_manage(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_o FROM public.course_offerings WHERE id = _offering_id FOR UPDATE;
  IF v_o.id IS NULL THEN RAISE EXCEPTION 'payment_offering_not_found'; END IF;
  v_profile := public.offering_payment_profile(_offering_id);
  IF NOT (v_profile->>'requiresBilling')::boolean THEN RAISE EXCEPTION 'payment_not_required'; END IF;

  IF v_profile->>'paymentFor' = 'certificate' THEN
    -- (Re)issue certificate-fee bills for passed participants whose certificate is held.
    FOR v_enr IN SELECT * FROM public._payment_certificate_unbilled(_offering_id) LOOP
      v_id := public._payment_ensure_certificate_bill(v_enr, v_uid);
      IF v_id IS NOT NULL THEN v_created := v_created + 1; END IF;
    END LOOP;
    IF v_created > 0 THEN
      PERFORM public.log_governance_event('payment_bills_issued', v_uid, NULL, 'course_offering', _offering_id::text,
        NULL, jsonb_build_object('created', v_created, 'payment_for', 'certificate'));
    END IF;
    RETURN jsonb_build_object('created', v_created, 'existing', 0);
  END IF;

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

-- ------------------------------------------------------------- ringkasan konsol
-- Sama dengan versi 20261207030000, kecuali "unbilled" untuk offering biaya sertifikat.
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
    'unbilled', CASE
      WHEN v_profile->>'paymentFor' = 'certificate' THEN (SELECT count(*) FROM public._payment_certificate_unbilled(_offering_id))
      ELSE (SELECT count(*) FROM public.enrolments e
             CROSS JOIN LATERAL jsonb_array_elements_text(v_profile->'billedTo') party
            WHERE e.course_offering_id = _offering_id AND e.enrolment_status <> 'withdrawn'
              AND NOT EXISTS (SELECT 1 FROM public.payment_transactions t
                               WHERE t.course_offering_id = _offering_id AND t.learner_id = e.user_id
                                 AND t.payer_type = party AND t.payment_for = 'enrolment' AND t.status <> 'cancelled'))
    END,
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

-- ------------------------------------------------------------- daftar kerja staf
-- Sama tujuannya dengan versi 20261207040000; profil dihitung sekali per offering dan
-- daftar bukti dibatasi 50 terbaru (awaitingTotal = jumlah sebenarnya).
CREATE OR REPLACE FUNCTION public._payment_staff_work(_uid uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_manage boolean := public._program_can_manage(_uid); v_decide boolean := public._can_decide_review(_uid);
BEGIN
  IF _uid IS NULL OR NOT v_manage THEN
    RETURN jsonb_build_object('canManage', false, 'canDecide', false, 'unbilled', '[]'::jsonb, 'awaiting', '[]'::jsonb, 'awaitingTotal', 0);
  END IF;
  RETURN jsonb_build_object(
    'canManage', true,
    'canDecide', v_decide,
    'unbilled', COALESCE((
      WITH billed AS MATERIALIZED (
        -- One profile per offering that bills anything.
        SELECT o.id, o.offering_code, o.offering_title, p.prof
          FROM public.course_offerings o
          CROSS JOIN LATERAL (SELECT public.offering_payment_profile(o.id) AS prof) p
         WHERE COALESCE((p.prof->>'requiresBilling')::boolean, false)
      ), missing AS (
        -- Enrolment fee: an enrolled participant without an open bill for some billed party.
        SELECT b.id, b.offering_code, b.offering_title, e.enrolment_date AS seen_at
          FROM billed b
          JOIN public.enrolments e ON e.course_offering_id = b.id AND e.enrolment_status <> 'withdrawn'
          CROSS JOIN LATERAL jsonb_array_elements_text(b.prof->'billedTo') party
         WHERE b.prof->>'paymentFor' = 'enrolment'
           AND NOT EXISTS (SELECT 1 FROM public.payment_transactions t
                            WHERE t.course_offering_id = b.id AND t.learner_id = e.user_id AND t.payer_type = party
                              AND t.payment_for = 'enrolment' AND t.status <> 'cancelled')
        UNION ALL
        -- Certificate fee: passed, certificate held, no open certificate bill (e.g. cancelled).
        SELECT b.id, b.offering_code, b.offering_title, c.decided_at
          FROM billed b
          JOIN public.course_completions c ON c.course_offering_id = b.id AND c.status = 'approved'
                AND c.certificate_id IS NULL AND c.certificate_held_reason = 'certificate_payment_required'
          JOIN public.enrolments e ON e.id = c.enrolment_id AND e.enrolment_status <> 'withdrawn'
         WHERE b.prof->>'paymentFor' = 'certificate'
           AND NOT EXISTS (SELECT 1 FROM public.payment_transactions t
                            WHERE t.course_offering_id = b.id AND t.learner_id = c.user_id
                              AND t.payment_for = 'certificate' AND t.status <> 'cancelled')
      )
      SELECT jsonb_agg(x ORDER BY x->>'latest' DESC) FROM (
        SELECT jsonb_build_object('offeringId', id, 'code', offering_code, 'title', offering_title, 'count', count(*), 'latest', max(seen_at)) AS x
          FROM missing GROUP BY id, offering_code, offering_title) s), '[]'::jsonb),
    'awaitingTotal', CASE WHEN v_decide THEN (
      SELECT count(*) FROM public.payment_transactions t
       WHERE t.status = 'paid' AND t.paid_by IS DISTINCT FROM _uid AND t.learner_id IS DISTINCT FROM _uid) ELSE 0 END,
    'awaiting', CASE WHEN v_decide THEN COALESCE((
      SELECT jsonb_agg(x ORDER BY x->>'paidAt' DESC) FROM (
        SELECT jsonb_build_object('id', t.id, 'reference', t.reference, 'code', o.offering_code, 'title', o.offering_title,
                 'paidAt', t.paid_at, 'payerType', t.payer_type, 'payerName', t.payer_name) AS x
          FROM public.payment_transactions t JOIN public.course_offerings o ON o.id = t.course_offering_id
         WHERE t.status = 'paid' AND t.paid_by IS DISTINCT FROM _uid AND t.learner_id IS DISTINCT FROM _uid
         ORDER BY t.paid_at DESC LIMIT 50) s), '[]'::jsonb)
      ELSE '[]'::jsonb END);
END $$;

CREATE INDEX IF NOT EXISTS payment_transactions_paid_idx ON public.payment_transactions (paid_at DESC) WHERE status = 'paid';

REVOKE ALL ON FUNCTION public._payment_certificate_unbilled(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_bills_issue(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_bills_issue(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.payment_bills_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_bills_overview(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public._payment_staff_work(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._payment_staff_work(uuid) TO service_role;

COMMIT;

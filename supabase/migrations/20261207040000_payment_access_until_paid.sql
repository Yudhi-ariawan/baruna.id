-- ============================================================================
-- Akses belajar offering berbayar hanya setelah lunas + daftar kerja tagihan untuk staf
-- (kurikulum 3.3 hari 3, temuan uji manual pemilik proyek 7 Des)
-- ============================================================================
-- Temuan: versi 20261207030000 hanya menahan peserta yang SUDAH punya tagihan belum
-- lunas. Peserta yang baru mendaftar (tagihan belum diterbitkan admin) bisa langsung
-- belajar. Sekarang, untuk offering yang menagih pendaftaran (offering_payment_profile:
-- requiresBilling dan paymentFor = 'enrolment'), progres belajar baru bisa dicatat bila
-- SETIAP pihak yang ditagih (peserta / instansi / sponsor) punya tagihan LUNAS untuk
-- peserta itu. Offering gratis, dana pemerintah, atau belum ditentukan tidak berubah.
--
-- _payment_staff_work(_uid): pekerjaan tagihan untuk notifikasi lonceng dan angka menu
-- Konsol → Tagihan: peserta offering berbayar yang belum ditagih (pengelola program) dan
-- bukti bayar yang menunggu verifikasi orang lain (Approver/Admin, empat mata).

BEGIN;

CREATE OR REPLACE FUNCTION public._payment_access_open(_uid uuid, _offering_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH p AS (SELECT public.offering_payment_profile(_offering_id) AS prof)
  SELECT CASE
    WHEN prof IS NULL OR NOT COALESCE((prof->>'requiresBilling')::boolean, false) OR prof->>'paymentFor' IS DISTINCT FROM 'enrolment' THEN true
    ELSE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(prof->'billedTo') party
       WHERE NOT EXISTS (
         SELECT 1 FROM public.payment_transactions t
          WHERE t.course_offering_id = _offering_id AND t.learner_id = _uid AND t.payer_type = party
            AND t.payment_for = 'enrolment' AND t.status = 'verified'))
  END
  FROM p
$$;

CREATE OR REPLACE FUNCTION public._payment_staff_work(_uid uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_manage boolean := public._program_can_manage(_uid); v_decide boolean := public._can_decide_review(_uid);
BEGIN
  IF _uid IS NULL OR NOT v_manage THEN
    RETURN jsonb_build_object('canManage', false, 'canDecide', false, 'unbilled', '[]'::jsonb, 'awaiting', '[]'::jsonb);
  END IF;
  RETURN jsonb_build_object(
    'canManage', true,
    'canDecide', v_decide,
    -- Paid offerings with enrolled participants that still miss a bill for some party.
    'unbilled', COALESCE((
      SELECT jsonb_agg(x ORDER BY x->>'latest' DESC) FROM (
        SELECT jsonb_build_object('offeringId', o.id, 'code', o.offering_code, 'title', o.offering_title,
                 'count', count(*), 'latest', max(e.enrolment_date)) AS x
          FROM public.course_offerings o
          JOIN public.enrolments e ON e.course_offering_id = o.id AND e.enrolment_status <> 'withdrawn'
          CROSS JOIN LATERAL (SELECT public.offering_payment_profile(o.id) AS prof) pr
          CROSS JOIN LATERAL jsonb_array_elements_text(pr.prof->'billedTo') party
         WHERE (pr.prof->>'requiresBilling')::boolean AND pr.prof->>'paymentFor' = 'enrolment'
           AND NOT EXISTS (SELECT 1 FROM public.payment_transactions t
                            WHERE t.course_offering_id = o.id AND t.learner_id = e.user_id AND t.payer_type = party
                              AND t.payment_for = 'enrolment' AND t.status <> 'cancelled')
         GROUP BY o.id, o.offering_code, o.offering_title) s), '[]'::jsonb),
    -- Proofs waiting for a decision by someone else than the sender / billed participant.
    'awaiting', CASE WHEN v_decide THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', t.id, 'reference', t.reference, 'code', o.offering_code, 'title', o.offering_title,
               'paidAt', t.paid_at, 'payerType', t.payer_type, 'payerName', t.payer_name) ORDER BY t.paid_at DESC)
        FROM public.payment_transactions t JOIN public.course_offerings o ON o.id = t.course_offering_id
       WHERE t.status = 'paid' AND t.paid_by IS DISTINCT FROM _uid AND t.learner_id IS DISTINCT FROM _uid), '[]'::jsonb)
      ELSE '[]'::jsonb END);
END $$;

REVOKE ALL ON FUNCTION public._payment_access_open(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._payment_staff_work(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._payment_staff_work(uuid) TO service_role;

COMMIT;

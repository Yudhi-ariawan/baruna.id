-- Rekomendasi reviewer (review_records) hanya ditulis lewat fungsi database
-- (temuan uji manual 1 Des 2026, CATATAN_PERBAIKAN 2cn).
--
-- Masalah:
--   1. Reviewer menyimpan draf dan menarik rekomendasi dengan menulis langsung ke
--      review_records dari browser (policy official_review_record_write FOR ALL dan
--      GRANT INSERT, UPDATE). Akibatnya reviewer bisa MENGUBAH rekomendasi yang sudah
--      dikirim (approve -> reject, alasan diganti) tanpa jejak, termasuk saat
--      permintaannya sedang diajukan dalam TNA, atau menulis status 'submitted'
--      langsung tanpa submit_review_recommendation (tanpa cek kriteria).
--   2. Menarik rekomendasi yang sudah dikirim tidak mengembalikan status pengajuan:
--      permintaan tetap 'decision_pending' ("Review substansi selesai") walau tidak
--      ada lagi rekomendasi yang berlaku.
--
-- Perbaikan:
--   * review_record_save: membuat atau mengubah DRAF milik reviewer pada penugasan
--     aktifnya; rekomendasi yang sudah dikirim tidak bisa diubah.
--   * review_record_withdraw: menarik draf atau rekomendasi terkirim milik sendiri.
--     Bila rekomendasi terkirim tinggal kurang dari yang diwajibkan, status kembali
--     'decision_pending' -> 'under_review'. Ditolak bila permintaan sedang diajukan
--     dalam TNA (request_in_tna_review) atau pengajuan sudah selesai.
--   * Tulis langsung dicabut: REVOKE INSERT, UPDATE, DELETE dan policy tulis dihapus.
--     Policy baca tidak berubah. submit_review_recommendation tetap seperti semula.
-- Aman dijalankan ulang. Jalankan setelah 20261126010000 (memakai
-- _tn_subject_in_tna_review).

CREATE OR REPLACE FUNCTION public.review_record_save(_subject_id uuid, _recommendation text, _rationale text, _criteria jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_subject public.review_subjects%ROWTYPE;
  v_asg public.review_assignments%ROWTYPE;
  v_rec public.review_records%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  -- Same role rule as the dropped policy official_review_record_write.
  IF NOT (public.has_permission(v_uid, 'academy.review') OR public.has_permission(v_uid, 'academy.verify')
          OR public.has_rbac_role(v_uid, 'admin') OR public.has_rbac_role(v_uid, 'super_admin')) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF _recommendation IS NULL OR _recommendation NOT IN ('approve', 'reject', 'request_changes') THEN
    RAISE EXCEPTION 'invalid_recommendation';
  END IF;
  IF char_length(COALESCE(_rationale, '')) > 4000 THEN RAISE EXCEPTION 'rationale_too_long'; END IF;
  SELECT * INTO v_subject FROM public.review_subjects WHERE id = _subject_id FOR UPDATE;
  IF v_subject.id IS NULL THEN RAISE EXCEPTION 'subject_not_found'; END IF;
  IF v_subject.current_status NOT IN ('under_review', 'decision_pending') THEN RAISE EXCEPTION 'subject_not_open'; END IF;
  SELECT * INTO v_asg FROM public.review_assignments
   WHERE subject_id = _subject_id AND reviewer_id = v_uid AND status = 'active'
   ORDER BY assigned_at DESC LIMIT 1;
  IF v_asg.id IS NULL THEN RAISE EXCEPTION 'assignment_not_active'; END IF;
  IF v_asg.conflict_of_interest_declared THEN RAISE EXCEPTION 'unresolved_conflict_of_interest'; END IF;
  SELECT * INTO v_rec FROM public.review_records
   WHERE subject_id = _subject_id AND reviewer_id = v_uid AND status IN ('draft', 'submitted') FOR UPDATE;
  IF v_rec.status = 'submitted' THEN RAISE EXCEPTION 'record_already_submitted'; END IF;
  IF v_rec.id IS NOT NULL THEN
    UPDATE public.review_records
       SET recommendation = _recommendation, rationale = NULLIF(btrim(COALESCE(_rationale, '')), ''),
           criteria = COALESCE(_criteria, '{}'::jsonb), assignment_id = v_asg.id
     WHERE id = v_rec.id;
    RETURN v_rec.id;
  END IF;
  INSERT INTO public.review_records (subject_id, reviewer_id, assignment_id, recommendation, rationale, criteria, status)
  VALUES (_subject_id, v_uid, v_asg.id, _recommendation, NULLIF(btrim(COALESCE(_rationale, '')), ''), COALESCE(_criteria, '{}'::jsonb), 'draft')
  RETURNING id INTO v_rec.id;
  RETURN v_rec.id;
END $$;
REVOKE ALL ON FUNCTION public.review_record_save(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_record_save(uuid, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_record_withdraw(_record_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rec public.review_records%ROWTYPE;
  v_subject public.review_subjects%ROWTYPE;
  v_left integer;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_rec FROM public.review_records WHERE id = _record_id;
  IF v_rec.id IS NULL OR v_rec.reviewer_id <> v_uid THEN RAISE EXCEPTION 'record_not_found'; END IF;
  -- Lock order: subject, then record (same as submit_review_recommendation).
  SELECT * INTO v_subject FROM public.review_subjects WHERE id = v_rec.subject_id FOR UPDATE;
  SELECT * INTO v_rec FROM public.review_records WHERE id = _record_id FOR UPDATE;
  IF v_rec.status NOT IN ('draft', 'submitted') THEN RAISE EXCEPTION 'record_not_active'; END IF;
  IF v_subject.current_status NOT IN ('under_review', 'decision_pending') THEN RAISE EXCEPTION 'subject_not_open'; END IF;
  IF v_rec.status = 'submitted' AND public._tn_subject_in_tna_review(v_subject.id) THEN
    RAISE EXCEPTION 'request_in_tna_review';
  END IF;
  UPDATE public.review_records SET status = 'withdrawn' WHERE id = _record_id;
  v_status := v_subject.current_status;
  IF v_rec.status = 'submitted' AND v_subject.current_status = 'decision_pending' THEN
    SELECT count(*) INTO v_left FROM public.review_records WHERE subject_id = v_subject.id AND status = 'submitted';
    IF v_left < v_subject.required_recommendations THEN
      UPDATE public.review_subjects SET current_status = 'under_review' WHERE id = v_subject.id;
      v_status := 'under_review';
    END IF;
  END IF;
  PERFORM public.log_governance_event('review_withdrawn', v_uid, v_subject.id, 'review_record', _record_id::text,
    jsonb_build_object('status', v_rec.status, 'subject_status', v_subject.current_status),
    jsonb_build_object('status', 'withdrawn', 'subject_status', v_status));
  RETURN jsonb_build_object('id', _record_id, 'subject_id', v_subject.id, 'status', 'withdrawn', 'subjectStatus', v_status);
END $$;
REVOKE ALL ON FUNCTION public.review_record_withdraw(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_record_withdraw(uuid) TO authenticated;

-- Tutup tulis langsung (baca tetap lewat policy yang ada).
DROP POLICY IF EXISTS official_review_record_write ON public.review_records;
DROP POLICY IF EXISTS review_records_reviewer_insert ON public.review_records;
DROP POLICY IF EXISTS review_records_reviewer_update ON public.review_records;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.review_records FROM anon, authenticated;

-- Data yang sudah terlanjur tidak konsisten: pengajuan 'decision_pending' yang
-- rekomendasi terkirimnya kurang dari yang diwajibkan kembali ke 'under_review'.
-- Pengajuan yang sedang diajukan dalam TNA tidak disentuh.
UPDATE public.review_subjects s
   SET current_status = 'under_review'
 WHERE s.current_status = 'decision_pending'
   AND s.kind = 'training_need'
   AND NOT public._tn_subject_in_tna_review(s.id)
   AND (SELECT count(*) FROM public.review_records r WHERE r.subject_id = s.id AND r.status = 'submitted') < s.required_recommendations;

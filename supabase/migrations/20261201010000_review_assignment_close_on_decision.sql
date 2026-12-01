-- Penugasan reviewer ditutup saat pengajuan selesai, dan reviewer hanya bisa ditugaskan
-- ke pengajuan yang masih terbuka (temuan 1 Des 2026, CATATAN_PERBAIKAN 2cm).
--
-- Masalah: review_assignments hanya ditutup ('completed') oleh return_for_revision. Saat
-- pengajuan diputuskan final (finalize_decision, tna_decide) atau ditarik pemohon,
-- penugasannya tetap 'active' selamanya. Sejak tombol Reassign/Cancel diperbaiki
-- (26 Nov), tombol itu jadi muncul di permintaan yang sudah disetujui. assign_reviewer
-- dan reassign_reviewer juga tidak memeriksa status pengajuan, sehingga reviewer bisa
-- ditugaskan ke permintaan yang sudah ditutup.
--
-- Perbaikan:
--   1. Trigger di review_subjects: saat status berubah ke approved/rejected, penugasan
--      aktif menjadi 'completed'; saat withdrawn/archived menjadi 'cancelled'. Trigger
--      dipakai (bukan mengubah tiap fungsi keputusan) supaya semua jalur keputusan,
--      termasuk yang ditambah kelak, ikut tertutup.
--   2. Data lama: penugasan aktif di pengajuan yang sudah selesai ikut ditutup.
--   3. _assert_reviewer_assignable (dipakai assign_reviewer dan reassign_reviewer)
--      menolak pengajuan yang tidak terbuka: 'subject_not_open'.
-- Aman dijalankan ulang.

-- 1. Tutup penugasan saat pengajuan selesai.
CREATE OR REPLACE FUNCTION public._close_review_assignments_on_final()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.review_assignments
     SET status = CASE WHEN NEW.current_status IN ('withdrawn', 'archived') THEN 'cancelled' ELSE 'completed' END
   WHERE subject_id = NEW.id AND status = 'active';
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._close_review_assignments_on_final() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS review_subject_close_assignments_trg ON public.review_subjects;
CREATE TRIGGER review_subject_close_assignments_trg
  AFTER UPDATE OF current_status ON public.review_subjects
  FOR EACH ROW
  WHEN (NEW.current_status IN ('approved', 'rejected', 'withdrawn', 'archived')
        AND OLD.current_status IS DISTINCT FROM NEW.current_status)
  EXECUTE FUNCTION public._close_review_assignments_on_final();

-- 2. Data lama.
UPDATE public.review_assignments a
   SET status = CASE WHEN s.current_status IN ('withdrawn', 'archived') THEN 'cancelled' ELSE 'completed' END
  FROM public.review_subjects s
 WHERE s.id = a.subject_id
   AND a.status = 'active'
   AND s.current_status IN ('approved', 'rejected', 'withdrawn', 'archived');

-- 3. Reviewer hanya untuk pengajuan yang masih terbuka (isi lain sama dengan 20261021020000).
CREATE OR REPLACE FUNCTION public._assert_reviewer_assignable(_subject_id uuid, _reviewer_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_subject public.review_subjects%ROWTYPE;
BEGIN
  SELECT * INTO v_subject FROM public.review_subjects WHERE id = _subject_id;
  IF v_subject.id IS NULL THEN RAISE EXCEPTION 'subject_not_found'; END IF;
  IF v_subject.kind IN ('expert', 'module', 'knowledge_resource') THEN
    RAISE EXCEPTION 'use_kind_specific_review: % ditinjau dan diputuskan lewat alur khususnya', v_subject.kind;
  END IF;
  IF v_subject.current_status NOT IN ('pending', 'under_review', 'decision_pending') THEN
    RAISE EXCEPTION 'subject_not_open: pengajuan sudah selesai (%), reviewer tidak bisa ditugaskan atau diganti', v_subject.current_status;
  END IF;
  IF _reviewer_id IS NULL OR NOT public.has_role(_reviewer_id, 'qa_reviewer') THEN
    RAISE EXCEPTION 'reviewer_role_required: akun yang ditugaskan bukan reviewer aktif';
  END IF;
  IF _reviewer_id = v_subject.submitted_by THEN
    RAISE EXCEPTION 'reviewer_is_submitter: pengaju tidak boleh meninjau pengajuannya sendiri';
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public._assert_reviewer_assignable(uuid, uuid) FROM PUBLIC, anon, authenticated;

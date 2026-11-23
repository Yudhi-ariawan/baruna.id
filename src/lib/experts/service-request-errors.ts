/**
 * Maps exception codes raised by the service-request / trainer-application RPCs
 * to messages people can act on. Unknown messages pass through unchanged.
 */
const FRIENDLY: Array<[RegExp, string]> = [
  [/stale_request/, "Data permintaan ini baru saja diubah oleh pengguna lain. Muat ulang lalu coba lagi."],
  [/invalid_transition/, "Aksi ini tidak berlaku untuk status permintaan saat ini. Muat ulang halaman."],
  [/request_not_respondable/, "Permintaan ini sudah ditutup sehingga tidak dapat ditanggapi lagi."],
  [/request_not_awaiting_information/, "Permintaan ini tidak sedang menunggu informasi dari Anda."],
  [/request_not_cancellable/, "Permintaan yang sudah selesai atau ditolak tidak dapat dibatalkan."],
  [/request_not_found/, "Permintaan tidak ditemukan atau Anda tidak memiliki akses."],
  [/decline_reason_required/, "Tuliskan alasan menolak (minimal 5 karakter) agar tim BARUNA bisa mencarikan expert lain."],
  [/(reply_message_required|info_request_message_required|message_required)/, "Pesan wajib diisi (minimal 5 karakter)."],
  [/message_too_long|reply_message_too_long|note_too_long/, "Pesan terlalu panjang (maksimal 2.000 karakter)."],
  [/cannot_process_own_request/, "Anda tidak dapat memproses permintaan yang Anda ajukan sendiri."],
  [/conflict_of_interest/, "Konflik kepentingan: expert tersebut adalah pemohon permintaan ini."],
  [/expert_has_no_active_portal/, "Expert ini belum berstatus trainer aktif sehingga tidak dapat menerima permintaan."],
  [/expert_not_available/, "Profil expert tidak tersedia (belum tayang atau diarsipkan)."],
  [/expert_required/, "Pilih expert terlebih dahulu."],
  [/activity_title_required/, "Judul kegiatan wajib diisi untuk mencatat riwayat fasilitasi."],
  [/active_trainer_required/, "Fitur ini hanya untuk trainer aktif."],
  [/verified_expert_required/, "Hanya expert terverifikasi yang dapat mengajukan kualifikasi trainer."],
  [/already_active_trainer/, "Anda sudah berstatus trainer aktif."],
  [/application_not_pending/, "Pengajuan ini sudah tidak menunggu keputusan."],
  [/application_already_decided/, "Pengajuan ini sudah diputuskan sebelumnya."],
  [/self_approval_forbidden/, "Anda tidak dapat memutuskan pengajuan milik sendiri."],
  [/rejection_reason_required/, "Alasan penolakan wajib diisi (minimal 5 karakter)."],
  [/expert_not_published/, "Profil expert tidak aktif (diarsipkan). Pulihkan profil terlebih dahulu."],
  // Penugasan Expert #4a/#4b (migrations 20261123030000, 20261123040000).
  [/direct_assign_disabled/, "Penugasan langsung tidak lagi tersedia: usulkan kandidat, lalu Approver/Admin lain menyetujui."],
  [/expert_unavailable_on_dates/, "Expert ini mencatat tidak tersedia pada tanggal kegiatan. Pilih expert lain atau ubah tanggal."],
  [/activity_dates_required/, "Tetapkan tanggal kegiatan terlebih dahulu."],
  [/activity_dates_in_past/, "Tanggal kegiatan tidak boleh sebelum hari ini."],
  [/activity_dates_too_long/, "Rentang tanggal kegiatan paling lama satu tahun."],
  [/activity_dates_invalid/, "Tanggal selesai tidak boleh sebelum tanggal mulai."],
  [/candidates_count_invalid/, "Usulkan 1 sampai 3 kandidat expert."],
  [/candidates_duplicate/, "Expert yang sama diusulkan lebih dari sekali."],
  [/candidate_reason_required/, "Tuliskan alasan untuk setiap kandidat (minimal 10 karakter)."],
  [/candidate_not_found/, "Kandidat ini sudah tidak menunggu keputusan. Muat ulang halaman."],
  [/menunggu persetujuan/, "Tanggal tidak dapat diubah saat usulan menunggu persetujuan. Kembalikan usulan bila tanggal perlu diubah."],
  [/menutup permintaan adalah keputusan/, "Menolak atau membatalkan permintaan adalah keputusan Approver/Admin."],
  [/langkah ini dijalankan Operator/, "Langkah ini dijalankan Operator/Admin."],
  [/period_dates_invalid/, "Tanggal selesai tidak boleh sebelum tanggal mulai."],
  [/period_in_past/, "Periode yang sudah lewat tidak perlu dicatat."],
  [/period_too_long/, "Satu periode paling lama satu tahun; catat beberapa periode bila perlu."],
  [/period_reason_too_long/, "Keterangan paling banyak 200 karakter."],
  [/too_many_periods/, "Maksimal 50 periode yang belum lewat. Hapus periode yang tidak berlaku lagi."],
  [/availability_window_invalid/, "\"Tersedia sampai\" tidak boleh sebelum \"Tersedia mulai\"."],
  [/invalid_availability_status|invalid_availability_mode|invalid_visibility/, "Pilihan ketersediaan tidak dikenal. Muat ulang halaman."],
  [/invalid_hours_per_month/, "Jam per bulan harus 0 sampai 300."],
  [/availability_notes_too_long/, "Catatan paling banyak 500 karakter."],
  [/forbidden|42501/, "Anda tidak memiliki hak akses untuk aksi ini."],
];

export function toFriendlyServiceError(message: string): string {
  for (const [pattern, friendly] of FRIENDLY) {
    if (pattern.test(message)) return friendly;
  }
  return message;
}

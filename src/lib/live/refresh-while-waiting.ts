// ============================================================================
// Refresh otomatis selama pengguna menunggu keputusan orang lain (CATATAN 2dv).
// ----------------------------------------------------------------------------
// Pendaftaran pelatihan sudah langsung berubah lewat Supabase Realtime
// (use-live-updates.ts). Keputusan lain (sertifikat modul, pembayaran, TNA, peran,
// lamaran trainer, Knowledge Hub, klaim profil, pembaruan modul) dibaca dari tabel
// yang tidak dibuka untuk browser, jadi halaman yang sedang menampilkan status
// "menunggu" mengecek ulang sendiri. Hanya selama menunggu dan hanya saat tab
// terlihat (TanStack Query tidak memanggil interval di tab tersembunyi), sehingga
// beban ke Supabase tetap kecil. Lapisan cadangan: lonceng notifikasi (Navbar)
// memuat ulang halaman yang terbuka setiap kali ada notifikasi baru.
// ============================================================================

/** Selang cek ulang saat menunggu keputusan. */
export const WAITING_REFRESH_MS = 15_000;

/**
 * Opsi useQuery: cek ulang tiap 15 detik selama `isWaiting(data)` benar, berhenti
 * sendiri begitu keputusan datang, dan cek ulang saat jendela kembali difokuskan.
 */
export function refreshWhileWaiting<T>(isWaiting: (data: T) => boolean) {
  return {
    refetchOnWindowFocus: true,
    refetchInterval: (query: { state: { data: T | undefined } }) => {
      const data = query.state.data;
      if (data === undefined) return false;
      try {
        return isWaiting(data) ? WAITING_REFRESH_MS : false;
      } catch {
        return false;
      }
    },
  } as const;
}

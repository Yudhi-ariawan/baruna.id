// Sertifikat modul mandiri: tipe, kolom identitas, dan pesan galat (tanpa impor,
// diuji langsung dengan Node). Aturan ada di migrasi 20261203020000.

export type ModuleCertificateStatus = "none" | "pending_review" | "data_fix" | "approved";

/** Identitas yang tercetak di sertifikat (dari biodata resmi peserta). */
export type CertificateIdentity = {
  nama: string;
  nip: string;
  tempatLahir: string;
  tanggalLahir: string;
  jabatan: string;
  pangkatGolongan: string;
  instansiUnitKerja: string;
  unitEselon1?: string;
  fotoUrl?: string | null;
};

/** Kolom yang boleh diperbaiki peserta di layar periksa identitas. */
export const CERTIFICATE_IDENTITY_FIELDS = [
  "nama",
  "nip",
  "tempatLahir",
  "tanggalLahir",
  "jabatan",
  "pangkatGolongan",
  "instansiUnitKerja",
] as const;
export type CertificateIdentityField = (typeof CERTIFICATE_IDENTITY_FIELDS)[number];

export const IDENTITY_LABEL: Record<CertificateIdentityField, string> = {
  nama: "Nama lengkap (dengan gelar)",
  nip: "NIP / Nomor identitas",
  tempatLahir: "Tempat lahir",
  tanggalLahir: "Tanggal lahir",
  jabatan: "Jabatan",
  pangkatGolongan: "Pangkat / golongan",
  instansiUnitKerja: "Instansi / unit kerja",
};

export type MyModuleCertificate = {
  passed: boolean;
  score: number | null;
  passedAt: string | null;
  status: ModuleCertificateStatus;
  /** Identitas yang diajukan (dibekukan saat disetujui). */
  submittedIdentity: CertificateIdentity | null;
  /** Identitas di biodata sekarang (untuk diperiksa sebelum mengajukan). */
  currentIdentity: CertificateIdentity | null;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  certificateNumber: string | null;
  issuedAt: string | null;
  /** Judul modul dan JP yang dibekukan saat terbit (null sebelum terbit). */
  issuedModuleTitle: string | null;
  issuedHours: number | null;
};

export type ModuleCompletionItem = {
  id: string;
  status: Exclude<ModuleCertificateStatus, "none">;
  updatedAt: string;
  submittedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  decidedBy: string | null;
  accountName: string | null;
  mine: boolean;
  identity: CertificateIdentity;
  identityChanged: boolean;
  moduleId: string;
  moduleTitle: string;
  hours: number | null;
  score: number | null;
  passedAt: string | null;
  certificateNumber: string | null;
  issuedAt: string | null;
};

export type ModuleCompletionOverview = {
  canDecide: boolean;
  counts: Record<Exclude<ModuleCertificateStatus, "none">, number>;
  items: ModuleCompletionItem[];
};

const norm = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ");

/** Apakah perbaikan peserta mengubah salah satu kolom identitas sertifikat? */
export function identityDiffers(a: Partial<CertificateIdentity> | null, b: Partial<CertificateIdentity> | null): boolean {
  return CERTIFICATE_IDENTITY_FIELDS.some((k) => norm(a?.[k]) !== norm(b?.[k]));
}

/** Hanya kolom yang benar-benar berubah (yang dikirim ke server). */
export function identityEdits(
  current: Partial<CertificateIdentity> | null,
  form: Partial<Record<CertificateIdentityField, string>>,
): Partial<Record<CertificateIdentityField, string>> {
  const out: Partial<Record<CertificateIdentityField, string>> = {};
  for (const k of CERTIFICATE_IDENTITY_FIELDS) {
    if (form[k] !== undefined && norm(form[k]) !== norm(current?.[k])) out[k] = norm(form[k]);
  }
  return out;
}

/** Pemeriksaan isian di layar (server dan database memeriksa ulang). */
export function identityFormErrors(form: Partial<Record<CertificateIdentityField, string>>): Partial<Record<CertificateIdentityField, string>> {
  const e: Partial<Record<CertificateIdentityField, string>> = {};
  const v = (k: CertificateIdentityField) => norm(form[k]);
  if (v("nama").length < 2) e.nama = "Nama wajib diisi.";
  else if (/\d/.test(v("nama"))) e.nama = "Nama tidak boleh berisi angka.";
  if (v("nip").length < 3) e.nip = "NIP/Nomor identitas wajib diisi.";
  else if (!/^[0-9A-Za-z./ -]+$/.test(v("nip"))) e.nip = "NIP hanya boleh berisi angka, huruf, titik, garis miring, atau tanda hubung.";
  if (v("tempatLahir").length < 2) e.tempatLahir = "Tempat lahir wajib diisi.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v("tanggalLahir"))) e.tanggalLahir = "Tanggal lahir wajib diisi.";
  if (v("jabatan").length < 2) e.jabatan = "Jabatan wajib diisi.";
  if (v("pangkatGolongan").length < 2) e.pangkatGolongan = "Pangkat/golongan wajib diisi.";
  if (v("instansiUnitKerja").length < 2) e.instansiUnitKerja = "Instansi/unit kerja wajib diisi.";
  return e;
}

const ERRORS: Record<string, string> = {
  forbidden: "Akun Anda tidak berwenang untuk tindakan ini.",
  authentication_required: "Sesi login berakhir. Silakan masuk kembali.",
  module_not_found: "Modul tidak ditemukan.",
  module_not_passed: "Sertifikat hanya bisa diajukan setelah lulus kuis akhir modul.",
  biodata_required: "Biodata peserta belum ada. Lengkapi biodata di halaman Biodata Peserta, lalu ajukan sertifikat.",
  certificate_already_issued: "Sertifikat modul ini sudah terbit.",
  completion_not_found: "Data pengajuan tidak ditemukan. Muat ulang halaman.",
  completion_self_decision_forbidden: "Pengajuan Anda sendiri harus diputuskan Approver/Admin lain.",
  completion_already_decided: "Pengajuan ini sudah disetujui.",
  completion_not_pending: "Pengajuan ini sedang menunggu perbaikan data dari peserta.",
  completion_stale: "Data baru saja berubah di perangkat atau oleh orang lain. Muat ulang lalu ulangi.",
  completion_note_required: "Tuliskan data yang perlu diperbaiki (minimal 5 karakter).",
  completion_note_too_long: "Catatan maksimal 2.000 karakter.",
  completion_decision_invalid: "Keputusan tidak dikenal.",
  completion_status_invalid: "Status tidak dikenal.",
  completion_selection_empty: "Pilih minimal satu pengajuan.",
  completion_selection_too_many: "Maksimal 200 pengajuan sekali proses.",
};

export function certificateErrorText(code: string): string {
  // Longest matching key wins ("completion_self_decision_forbidden" is not "forbidden").
  const key = Object.keys(ERRORS)
    .filter((k) => code.includes(k))
    .sort((a, b) => b.length - a.length)[0];
  if (key) return ERRORS[key];
  if (/Could not find the function|schema cache|module_completions/.test(code)) {
    return "Sertifikat modul membutuhkan migrasi database 20261203020000. Jalankan supabase/check_migrations.sql.";
  }
  return code;
}

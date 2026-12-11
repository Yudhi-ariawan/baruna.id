// Saran uji coba LMS (sementara, CATATAN 2dw; migrasi 20261211010000). Pilihan, validasi,
// pesan galat, dan CSV untuk Konsol. Tanpa impor server; diuji dengan Node
// (test:lms-feedback). Nilai pilihan sama dengan CHECK di database.
// Relative .ts imports so Node can load this file directly in the unit test.
import { csvTable } from "../reports/management-report.ts";
import { wibDateTime } from "../admin/quiz-scores-csv.ts";

export const FEEDBACK_RATINGS = [
  { value: 5, label: "Sangat baik" },
  { value: 4, label: "Baik" },
  { value: 3, label: "Cukup" },
  { value: 2, label: "Kurang" },
  { value: 1, label: "Sangat kurang" },
] as const;

/**
 * Formal 1-5 scale (Sangat kurang … Sangat baik) in the popup and the console. No
 * emoji or stars: BARUNA is a government platform (pemilik proyek, 11 Des).
 * Label of the nearest whole rating, e.g. an average of 4.3 → "Baik".
 */
export function nearestRatingLabel(rating: number | null): string {
  if (rating === null) return "";
  const v = Math.min(5, Math.max(1, Math.round(rating)));
  return FEEDBACK_RATINGS.find((r) => r.value === v)?.label ?? "";
}

/** Count per rating 5..1 (for the console's distribution bars). */
export function ratingDistribution(items: Array<{ rating: number }>): Array<{ value: number; label: string; n: number }> {
  return [5, 4, 3, 2, 1].map((v) => ({
    value: v,
    label: FEEDBACK_RATINGS.find((r) => r.value === v)?.label ?? "",
    n: items.filter((i) => i.rating === v).length,
  }));
}

export const FEEDBACK_AREAS = [
  { value: "none", label: "Tidak ada masalah" },
  { value: "login", label: "Login atau daftar akun" },
  { value: "video", label: "Video pembelajaran" },
  { value: "video_quiz", label: "Kuis sela di video" },
  { value: "final_quiz", label: "Kuis akhir" },
  { value: "certificate", label: "Sertifikat" },
  { value: "navigation", label: "Tampilan dan navigasi" },
  { value: "speed", label: "Kecepatan atau koneksi" },
  { value: "other", label: "Lainnya" },
] as const;
export type FeedbackArea = (typeof FEEDBACK_AREAS)[number]["value"];

export const FEEDBACK_DEVICES = [
  { value: "laptop", label: "Laptop / PC" },
  { value: "android", label: "HP Android" },
  { value: "iphone", label: "iPhone / iPad" },
  { value: "tablet", label: "Tablet" },
] as const;
export type FeedbackDevice = (typeof FEEDBACK_DEVICES)[number]["value"];

export const FEEDBACK_TEXT_MAX = 2000;

export type FeedbackDraft = {
  rating: number | null;
  problemArea: FeedbackArea | "";
  problem: string;
  suggestion: string;
  device: FeedbackDevice | "";
};
export const emptyFeedback = (): FeedbackDraft => ({ rating: null, problemArea: "", problem: "", suggestion: "", device: "" });

/**
 * Field → message; empty when the draft can be sent. Same rules as lms_feedback_submit
 * (migration 20261211020000): only the rating is required, every text is optional.
 */
export function feedbackErrors(d: FeedbackDraft): Partial<Record<keyof FeedbackDraft, string>> {
  const e: Partial<Record<keyof FeedbackDraft, string>> = {};
  if (d.rating === null || !FEEDBACK_RATINGS.some((r) => r.value === d.rating)) e.rating = "Pilih penilaian 1–5 untuk mengirim.";
  if (d.suggestion.trim().length > FEEDBACK_TEXT_MAX) e.suggestion = `Saran maksimal ${FEEDBACK_TEXT_MAX} karakter.`;
  if (d.problem.length > FEEDBACK_TEXT_MAX) e.problem = `Kendala maksimal ${FEEDBACK_TEXT_MAX} karakter.`;
  return e;
}

const ERRORS: Array<[RegExp, string]> = [
  [/lms_feedback_closed/, "Pengumpulan saran sudah ditutup. Terima kasih."],
  [/lms_feedback_limit/, "Anda sudah mengirim 3 saran dalam 24 jam terakhir. Terima kasih atas masukannya!"],
  [/lms_feedback_rating_invalid/, "Pilih penilaian 1–5."],
  [/lms_feedback_suggestion_invalid/, `Saran maksimal ${FEEDBACK_TEXT_MAX} karakter (sebelum migrasi 20261211020000: minimal 5 karakter).`],
  [/lms_feedback_problem_invalid/, `Kendala maksimal ${FEEDBACK_TEXT_MAX} karakter.`],
  [/lms_feedback_choice_invalid/, "Pilihan tidak dikenal. Muat ulang halaman lalu coba lagi."],
  [/authentication_required/, "Sesi login berakhir. Masuk lagi untuk mengirim saran."],
  [/forbidden|42501/, "Akun Anda tidak berwenang membuka saran uji coba."],
  [/Could not find the function|schema cache|does not exist/, "Fitur saran membutuhkan migrasi database 20261211010000. Jalankan supabase/check_migrations.sql."],
];
export function feedbackErrorText(message: string): string {
  for (const [p, t] of ERRORS) if (p.test(message)) return t;
  return `Gagal memproses saran: ${message}`;
}
export const isFeedbackMigrationMissing = (message: string) => /Could not find the function|schema cache|does not exist/.test(message);

export type FeedbackItem = {
  id: string;
  createdAt: string;
  rating: number;
  problemArea: FeedbackArea | null;
  problem: string | null;
  suggestion: string | null;
  device: FeedbackDevice | null;
  moduleId: string | null;
  moduleTitle: string | null;
  name: string | null;
  email: string | null;
};
export type FeedbackList = { popupEnabled: boolean; canToggle: boolean; total: number; items: FeedbackItem[] };
export type FeedbackState = {
  popupEnabled: boolean;
  name: string | null;
  email: string | null;
  sentCount: number;
  sentToday: number;
  limitPerDay: number;
};

const label = <T extends { value: string | number; label: string }>(list: readonly T[], v: unknown) =>
  list.find((x) => x.value === v)?.label ?? "";
export const areaLabel = (v: unknown) => label(FEEDBACK_AREAS, v);
export const deviceLabel = (v: unknown) => label(FEEDBACK_DEVICES, v);
export const ratingLabel = (v: unknown) => {
  const l = label(FEEDBACK_RATINGS, v);
  return l ? `${v} - ${l}` : "";
};

/** Average rating with one decimal, null without items. */
export function averageRating(items: Array<{ rating: number }>): number | null {
  if (!items.length) return null;
  return Math.round((items.reduce((a, b) => a + b.rating, 0) / items.length) * 10) / 10;
}

export function feedbackCsv(items: FeedbackItem[], generatedAt: string): string {
  return csvTable([
    ["Saran Uji Coba LMS - BARUNA"],
    ["Diunduh (WIB)", wibDateTime(generatedAt)],
    ["Jumlah saran", items.length],
    [],
    ["No", "Waktu (WIB)", "Nama", "Email", "Modul", "Penilaian", "Bagian bermasalah", "Kendala", "Saran", "Perangkat"],
    ...items.map((f, i) => [
      i + 1, wibDateTime(f.createdAt), f.name ?? "", f.email ?? "", f.moduleTitle ?? "",
      ratingLabel(f.rating), areaLabel(f.problemArea), f.problem ?? "", f.suggestion ?? "", deviceLabel(f.device),
    ]),
  ]);
}

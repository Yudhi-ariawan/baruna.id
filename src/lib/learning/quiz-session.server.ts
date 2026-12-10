// ============================================================================
// Sesi kuis akhir modul — pemanggil fungsi database (server saja).
// Fungsi module_quiz_session_* (migrasi 20261209010000) hanya untuk service role;
// id pengguna selalu dari sesi masuk (requireSupabaseAuth), tidak dari browser.
// ============================================================================
import { COURSE_ACCESS_DENIED_MESSAGE } from "./course-access.server";
import { rpcWithNetworkRetry } from "@/lib/supabase-rpc-retry.server";

export const QUIZ_SESSION_MIGRATION_MESSAGE =
  "Fitur sesi kuis membutuhkan migrasi database 20261209010000 dan 20261209020000. Jalankan supabase/check_migrations.sql.";

export const QUIZ_ATTEMPTS_EXHAUSTED_MESSAGE = "Kesempatan mengerjakan kuis ini sudah habis.";

const ERRORS: Array<[RegExp, string]> = [
  [/module_quiz_extend.*(schema cache|Could not find)|(schema cache|Could not find).*module_quiz_extend/,
    "Tambah waktu membutuhkan migrasi database 20261209040000. Jalankan supabase/check_migrations.sql."],
  [/Could not find the function|schema cache/, QUIZ_SESSION_MIGRATION_MESSAGE],
  [/module_access_denied/, COURSE_ACCESS_DENIED_MESSAGE],
  [/module_not_published/, "Modul tidak ditemukan atau tidak sedang tayang."],
  [/quiz_video_not_done/, "Tonton video pembelajaran sampai selesai (termasuk kuis sela) sebelum mengerjakan kuis akhir."],
  [/quiz_question_count_invalid/, "Modul ini belum memiliki kuis resmi dari trainer."],
  [/quiz_answer_invalid/, "Jawaban tidak sesuai dengan soal. Muat ulang halaman lalu lanjutkan."],
  [/quiz_attempts_exhausted/, QUIZ_ATTEMPTS_EXHAUSTED_MESSAGE],
  [/quiz_not_open_yet/, "Kuis ini belum dibuka. Tunggu sampai jadwal buka."],
  [/quiz_closed/, "Jadwal kuis ini sudah ditutup."],
  [/quiz_schedule_order/, "Jam tutup harus sesudah jam buka."],
  [/quiz_schedule_stale/, "Jadwal baru saja diubah (mungkin oleh admin lain atau klik ganda). Data terbaru sudah dimuat; periksa lalu tambah waktu lagi bila masih perlu."],
  [/quiz_extend_minutes_invalid/, "Tambahan waktu harus 1–180 menit."],
  [/module_not_found/, "Modul tidak ditemukan."],
];

export function toFriendlyQuizSessionError(message: string): string {
  for (const [pattern, text] of ERRORS) if (pattern.test(message)) return text;
  return `Gagal memproses sesi kuis: ${message}`;
}

/** True bila galat berarti fungsi database belum ada (migrasi belum dijalankan). */
export function isMissingQuizSessionFunction(message: string): boolean {
  return /Could not find the function|schema cache/.test(message);
}

/**
 * Safe to repeat when the network to Supabase drops for a moment (simulation 10 Des,
 * CATATAN 2du): the status is a read and a save writes the same answer again.
 */
const RETRY_ON_NETWORK = new Set(["module_quiz_status", "module_quiz_session_save"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function callQuizSessionRpc<T>(supabaseAdmin: any, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpcWithNetworkRetry(supabaseAdmin, fn, args, RETRY_ON_NETWORK.has(fn) ? 3 : 1);
  if (error) throw new Error(toFriendlyQuizSessionError(String(error.message ?? "")));
  return data as T;
}

export type QuizSessionFinish = {
  found: boolean;
  /** The module has an open/close schedule (migration 20261209030000). */
  scheduled?: boolean;
  sessionId?: string;
  questionCount?: number;
  answers?: Record<string, number>;
  timeUp?: boolean;
  late?: boolean;
};

/**
 * Menutup sesi terbuka untuk dinilai. null bila migrasi belum dijalankan (penilaian
 * lama tetap berjalan untuk modul tanpa batas waktu).
 */
export async function finishQuizSession(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  userId: string,
  moduleId: string,
): Promise<QuizSessionFinish | null> {
  const { data, error } = await supabaseAdmin.rpc("module_quiz_session_finish", { _uid: userId, _module_id: moduleId });
  if (error) {
    const message = String(error.message ?? "");
    if (isMissingQuizSessionFunction(message)) return null;
    throw new Error(toFriendlyQuizSessionError(message));
  }
  return (data ?? { found: false }) as QuizSessionFinish;
}

/** Membuka kembali sesi bila penilaian gagal dicatat, supaya jawaban tidak hilang. */
export async function reopenQuizSession(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  userId: string,
  sessionId: string,
): Promise<void> {
  try {
    await supabaseAdmin.rpc("module_quiz_session_reopen", { _uid: userId, _session_id: sessionId });
  } catch {
    /* best effort: the original error is what the participant needs to see */
  }
}

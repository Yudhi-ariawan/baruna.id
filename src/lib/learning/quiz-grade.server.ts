// ============================================================================
// Inti penilaian kuis akhir modul trainer (server saja).
// ----------------------------------------------------------------------------
// Dipakai dua jalur yang harus memberi nilai identik:
//   * gradePublishedModuleQuiz   - peserta menekan Kirim / waktu habis di browser;
//   * finalizeExpiredQuizSessions - Admin/Operator menilai sesi yang ditinggal
//     (laptop mati, tab ditutup) dari jawaban yang sudah tersimpan di server.
// Kunci jawaban (module_quiz_answer_keys) hanya dibaca di sini, dengan service role.
// ============================================================================
import type { ParsedQuizQuestion } from "./published-module.server";
import type { QuizOrder } from "./quiz-shuffle";

export type QuizKey = Record<string, unknown>;

export type QuizGradingContext = {
  moduleId: string;
  title: string | null;
  hours: string | number | null;
  questions: ParsedQuizQuestion[];
  keyAt: Map<number, QuizKey>;
  passingScore: number;
  timeLimit: number | null;
  maxAttempts: number | null;
  showReview: boolean;
};

export type QuizQuestionResult = { correct: boolean; correctAnswer: number; explanation: string | null };

export type QuizScore = {
  results: QuizQuestionResult[];
  correctCount: number;
  score: number;
  passed: boolean;
};

/**
 * Modul tayang, soal resmi, dan kunci lengkap. Melempar galat yang bisa dibaca
 * sebelum sesi apa pun ditutup, sehingga modul tanpa kunci tidak memakan percobaan.
 */
export async function loadQuizGradingContext(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  moduleId: string,
): Promise<QuizGradingContext> {
  const { parseQuizQuestions, publishedQuizSource } = await import("./published-module.server");
  const { parseQuizTimeLimit, parseQuizMaxAttempts, parseShowReview } = await import("./quiz-session");

  const { data: mod, error: modErr } = await supabaseAdmin
    .from("module_registry")
    .select("id, title, estimated_learning_hours, current_status, visibility, metadata, assessment_approach")
    .eq("id", moduleId)
    .maybeSingle();
  if (modErr) throw new Error(`Gagal memuat modul: ${modErr.message}`);
  if (!mod || mod.current_status !== "published" || mod.visibility !== "public") {
    throw new Error("Modul tidak ditemukan atau tidak sedang tayang.");
  }

  const questions = parseQuizQuestions(publishedQuizSource(mod as Record<string, unknown>));
  if (!questions?.length) throw new Error("Modul ini belum memiliki kuis resmi dari trainer.");

  const { data: keyRow, error: keyErr } = await supabaseAdmin
    .from("module_quiz_answer_keys")
    .select("questions")
    .eq("module_id", moduleId)
    .maybeSingle();
  if (keyErr) throw new Error(`Gagal memuat kunci jawaban: ${keyErr.message}`);
  const keys = Array.isArray(keyRow?.questions) ? (keyRow.questions as QuizKey[]) : [];
  const keyAt = new Map(keys.map((k) => [Number(k.index), k]));
  // A missing key must not silently grade every question against option A.
  for (const q of questions) {
    const key = keyAt.get(q.rawIndex);
    if (!key || !Number.isInteger(Number(key.correctAnswer))) {
      throw new Error("Kunci jawaban kuis modul ini belum tersedia. Hubungi admin BARUNA.");
    }
  }

  const assessment = (mod.assessment_approach as Record<string, unknown>) ?? {};
  const rawPassing = Number(assessment.passing_score ?? 70);
  return {
    moduleId,
    title: typeof mod.title === "string" ? mod.title : null,
    hours: (mod.estimated_learning_hours as string | number | null | undefined) ?? null,
    questions,
    keyAt,
    passingScore: Number.isFinite(rawPassing) ? Math.min(100, Math.max(0, Math.round(rawPassing))) : 70,
    timeLimit: parseQuizTimeLimit(assessment.time_limit_minutes),
    maxAttempts: parseQuizMaxAttempts(assessment.max_attempts),
    showReview: parseShowReview(assessment.show_review),
  };
}

/** Nilai menurut urutan yang dilihat peserta (posisi tampilan i); soal kosong = salah. */
export async function scoreQuizAnswers(
  ctx: QuizGradingContext,
  order: QuizOrder,
  answers: Array<number | null | undefined>,
): Promise<QuizScore> {
  const { toDisplayChoice, toOriginalChoice } = await import("./quiz-shuffle");
  const results = order.questions.map((orig, i) => {
    const q = ctx.questions[orig];
    const key = ctx.keyAt.get(q.rawIndex)!;
    const correctOriginal = Math.max(0, Math.min(q.options.length - 1, Number(key.correctAnswer)));
    const picked = answers[i];
    return {
      correct: picked !== null && picked !== undefined && toOriginalChoice(order, i, picked) === correctOriginal,
      correctAnswer: toDisplayChoice(order, i, correctOriginal),
      explanation: typeof key.explanation === "string" && key.explanation.trim() ? key.explanation.trim() : null,
    };
  });
  const correctCount = results.filter((r) => r.correct).length;
  const score = Math.round((correctCount / results.length) * 100);
  return { results, correctCount, score, passed: score >= ctx.passingScore };
}

// ============================================================================
// Sesi kuis akhir modul — server functions untuk ruang belajar peserta.
// ----------------------------------------------------------------------------
// PB-ACA-04 (Slide 23): "Buat Assessment Attempt" -> "Simpan Assessment Submission".
// Mulai, lanjutkan setelah refresh, dan simpan jawaban per soal. Penilaian tetap di
// gradePublishedModuleQuiz (learning.functions.ts), yang menutup sesi ini.
// Hak akses, tenggat, dan penolakan jawaban terlambat diputuskan database
// (migrasi 20261209010000).
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeQuizSession, normalizeQuizStatus, type QuizSessionState, type QuizStatus } from "./quiz-session";

const ModuleRef = z.object({ moduleId: z.string().uuid() });

/**
 * Halaman pembuka kuis: percobaan terpakai, batas percobaan (migrasi 20261209020000),
 * status lulus, dan sesi yang bisa dilanjutkan (null bila belum mulai). Tidak memulai waktu.
 */
export const getModuleQuizStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => ModuleRef.parse(d))
  .handler(async ({ data, context }): Promise<QuizStatus> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { callQuizSessionRpc } = await import("./quiz-session.server");
    const [raw, attempts] = await Promise.all([
      callQuizSessionRpc<unknown>(supabaseAdmin, "module_quiz_status", {
        _uid: context.userId,
        _module_id: data.moduleId,
      }),
      // The participant's own recorded scores, so the score stays visible after a reload
      // (also when no attempt is left). Never anyone else's rows.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabaseAdmin as any)
        .from("module_quiz_attempts")
        .select("score, passed, created_at")
        .eq("user_id", context.userId)
        .eq("module_code", data.moduleId)
        .order("created_at", { ascending: true })
        .limit(50),
    ]);
    const status = normalizeQuizStatus(raw);
    const rows = ((attempts?.data ?? []) as Array<{ score: number; passed: boolean }>).filter((r) => Number.isFinite(Number(r.score)));
    status.scores = rows.length
      ? {
          last: Number(rows[rows.length - 1].score),
          best: Math.max(...rows.map((r) => Number(r.score))),
          passingAttempt: rows.some((r) => r.passed),
        }
      : null;
    return status;
  });

/**
 * Mulai kuis (atau lanjutkan sesi yang sama). Jumlah soal dihitung server dari kuis
 * resmi modul yang tayang, bukan dari browser.
 */
export const startModuleQuizSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => ModuleRef.parse(d))
  .handler(async ({ data, context }): Promise<QuizSessionState> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { parseQuizQuestions, publishedQuizSource } = await import("./published-module.server");
    const { callQuizSessionRpc } = await import("./quiz-session.server");
    const { data: mod, error } = await supabaseAdmin
      .from("module_registry")
      .select("id, metadata, assessment_approach, current_status, visibility")
      .eq("id", data.moduleId)
      .maybeSingle();
    if (error) throw new Error(`Gagal memuat modul: ${error.message}`);
    if (!mod || mod.current_status !== "published" || mod.visibility !== "public") {
      throw new Error("Modul tidak ditemukan atau tidak sedang tayang.");
    }
    const count = parseQuizQuestions(publishedQuizSource(mod as unknown as Record<string, unknown>))?.length ?? 0;
    if (count < 1) throw new Error("Modul ini belum memiliki kuis resmi dari trainer.");

    const raw = await callQuizSessionRpc<unknown>(supabaseAdmin, "module_quiz_session_open", {
      _uid: context.userId,
      _module_id: data.moduleId,
      _question_count: count,
    });
    const session = normalizeQuizSession(raw);
    if (!session) throw new Error("Sesi kuis tidak dapat dibuat. Muat ulang halaman lalu coba lagi.");
    return session;
  });

export type QuizSaveResult = {
  saved: boolean;
  reason?: "no_session" | "time_up";
  serverNow?: string;
  /** Effective deadline now (null = none); it moves when the admin adds time. */
  deadlineAt?: string | null;
};

/**
 * Simpan satu jawaban (index + choice, posisi tampil) dan/atau soal yang sedang dibuka.
 * Sesi hanya bisa dibuat lewat startModuleQuizSession (yang memeriksa hak akses), dan
 * fungsi database hanya mengubah sesi terbuka milik pengguna yang masuk.
 */
export const saveModuleQuizAnswer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        moduleId: z.string().uuid(),
        index: z.number().int().min(0).max(499).nullable(),
        choice: z.number().int().min(0).max(25).nullable(),
        currentIndex: z.number().int().min(0).max(499).nullable(),
      })
      .refine((v) => (v.index === null) === (v.choice === null), "Jawaban kuis tidak valid.")
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<QuizSaveResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { callQuizSessionRpc } = await import("./quiz-session.server");
    const raw = await callQuizSessionRpc<Record<string, unknown>>(supabaseAdmin, "module_quiz_session_save", {
      _uid: context.userId,
      _module_id: data.moduleId,
      _index: data.index,
      _choice: data.choice,
      _current_index: data.currentIndex,
    });
    return {
      saved: raw?.saved === true,
      reason: raw?.reason === "no_session" || raw?.reason === "time_up" ? raw.reason : undefined,
      serverNow: typeof raw?.serverNow === "string" ? raw.serverNow : undefined,
      deadlineAt: raw && "deadlineAt" in raw ? (typeof raw.deadlineAt === "string" ? raw.deadlineAt : null) : undefined,
    };
  });

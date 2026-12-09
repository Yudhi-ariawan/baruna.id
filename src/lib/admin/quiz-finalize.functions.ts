// ============================================================================
// Nilai sesi kuis yang ditinggal (Konsol → Pemantauan Progres, Admin/Operator).
// ----------------------------------------------------------------------------
// Tes serentak: peserta yang laptopnya mati, menutup tab, atau kehilangan jaringan
// setelah menekan Mulai tidak pernah mengirim, jadi tidak ada nilai sama sekali dan
// di CSV tampak seperti belum mengerjakan. Setelah tenggat efektif sesinya lewat
// (batas waktu trainer / jam tutup jadwal), admin bisa menilainya dari jawaban yang
// sudah tersimpan di server, persis seperti kiriman terlambat peserta sendiri
// (soal kosong = salah). Sesi yang masih berjalan tidak disentuh.
// PB-ACA-04 Slide 23: "Simpan Assessment Submission" + "Monitor Progress Peserta".
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminAccess } from "@/lib/admin/enrollments.functions";

/** Waktu tambahan setelah tenggat agar kirim otomatis di browser peserta selesai lebih dulu. */
const FINALIZE_GRACE_MS = 2 * 60_000;

export type QuizFinalizeResult = {
  /** Sesi yang dinilai sekarang. */
  graded: number;
  /** Sesi terbuka yang tenggatnya belum lewat (atau tanpa tenggat): tidak disentuh. */
  stillRunning: number;
  /** Sesi yang tidak bisa dinilai, dengan alasannya. */
  failed: string[];
};

export const finalizeExpiredQuizSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ moduleId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<QuizFinalizeResult> => {
    if (!(await assertAdminAccess(context))) {
      throw new Error("Akses ditolak: hanya Admin, Operator, atau Approver yang dapat menilai sesi kuis.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const { loadQuizGradingContext, scoreQuizAnswers } = await import("@/lib/learning/quiz-grade.server");
    const { quizOrderFor } = await import("@/lib/learning/quiz-shuffle");
    const { answersForGrading } = await import("@/lib/learning/quiz-session");
    const { finishQuizSession, reopenQuizSession, QUIZ_SESSION_MIGRATION_MESSAGE, QUIZ_ATTEMPTS_EXHAUSTED_MESSAGE } =
      await import("@/lib/learning/quiz-session.server");
    const { recordServerQuizAttempt } = await import("@/lib/learning/quiz-record.server");

    const ctx = await loadQuizGradingContext(db, data.moduleId);
    const counts = ctx.questions.map((q) => q.options.length);

    const [{ data: sessions, error: sErr }, { data: schedule, error: schErr }] = await Promise.all([
      db.from("module_quiz_sessions")
        .select("id, user_id, deadline_at")
        .eq("module_id", data.moduleId).eq("status", "open")
        .order("started_at").limit(1000),
      db.from("module_quiz_schedules").select("closes_at").eq("module_id", data.moduleId).maybeSingle(),
    ]);
    if (sErr) {
      if (/schema cache|does not exist/.test(String(sErr.message))) throw new Error(QUIZ_SESSION_MIGRATION_MESSAGE);
      throw new Error(`Gagal memuat sesi kuis: ${sErr.message}`);
    }
    if (schErr && !/schema cache|does not exist/.test(String(schErr.message))) {
      throw new Error(`Gagal memuat jadwal kuis: ${schErr.message}`);
    }
    const closesAt = schedule?.closes_at ? Date.parse(schedule.closes_at) : NaN;

    const result: QuizFinalizeResult = { graded: 0, stillRunning: 0, failed: [] };
    const now = Date.now();
    for (const s of (sessions ?? []) as Array<{ id: string; user_id: string; deadline_at: string | null }>) {
      const own = s.deadline_at ? Date.parse(s.deadline_at) : NaN;
      const candidates = [own, closesAt].filter((t) => Number.isFinite(t));
      const deadline = candidates.length ? Math.min(...candidates) : NaN;
      if (!Number.isFinite(deadline) || now < deadline + FINALIZE_GRACE_MS) {
        result.stillRunning += 1;
        continue;
      }

      // Atomic close: if the participant's own submit wins the race, nothing is found.
      const closed = await finishQuizSession(db, s.user_id, data.moduleId);
      if (!closed?.found) continue;
      // The database clock decides "late" (> 60 s after the deadline); this server's
      // clock may differ, so a session the database still sees as running goes back.
      if (!closed.late) {
        if (closed.sessionId) await reopenQuizSession(db, s.user_id, closed.sessionId);
        result.stillRunning += 1;
        continue;
      }
      try {
        if (closed.questionCount !== ctx.questions.length) {
          throw new Error("jumlah soal berubah sejak peserta mulai");
        }
        const answers = answersForGrading([], closed.answers ?? {}, ctx.questions.length, { timeUp: true, late: true });
        const order = quizOrderFor(s.user_id, data.moduleId, counts);
        const scored = await scoreQuizAnswers(ctx, order, answers);
        await recordServerQuizAttempt(db, {
          userId: s.user_id,
          code: data.moduleId,
          kind: "published",
          correct: scored.correctCount,
          total: scored.results.length,
          passMark: ctx.passingScore,
          maxAttempts: ctx.maxAttempts,
          title: ctx.title,
          hours: ctx.hours,
        });
        result.graded += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // No attempt left: the session can never be graded, so it stays closed.
        if (message !== QUIZ_ATTEMPTS_EXHAUSTED_MESSAGE && closed.sessionId) await reopenQuizSession(db, s.user_id, closed.sessionId);
        result.failed.push(`Sesi ${s.id.slice(0, 8)}: ${message}`);
      }
    }
    return result;
  });

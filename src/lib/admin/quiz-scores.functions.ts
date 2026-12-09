// ============================================================================
// Nilai kuis akhir per modul untuk diunduh (CSV) dari Konsol → Pemantauan Progres.
// ----------------------------------------------------------------------------
// PB-ACA-04 "Monitor Progress Peserta" (Admin Console / Operator): aturan akses sama
// dengan halaman pemantauan (super_admin, admin, operator, approver). Satu baris per
// peserta yang pendaftarannya disetujui, termasuk yang belum mengerjakan, dengan nilai
// percobaan pertama, terbaik, dan terakhir; lama pengerjaan dari sesi kuis
// (migrasi 20261209010000) bila ada.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminAccess } from "@/lib/admin/enrollments.functions";

export type QuizScoreRow = {
  name: string;
  email: string;
  organization: string | null;
  attempts: number;
  firstScore: number | null;
  firstCorrect: number | null;
  total: number | null;
  bestScore: number | null;
  lastScore: number | null;
  passed: boolean;
  firstSubmittedAt: string | null;
  lastSubmittedAt: string | null;
  /** Minutes from Start to submit for the first attempt (quiz session), when known. */
  firstDurationMinutes: number | null;
  /** Pressed Start but not submitted yet (still working, or left: see finalizeExpiredQuizSessions). */
  inProgress: boolean;
};

export type QuizScoreExport = {
  courseTitle: string;
  passMark: number | null;
  rows: QuizScoreRow[];
  generatedAt: string;
};

type AttemptRow = { user_id: string; score: number; correct: number; total: number; passed: boolean; pass_mark: number; created_at: string };
type SessionRow = { user_id: string; started_at: string; submitted_at: string | null };

/** The session closed by the same grading request as the attempt (seconds apart). */
function durationFor(attempt: AttemptRow, sessions: SessionRow[]): number | null {
  const at = Date.parse(attempt.created_at);
  let best: SessionRow | null = null;
  let gap = Infinity;
  for (const s of sessions) {
    if (!s.submitted_at) continue;
    const d = Math.abs(Date.parse(s.submitted_at) - at);
    if (d < gap) { gap = d; best = s; }
  }
  if (!best || gap > 120_000) return null;
  const minutes = (Date.parse(best.submitted_at!) - Date.parse(best.started_at)) / 60_000;
  return Number.isFinite(minutes) && minutes >= 0 ? Math.round(minutes * 10) / 10 : null;
}

export const exportModuleQuizScores = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ courseId: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data, context }): Promise<QuizScoreExport> => {
    if (!(await assertAdminAccess(context))) {
      throw new Error("Akses ditolak: hanya Admin, Operator, atau Approver yang dapat mengunduh nilai peserta.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchAllPages } = await import("@/lib/supabase/batch.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;

    const [apps, attempts] = await Promise.all([
      fetchAllPages<{ user_id: string; course_title: string | null; applicant_name: string | null; applicant_email: string | null; applicant_organization: string | null }>(
        (from, to) =>
          db.from("course_enrollment_applications")
            .select("user_id, course_title, applicant_name, applicant_email, applicant_organization")
            .eq("course_id", data.courseId).eq("status", "approved")
            .order("created_at").order("id").range(from, to),
      ),
      fetchAllPages<AttemptRow>((from, to) =>
        db.from("module_quiz_attempts")
          .select("user_id, score, correct, total, passed, pass_mark, created_at")
          .eq("module_code", data.courseId)
          .order("created_at").order("id").range(from, to),
      ),
    ]);

    // Sessions exist only for module quizzes taken after migration 20261209010000.
    let sessions: Array<SessionRow & { status: string }> = [];
    if (/^[0-9a-f-]{36}$/i.test(data.courseId)) {
      const res = await fetchAllPages<SessionRow & { status: string }>((from, to) =>
        db.from("module_quiz_sessions")
          .select("user_id, started_at, submitted_at, status")
          .eq("module_id", data.courseId).in("status", ["submitted", "open"])
          .order("started_at").order("id").range(from, to),
      ).catch(() => []);
      sessions = res;
    }

    const byUser = new Map<string, AttemptRow[]>();
    for (const a of attempts) byUser.set(a.user_id, [...(byUser.get(a.user_id) ?? []), a]);
    const sessionsBy = new Map<string, SessionRow[]>();
    const openBy = new Set<string>();
    for (const s of sessions) {
      if (s.status === "open") openBy.add(s.user_id);
      else sessionsBy.set(s.user_id, [...(sessionsBy.get(s.user_id) ?? []), s]);
    }

    const seen = new Set<string>();
    const rows: QuizScoreRow[] = [];
    for (const app of apps) {
      if (seen.has(app.user_id)) continue;
      seen.add(app.user_id);
      const mine = byUser.get(app.user_id) ?? [];
      const first = mine[0] ?? null;
      const last = mine[mine.length - 1] ?? null;
      rows.push({
        name: app.applicant_name || "Peserta BARUNA",
        email: app.applicant_email || "",
        organization: app.applicant_organization,
        attempts: mine.length,
        firstScore: first?.score ?? null,
        firstCorrect: first?.correct ?? null,
        total: first?.total ?? null,
        bestScore: mine.length ? Math.max(...mine.map((a) => a.score)) : null,
        lastScore: last?.score ?? null,
        passed: mine.some((a) => a.passed),
        firstSubmittedAt: first?.created_at ?? null,
        lastSubmittedAt: last?.created_at ?? null,
        firstDurationMinutes: first ? durationFor(first, sessionsBy.get(app.user_id) ?? []) : null,
        inProgress: openBy.has(app.user_id),
      });
    }
    rows.sort((a, b) => a.name.localeCompare(b.name, "id"));

    return {
      courseTitle: apps[0]?.course_title || data.courseId,
      passMark: attempts[0]?.pass_mark ?? null,
      rows,
      generatedAt: new Date().toISOString(),
    };
  });

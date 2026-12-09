// ============================================================================
// Jadwal buka-tutup kuis akhir modul — Konsol (PB-ACA-04 "Kelola Jadwal & Materi",
// jalur Admin Console / Operator; migrasi 20261209030000).
// Aturan akses sama dengan Pemantauan Progres (super_admin, admin, operator, approver).
// Database menolak memulai kuis di luar jadwal dan memotong tenggat sesi di jam tutup.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminAccess } from "@/lib/admin/enrollments.functions";
import { normalizeQuizSchedule, type QuizSchedule } from "@/lib/learning/quiz-session";

const DENIED = "Akses ditolak: hanya Admin, Operator, atau Approver yang dapat mengatur jadwal kuis.";

export type ModuleQuizScheduleInfo = {
  schedule: QuizSchedule | null;
  updatedAt: string | null;
  /** False when the course is not a trainer module (no final quiz to schedule). */
  isModule: boolean;
};

export const getModuleQuizSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ courseId: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data, context }): Promise<ModuleQuizScheduleInfo> => {
    if (!(await assertAdminAccess(context))) throw new Error(DENIED);
    if (!z.string().uuid().safeParse(data.courseId).success) return { schedule: null, updatedAt: null, isModule: false };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const [{ data: mod }, { data: row, error }] = await Promise.all([
      db.from("module_registry").select("id").eq("id", data.courseId).maybeSingle(),
      db.from("module_quiz_schedules").select("opens_at, closes_at, updated_at").eq("module_id", data.courseId).maybeSingle(),
    ]);
    if (error) {
      const { toFriendlyQuizSessionError } = await import("@/lib/learning/quiz-session.server");
      throw new Error(/module_quiz_schedules|schema cache/.test(error.message)
        ? "Jadwal kuis membutuhkan migrasi database 20261209030000. Jalankan supabase/check_migrations.sql."
        : toFriendlyQuizSessionError(error.message));
    }
    return {
      schedule: row ? normalizeQuizSchedule({ opensAt: row.opens_at, closesAt: row.closes_at }) : null,
      updatedAt: row?.updated_at ?? null,
      isModule: Boolean(mod),
    };
  });

/** Simpan jadwal; opensAt dan closesAt null = hapus jadwal (kuis bisa dimulai kapan saja). */
export const setModuleQuizSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        courseId: z.string().uuid(),
        opensAt: z.string().datetime({ offset: true }).nullable(),
        closesAt: z.string().datetime({ offset: true }).nullable(),
      })
      .refine((v) => !v.opensAt || !v.closesAt || Date.parse(v.closesAt) > Date.parse(v.opensAt), "Jam tutup harus sesudah jam buka.")
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<QuizSchedule | null> => {
    if (!(await assertAdminAccess(context))) throw new Error(DENIED);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { callQuizSessionRpc } = await import("@/lib/learning/quiz-session.server");
    const raw = await callQuizSessionRpc<unknown>(supabaseAdmin, "module_quiz_schedule_set", {
      _uid: context.userId,
      _module_id: data.courseId,
      _opens_at: data.opensAt,
      _closes_at: data.closesAt,
    });
    return normalizeQuizSchedule(raw);
  });

export type QuizExtendResult = { openSessions: number; schedule: QuizSchedule | null };

/**
 * Tambah waktu untuk semua peserta yang sedang mengerjakan (gangguan internet/listrik/
 * server di tengah tes): batas waktu pribadi sesi terbuka dan jam tutup jadwal
 * sama-sama + minutes (migrasi 20261209040000). expectedClosesAt = jam tutup yang
 * dilihat admin; bila sudah berubah (klik ganda / admin lain), ditolak.
 */
export const extendModuleQuizTime = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        courseId: z.string().uuid(),
        minutes: z.number().int().min(1).max(180),
        expectedClosesAt: z.string().datetime({ offset: true }).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<QuizExtendResult> => {
    if (!(await assertAdminAccess(context))) throw new Error(DENIED);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { callQuizSessionRpc } = await import("@/lib/learning/quiz-session.server");
    const raw = await callQuizSessionRpc<{ openSessions?: number; schedule?: unknown }>(supabaseAdmin, "module_quiz_extend", {
      _uid: context.userId,
      _module_id: data.courseId,
      _minutes: data.minutes,
      _expected_closes_at: data.expectedClosesAt,
    });
    return { openSessions: Number(raw?.openSessions ?? 0), schedule: normalizeQuizSchedule(raw?.schedule) };
  });

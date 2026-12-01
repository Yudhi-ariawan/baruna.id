// Loader for learning-reminders.ts (server only): the learner's own approved modules
// and Course Offering enrolments with their progress, read the same way as the
// participant dashboard (my-learning.functions.ts). Full Training is not included:
// its learning runs outside these tables.
import { enrollmentKind, enrollmentLearnUrl } from "@/lib/learning/enrollment-target";
import { resolveFullTrainingIds, resolveOfferingIds } from "@/lib/learning/offering-ids.server";
import { buildLearningReminders, type ReminderCourse, type ReminderNotif } from "./learning-reminders";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

type Offering = {
  offering_code: string; offering_title: string; master_course_id: string; learning_engine_version: string | null;
  closing_date: string | null; master_courses: { title: string } | { title: string }[] | null;
};

export async function buildLearningReminderNotifications(userId: string): Promise<ReminderNotif[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  const [apps, selfPaced, attempts, enrols] = await Promise.all([
    db.from("course_enrollment_applications").select("course_id, course_title, decision_at, created_at")
      .eq("user_id", userId).eq("status", "approved").limit(200),
    db.from("self_paced_enrollments").select("code, title, completed, completed_steps, enrolled_at, updated_at")
      .eq("user_id", userId).limit(200),
    db.from("module_quiz_attempts").select("module_code, created_at")
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(500),
    db.from("enrolments")
      .select("id, enrolment_status, completion_status, enrolment_date, access_end, course_offerings(offering_code, offering_title, master_course_id, learning_engine_version, closing_date, master_courses(title))")
      .eq("user_id", userId).limit(100),
  ]);
  for (const r of [apps, selfPaced, enrols]) if (r.error) throw new Error(r.error.message);
  const courses: ReminderCourse[] = [];

  // Course Offerings (shared engine, not withdrawn), like the dashboard.
  type Enrol = { id: string; enrolment_status: string; completion_status: string; enrolment_date: string; access_end: string | null; course_offerings: Offering | Offering[] | null };
  const enrolRows = ((enrols.data ?? []) as Enrol[])
    .map((e) => ({ ...e, offering: one(e.course_offerings) }))
    .filter((e) => e.enrolment_status !== "withdrawn" && e.offering?.learning_engine_version === "shared_v1");
  const offeringCodes = new Set(enrolRows.map((e) => e.offering!.offering_code));
  if (enrolRows.length) {
    const ids = enrolRows.map((e) => e.id);
    const courseIds = [...new Set(enrolRows.map((e) => e.offering!.master_course_id))];
    const [prog, mods, reviews] = await Promise.all([
      db.from("progress_records").select("enrolment_id, learning_activity_id, status, completed_at, updated_at").in("enrolment_id", ids).limit(5000),
      db.from("master_modules").select("master_course_id, module_code").in("master_course_id", courseIds).limit(2000),
      db.from("course_completions").select("enrolment_id, status").in("enrolment_id", ids),
    ]);
    if (prog.error) throw new Error(prog.error.message);
    if (mods.error) throw new Error(mods.error.message);
    const review = new Map(((reviews.error ? [] : reviews.data ?? []) as Array<{ enrolment_id: string; status: string }>).map((r) => [r.enrolment_id, r.status]));
    const modulesOf = new Map<string, Set<string>>();
    for (const m of (mods.data ?? []) as Array<{ master_course_id: string; module_code: string }>) {
      if (!modulesOf.has(m.master_course_id)) modulesOf.set(m.master_course_id, new Set());
      modulesOf.get(m.master_course_id)!.add(`module:${m.module_code}`);
    }
    type Prog = { enrolment_id: string; learning_activity_id: string; status: string; completed_at: string | null; updated_at: string };
    const progOf = new Map<string, Prog[]>();
    for (const p of (prog.data ?? []) as Prog[]) progOf.set(p.enrolment_id, [...(progOf.get(p.enrolment_id) ?? []), p]);

    for (const e of enrolRows) {
      const o = e.offering!;
      const modules = modulesOf.get(o.master_course_id) ?? new Set<string>();
      const rows = progOf.get(e.id) ?? [];
      const completedAt = rows
        .filter((p) => p.status === "completed" && modules.has(p.learning_activity_id))
        .map((p) => p.completed_at ?? p.updated_at);
      const lastActivityAt = rows.reduce<string | null>((acc, p) => later(acc, p.updated_at), null);
      const status = review.get(e.id);
      // The class ends at its closing date, or earlier if this enrolment's access ends first.
      const accessEnd = e.access_end ? e.access_end.slice(0, 10) : null;
      const closesOn = o.closing_date && accessEnd ? (accessEnd < o.closing_date ? accessEnd : o.closing_date) : o.closing_date ?? accessEnd;
      courses.push({
        key: `offering:${o.offering_code}`,
        title: one(o.master_courses)?.title ?? o.offering_title,
        url: enrollmentLearnUrl(o.offering_code, "offering"),
        startedFrom: e.enrolment_date,
        lastActivityAt,
        finished: e.completion_status === "completed" || status === "pending_review" || status === "approved",
        modules: { total: modules.size, completedAt },
        closesOn,
      });
    }
  }

  // Modules: approved applications that are modules, and modules the learner enrolled in.
  type App = { course_id: string; course_title: string | null; decision_at: string | null; created_at: string };
  type Self = { code: string; title: string | null; completed: boolean; completed_steps: Record<string, unknown> | null; enrolled_at: string; updated_at: string };
  const appRows = (apps.data ?? []) as App[];
  const unknown = [...new Set(appRows.map((a) => a.course_id))].filter((id) => !offeringCodes.has(id));
  const [resolved, programIds] = await Promise.all([resolveOfferingIds(db, unknown), resolveFullTrainingIds(db, unknown)]);
  for (const id of resolved.keys()) offeringCodes.add(id);
  const selfByCode = new Map(((selfPaced.data ?? []) as Self[]).map((s) => [s.code, s]));
  const lastAttempt = new Map<string, string>();
  for (const a of ((attempts.error ? [] : attempts.data) ?? []) as Array<{ module_code: string; created_at: string }>) {
    if (!lastAttempt.has(a.module_code)) lastAttempt.set(a.module_code, a.created_at);
  }
  const startOf = new Map<string, { title: string; from: string }>();
  for (const a of appRows) {
    if (enrollmentKind(a.course_id, offeringCodes, programIds) !== "module") continue;
    startOf.set(a.course_id, { title: a.course_title || a.course_id, from: a.decision_at ?? a.created_at });
  }
  for (const s of selfByCode.values()) {
    if (offeringCodes.has(s.code) || enrollmentKind(s.code, offeringCodes, programIds) !== "module") continue;
    // Database modules open only after an approved application (PB-ACA-03).
    if (UUID.test(s.code)) continue;
    if (!startOf.has(s.code)) startOf.set(s.code, { title: s.title || s.code, from: s.enrolled_at });
  }
  for (const [code, info] of startOf) {
    const s = selfByCode.get(code);
    const steps = s?.completed_steps ?? {};
    const touched = ["video", "pdf", "ppt"].some((k) => steps[k] === true);
    const attempt = lastAttempt.get(code) ?? null;
    courses.push({
      key: `module:${code}`,
      title: s?.title || info.title,
      url: enrollmentLearnUrl(code, "module"),
      startedFrom: info.from,
      // A row created at enrolment is not activity: only marked steps or quiz attempts are.
      lastActivityAt: touched || attempt ? later(touched ? s!.updated_at : null, attempt) : null,
      finished: Boolean(s?.completed),
    });
  }
  return buildLearningReminders(courses);
}

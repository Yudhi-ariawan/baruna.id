// Dashboard Operator (kurikulum 3.4 hari 4; CATATAN_PERBAIKAN 2ea). Read only. The caller's
// role is checked first (same roles as the management report), then the work queues,
// missing attendance and participants to follow up are read with the service role,
// because they cover every participant.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canReadReports } from "@/lib/reports/management-report.functions";
import {
  ATTENDANCE_LOOKBACK_DAYS, buildFollowUps, buildQueues, mayNeedFollowUp, missingAttendance,
  type EnrolmentInput, type FollowUp, type MissingAttendance, type QueueItem, type SessionInput,
} from "./operator-dashboard";

export type OperatorDashboard = {
  generatedAt: string;
  queues: QueueItem[];
  attendance: MissingAttendance[];
  followUps: Array<FollowUp & { name: string; email: string }>;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const OPEN_TN = ["pending", "under_review", "decision_pending"];

export const getOperatorDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OperatorDashboard> => {
    if (!(await canReadReports(context))) throw new Error("Dashboard operator hanya untuk Operator, Approver, dan Admin.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchAllPages, fetchByIdChunks } = await import("@/lib/supabase/batch.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const all = <T,>(build: () => any) => fetchAllPages<T>((lo, hi) => build().order("id").range(lo, hi));
    /** Rows whose `column` is one of `ids`, 100 ids per request (long id lists break URLs). */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const byIds = <T,>(ids: string[], column: string, build: () => any) =>
      fetchByIdChunks<T>(ids, (part, lo, hi) => build().in(column, part).order("id").range(lo, hi));
    /** A table missing before its migration counts as an empty queue, not an error. */
    const safe = async <T,>(load: () => Promise<T[]>): Promise<T[]> => {
      try {
        return await load();
      } catch (e) {
        if (/does not exist|schema cache|Could not find/i.test(String((e as Error)?.message ?? e))) return [];
        throw e;
      }
    };
    const now = Date.now();
    const sinceIso = new Date(now - ATTENDANCE_LOOKBACK_DAYS * 86_400_000).toISOString();

    const [apps, revisions, payments, completions, moduleCerts, needs, sessions, enrols] = await Promise.all([
      safe(() => all<{ created_at: string }>(() => db.from("course_enrollment_applications").select("id, created_at").eq("status", "pending"))),
      safe(() => all<{ decision_at: string | null; updated_at: string }>(() =>
        db.from("course_enrollment_applications").select("id, decision_at, updated_at").eq("status", "revision_requested"))),
      safe(() => all<{ paid_at: string | null; updated_at: string }>(() => db.from("payment_transactions").select("id, paid_at, updated_at").eq("status", "paid"))),
      safe(() => all<{ created_at: string; updated_at: string }>(() => db.from("course_completions").select("id, created_at, updated_at").eq("status", "pending_review"))),
      safe(() => all<{ submitted_at: string | null; updated_at: string }>(() =>
        db.from("module_completions").select("id, submitted_at, updated_at").eq("status", "pending_review"))),
      safe(() => all<{ created_at: string }>(() => db.from("review_subjects").select("id, created_at").eq("kind", "training_need").in("current_status", OPEN_TN))),
      safe(() => all<{ id: string; course_offering_id: string; title: string; starts_at: string }>(() =>
        db.from("offering_sessions").select("id, course_offering_id, title, starts_at").gte("starts_at", sinceIso).lte("starts_at", new Date(now).toISOString()))),
      safe(() => all<{
        id: string; user_id: string; course_offering_id: string; enrolment_status: string; completion_status: string; enrolment_date: string; access_end: string | null;
        course_offerings: { offering_code: string; offering_title: string; closing_date: string | null; learning_engine_version: string | null } | Array<{ offering_code: string; offering_title: string; closing_date: string | null; learning_engine_version: string | null }> | null;
      }>(() => db.from("enrolments")
        .select("id, user_id, course_offering_id, enrolment_status, completion_status, enrolment_date, access_end, course_offerings(offering_code, offering_title, closing_date, learning_engine_version)")
        .neq("enrolment_status", "withdrawn"))),
    ]);

    const queues = buildQueues([
      { key: "enrolments", since: apps.map((a) => a.created_at) },
      { key: "enrolmentRevisions", since: revisions.map((r) => r.decision_at ?? r.updated_at) },
      { key: "payments", since: payments.map((p) => p.paid_at ?? p.updated_at) },
      { key: "completions", since: completions.map((c) => c.created_at) },
      { key: "moduleCertificates", since: moduleCerts.map((m) => m.submitted_at ?? m.updated_at) },
      { key: "trainingNeeds", since: needs.map((n) => n.created_at) },
    ], now);

    // Enrolments per offering (attendance denominator) and the follow-up inputs.
    const activeByOffering = new Map<string, number>();
    for (const e of enrols) if (e.enrolment_status !== "withdrawn") activeByOffering.set(e.course_offering_id, (activeByOffering.get(e.course_offering_id) ?? 0) + 1);
    // Completion decisions (one row per enrolment) for all: a remedial decision can follow
    // an enrolment already marked completed. Learning activity (many rows per enrolment)
    // is read below only for the enrolments that can still need a follow-up.
    const enrolIds = enrols.map((e) => e.id);
    const [records, reviews] = await Promise.all([
      sessions.length
        ? safe(() => byIds<{ session_id: string }>(sessions.map((s) => s.id), "session_id", () => db.from("attendance_records").select("id, session_id")))
        : Promise.resolve([] as Array<{ session_id: string }>),
      enrolIds.length
        ? safe(() => byIds<{ enrolment_id: string; status: string; decision_note: string | null; decided_at: string | null }>(enrolIds, "enrolment_id", () =>
            db.from("course_completions").select("id, enrolment_id, status, decision_note, decided_at")))
        : Promise.resolve([] as Array<{ enrolment_id: string; status: string; decision_note: string | null; decided_at: string | null }>),
    ]);

    const offeringOf = new Map(enrols.map((e) => [e.course_offering_id, one(e.course_offerings)]));
    const recordedBySession = new Map<string, number>();
    for (const r of records) recordedBySession.set(r.session_id, (recordedBySession.get(r.session_id) ?? 0) + 1);
    const missingSessions: SessionInput[] = sessions.map((s) => ({
      id: s.id,
      offeringCode: offeringOf.get(s.course_offering_id)?.offering_code ?? "",
      offeringTitle: offeringOf.get(s.course_offering_id)?.offering_title ?? "(program)",
      title: s.title, startsAt: s.starts_at,
      recorded: recordedBySession.get(s.id) ?? 0,
      enrolled: activeByOffering.get(s.course_offering_id) ?? 0,
    }));

    const review = new Map(reviews.map((r) => [r.enrolment_id, r]));
    const candidates = enrols
      .map((e) => ({ e, o: one(e.course_offerings) }))
      // Inactivity needs progress records, which only the shared learning engine writes.
      .filter(({ o, e }) => o && (o.learning_engine_version === "shared_v1" || review.get(e.id)?.status === "remedial"))
      .map(({ e, o }) => {
        const accessEnd = e.access_end ? e.access_end.slice(0, 10) : null;
        const closesOn = o!.closing_date && accessEnd ? (accessEnd < o!.closing_date ? accessEnd : o!.closing_date) : o!.closing_date ?? accessEnd;
        const r = review.get(e.id);
        return {
          enrolmentId: e.id, userId: e.user_id, offeringCode: o!.offering_code, offeringTitle: o!.offering_title,
          enrolledAt: e.enrolment_date, closesOn,
          completionStatus: e.completion_status, reviewStatus: r?.status ?? null, reviewNote: r?.decision_note ?? null, reviewDecidedAt: r?.decided_at ?? null,
        };
      })
      .filter((c) => mayNeedFollowUp(c, now));
    const progress = candidates.length
      ? await safe(() => byIds<{ enrolment_id: string; updated_at: string }>(candidates.map((c) => c.enrolmentId), "enrolment_id", () =>
          db.from("progress_records").select("id, enrolment_id, updated_at")))
      : [];
    const lastActivity = new Map<string, string>();
    for (const p of progress) if (!lastActivity.has(p.enrolment_id) || p.updated_at > lastActivity.get(p.enrolment_id)!) lastActivity.set(p.enrolment_id, p.updated_at);
    const inputs: EnrolmentInput[] = candidates.map((c) => ({ ...c, lastActivityAt: lastActivity.get(c.enrolmentId) ?? null }));
    const followUps = buildFollowUps(inputs, now).slice(0, 300);

    // Names (biodata, then profile) and account emails of the people to follow up.
    const userIds = [...new Set(followUps.map((f) => f.userId))];
    const [bios, profiles, emails] = await Promise.all([
      userIds.length ? safe(() => byIds<{ user_id: string; nama: string | null }>(userIds, "user_id", () => db.from("participant_biodata").select("id, user_id, nama"))) : Promise.resolve([]),
      userIds.length ? safe(() => byIds<{ id: string; display_name: string | null }>(userIds, "id", () => db.from("profiles").select("id, display_name"))) : Promise.resolve([]),
      // Account emails, 20 at a time (one Auth request per person).
      (async () => {
        const out: Array<readonly [string, string]> = [];
        for (let i = 0; i < userIds.length; i += 20) {
          out.push(...(await Promise.all(userIds.slice(i, i + 20).map(async (id) => {
            const { data } = await db.auth.admin.getUserById(id);
            return [id, (data?.user?.email as string | undefined) ?? ""] as const;
          }))));
        }
        return out;
      })(),
    ]);
    const bioName = new Map((bios as Array<{ user_id: string; nama: string | null }>).map((b) => [b.user_id, b.nama?.trim() || null]));
    const profName = new Map((profiles as Array<{ id: string; display_name: string | null }>).map((p) => [p.id, p.display_name?.trim() || null]));
    const emailOf = new Map(emails);

    return {
      generatedAt: new Date(now).toISOString(),
      queues,
      attendance: missingAttendance(missingSessions, now),
      followUps: followUps.map((f) => ({ ...f, name: bioName.get(f.userId) ?? profName.get(f.userId) ?? emailOf.get(f.userId) ?? "(tanpa nama)", email: emailOf.get(f.userId) ?? "" })),
    };
  });

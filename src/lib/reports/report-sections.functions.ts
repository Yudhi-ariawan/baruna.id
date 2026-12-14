// Extra sections of the management report (CATATAN_PERBAIKAN 2cr): service performance
// against the SLA, figures per Course Offering, and Knowledge Hub usage. Same access
// rule as getManagementReport (canReadReports) before reading with the service role.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canReadReports, findReportProgram, reportInput } from "./management-report.functions";
import { reportPeriod } from "./management-report";
import { computeServicePerformance, type SlaRow } from "./report-sla";
import { computeKnowledgeUsage, computeProgramRows, type KnowledgeUsage, type ProgramRow } from "./report-programs";
import { computePaymentSummary, type PaymentRow, type PaymentSummary } from "./report-payments";

// Period plus the optional programme (Course Offering code) of the report filter (CATATAN 2dz).
const periodInput = reportInput;

/** Course Offerings for the programme filter of the report. */
export const getReportProgramOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Array<{ code: string; title: string; status: string | null }>> => {
    if (!(await canReadReports(context))) throw new Error("Laporan manajemen hanya untuk Admin, Approver, dan Operator.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchAllPages } = await import("@/lib/supabase/batch.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    type Off = { offering_code: string; offering_title: string; status: string | null; master_courses: { title: string } | { title: string }[] | null };
    const rows = await fetchAllPages<Off>((lo, hi) =>
      db.from("course_offerings").select("id, offering_code, offering_title, status, master_courses(title)").order("id").range(lo, hi));
    return rows
      .map((o) => {
        const course = (Array.isArray(o.master_courses) ? o.master_courses[0] : o.master_courses)?.title ?? null;
        return { code: o.offering_code, title: course && course !== o.offering_title ? `${course} — ${o.offering_title}` : o.offering_title, status: o.status };
      })
      .sort((a, b) => a.title.localeCompare(b.title, "id"));
  });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function guard(context: { supabase: any; userId: string }, from: string, to: string) {
  if (!(await canReadReports(context))) throw new Error("Laporan manajemen hanya untuk Admin, Approver, dan Operator.");
  const period = reportPeriod(from, to);
  if ("error" in period) throw new Error("Periode laporan tidak valid.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { fetchAllPages } = await import("@/lib/supabase/batch.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { period, db: supabaseAdmin as any, fetchAllPages };
}

export const getReportServicePerformance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(periodInput)
  .handler(async ({ data, context }): Promise<SlaRow[]> => {
    const { period, db, fetchAllPages } = await guard(context, data.from, data.to);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const all = <T,>(build: () => any) => fetchAllPages<T>((lo, hi) => build().order("id").range(lo, hi));
    const [subjects, history, revisions, drafts, policies] = await Promise.all([
      all<{ id: string; kind: string; current_status: string; created_at: string }>(() => db.from("review_subjects").select("id, kind, current_status, created_at")),
      all<{ id: number; subject_id: string; from_status: string | null; to_status: string; changed_at: string; is_backfill: boolean }>(
        () => db.from("review_subject_status_history").select("id, subject_id, from_status, to_status, changed_at, is_backfill")),
      all<{ subject_id: string; submitted_at: string }>(() => db.from("review_subject_revisions").select("id, subject_id, submitted_at")),
      all<{ linked_subject_id: string | null }>(() => db.from("review_drafts").select("id, linked_subject_id").eq("status", "draft").not("linked_subject_id", "is", null)),
      db.from("workflow_sla_policies").select("subject_kind, status, target_hours, responsible_label, is_active"),
    ]);
    if (policies.error) throw new Error(policies.error.message);
    return computeServicePerformance({
      subjects, history, revisions,
      revisingNow: new Set(drafts.map((d) => d.linked_subject_id as string)),
      policies: policies.data ?? [],
      fromIso: period.fromIso, toIso: period.toIso, now: Date.now(),
    });
  });

export const getReportPrograms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(periodInput)
  .handler(async ({ data, context }): Promise<ProgramRow[]> => {
    const { period, db, fetchAllPages } = await guard(context, data.from, data.to);
    const program = data.program ? await findReportProgram(db, data.program) : null;
    const { resolveOfferingIds } = await import("@/lib/learning/offering-ids.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const all = <T,>(build: () => any) => fetchAllPages<T>((lo, hi) => build().order("id").range(lo, hi));
    type Off = { id: string; offering_code: string; offering_title: string; status: string | null; master_courses: { title: string } | { title: string }[] | null };
    const [offerings, apps, enrolments, completions] = await Promise.all([
      all<Off>(() => db.from("course_offerings").select("id, offering_code, offering_title, status, master_courses(title)")),
      all<{ course_id: string; status: string; created_at: string; decision_at: string | null }>(
        () => db.from("course_enrollment_applications").select("id, course_id, status, created_at, decision_at")),
      all<{ course_offering_id: string; enrolment_status: string; completion_status: string }>(
        () => db.from("enrolments").select("id, course_offering_id, enrolment_status, completion_status")),
      all<{ course_offering_id: string; status: string; decided_at: string | null }>(
        () => db.from("course_completions").select("id, course_offering_id, status, decided_at")),
    ]);
    // Older applications named the offering title instead of its code (2ay).
    const codes = new Set(offerings.map((o) => o.offering_code));
    const resolved = await resolveOfferingIds(db, [...new Set(apps.map((a) => a.course_id))].filter((id) => !codes.has(id)));
    return computeProgramRows({
      offerings: offerings.filter((o) => !program || o.id === program.id).map((o) => ({ id: o.id, code: o.offering_code, title: o.offering_title, status: o.status,
        courseTitle: (Array.isArray(o.master_courses) ? o.master_courses[0] : o.master_courses)?.title ?? null })),
      applications: apps.map((a) => ({ offeringCode: codes.has(a.course_id) ? a.course_id : resolved.get(a.course_id) ?? "", status: a.status, created_at: a.created_at, decision_at: a.decision_at })),
      enrolments: enrolments.map((e) => ({ offeringId: e.course_offering_id, enrolment_status: e.enrolment_status, completion_status: e.completion_status })),
      completions: completions.map((c) => ({ offeringId: c.course_offering_id, status: c.status, decided_at: c.decided_at })),
      fromIso: period.fromIso, toIso: period.toIso,
    });
  });

/** Payment indicators (kurikulum 3.4, Slide 46; CATATAN_PERBAIKAN 2dy). */
export const getReportPayments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(periodInput)
  .handler(async ({ data, context }): Promise<PaymentSummary> => {
    const { period, db, fetchAllPages } = await guard(context, data.from, data.to);
    const program = data.program ? await findReportProgram(db, data.program) : null;
    type Tx = {
      course_offering_id: string; status: PaymentRow["status"]; payer_type: PaymentRow["payerType"]; payment_for: PaymentRow["paymentFor"];
      amount: string | number | null; issued_at: string; paid_at: string | null; decided_at: string | null;
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const all = <T,>(build: () => any) => fetchAllPages<T>((lo, hi) => build().order("id").range(lo, hi));
    let rows: Tx[] = [];
    try {
      rows = await all<Tx>(() => {
        const q = db.from("payment_transactions")
          .select("id, course_offering_id, status, payer_type, payment_for, amount, issued_at, paid_at, decided_at");
        return program ? q.eq("course_offering_id", program.id) : q;
      });
    } catch (e) {
      // Before migration 20261207020000 there are no bills: report zeros.
      if (!/payment_transactions|does not exist|schema cache/i.test(String((e as Error)?.message ?? e))) throw e;
    }
    // Offering names, 100 ids per request: one `.in()` with every offering that ever had a
    // bill would outgrow the URL limit and fail the whole section (CATATAN 2eb).
    const { fetchByIdChunks } = await import("@/lib/supabase/batch.server");
    const ids = [...new Set(rows.map((r) => r.course_offering_id))];
    const offerings = ids.length
      ? await fetchByIdChunks<{ id: string; offering_code: string; offering_title: string }>(ids, (part, lo, hi) =>
          db.from("course_offerings").select("id, offering_code, offering_title").in("id", part).order("id").range(lo, hi))
      : [];
    return computePaymentSummary({
      rows: rows.map((r) => ({
        offeringId: r.course_offering_id, status: r.status, payerType: r.payer_type, paymentFor: r.payment_for,
        amount: r.amount === null || r.amount === undefined ? null : Number(r.amount),
        issuedAt: r.issued_at, paidAt: r.paid_at, decidedAt: r.decided_at,
      })),
      offerings: offerings.map((o) => ({ id: o.id, code: o.offering_code, title: o.offering_title })),
      fromIso: period.fromIso, toIso: period.toIso, now: Date.now(),
    });
  });

export const getReportKnowledgeUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<KnowledgeUsage> => {
    if (!(await canReadReports(context))) throw new Error("Laporan manajemen hanya untuk Admin, Approver, dan Operator.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchAllPages } = await import("@/lib/supabase/batch.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    type Row = { resource_id: string; view_count: number; download_count: number; knowledge_resources: { title: string; resource_type: string | null; current_status: string } | null };
    const rows = await fetchAllPages<Row>((lo, hi) =>
      db.from("knowledge_resource_metrics")
        .select("resource_id, view_count, download_count, knowledge_resources!inner(title, resource_type, current_status)")
        .order("resource_id").range(lo, hi));
    return computeKnowledgeUsage(rows.map((r) => ({
      id: r.resource_id, title: r.knowledge_resources?.title ?? "(tanpa judul)", type: r.knowledge_resources?.resource_type ?? null,
      status: r.knowledge_resources?.current_status ?? "", views: Number(r.view_count) || 0, downloads: Number(r.download_count) || 0,
    })));
  });

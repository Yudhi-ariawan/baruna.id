// Management report for the curation console (/governance/reports; Feature Gap Matrix A11,
// kurikulum 3.4; CATATAN_PERBAIKAN 2cq). Counts are read with the service role because a
// report covers every user's records, so the caller's role is checked first: only the
// roles that manage programmes and decide (REPORT_ROLES) may read it. Nothing is written.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { reportPeriod, summarize, type ManagementReport } from "./management-report";

/** Who may read the management report (Slide 16: management, admin, and the operators who run programmes). */
export const REPORT_ROLES = ["super_admin", "admin", "approver", "operator"] as const;

const PERIOD_ERRORS: Record<string, string> = {
  period_invalid: "Tanggal periode tidak valid.",
  period_reversed: "Tanggal akhir harus sesudah tanggal awal.",
  period_too_long: "Periode laporan paling panjang 3 tahun.",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = { supabase: any; userId: string };

export async function canReadReports(context: Ctx): Promise<boolean> {
  const now = new Date().toISOString();
  const { data, error } = await context.supabase
    .from("rbac_user_roles")
    .select("rbac_roles!inner(code)")
    .eq("user_id", context.userId)
    .eq("status", "active")
    .lte("valid_from", now)
    .or(`valid_until.is.null,valid_until.gt.${now}`);
  if (error) return false;
  return ((data ?? []) as Array<{ rbac_roles: { code: string } | { code: string }[] }>)
    .flatMap((r) => (Array.isArray(r.rbac_roles) ? r.rbac_roles : [r.rbac_roles]))
    .some((r) => (REPORT_ROLES as readonly string[]).includes(r.code));
}

export const getManagementReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ from: z.string().max(10), to: z.string().max(10) }).parse(d))
  .handler(async ({ data, context }): Promise<ManagementReport> => {
    if (!(await canReadReports(context))) throw new Error("Laporan manajemen hanya untuk Admin, Approver, dan Operator.");
    const period = reportPeriod(data.from, data.to);
    if ("error" in period) throw new Error(PERIOD_ERRORS[period.error] ?? "Periode tidak valid.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchAllPages } = await import("@/lib/supabase/batch.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const { fromIso, toIso } = period;
    // Only the timestamp column of rows inside the period is read.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const times = (table: string, column: string, filter: (q: any) => any = (q) => q, select = `id, ${column}`) =>
      fetchAllPages<Record<string, unknown>>((lo, hi) =>
        filter(db.from(table).select(select)).gte(column, fromIso).lte(column, toIso).order("id").range(lo, hi),
      ).then((rows) => rows.map((r) => String(r[column])));
    const audit = (event: string) => times("admin_audit_log", "created_at", (q) => q.eq("entity_type", "course_enrollment").eq("event_type", event));
    const submitted = (kind: string) => times("review_subjects", "created_at", (q) => q.eq("kind", kind));
    // One count per submission: a publication approved again after a revision cycle is
    // still one approved publication (its first approval inside the period counts).
    const decided = (kind: string, decision: string) =>
      fetchAllPages<{ subject_id: string; decided_at: string }>((lo, hi) =>
        db.from("review_decisions").select("id, subject_id, decided_at, review_subjects!inner(kind)")
          .eq("decision", decision).eq("review_subjects.kind", kind)
          .gte("decided_at", fromIso).lte("decided_at", toIso).order("id").range(lo, hi),
      ).then((rows) => {
        const first = new Map<string, string>();
        for (const r of rows) if (!first.has(r.subject_id) || r.decided_at < first.get(r.subject_id)!) first.set(r.subject_id, r.decided_at);
        return [...first.values()];
      });

    const keys = [
      "enrol_applied", "enrol_approved", "enrol_rejected", "enrol_revision", "completion_approved", "completion_remedial",
      "certificates_issued", "tn_submitted", "tn_approved", "tn_closed", "tna_approved", "kr_submitted", "kr_approved",
      "module_submitted", "module_approved", "expert_submitted", "expert_approved", "service_submitted", "service_completed",
    ] as const;
    const values = await Promise.all([
      times("course_enrollment_applications", "created_at"),
      audit("course_enrollment_approved"),
      audit("course_enrollment_rejected"),
      audit("course_enrollment_revision_requested"),
      times("course_completions", "decided_at", (q) => q.eq("status", "approved")),
      times("course_completions", "decided_at", (q) => q.eq("status", "remedial")),
      times("certificates", "issue_date", (q) => q.eq("certificate_status", "issued")),
      submitted("training_need"),
      decided("training_need", "approve"),
      decided("training_need", "reject"),
      times("training_need_analyses", "decided_at", (q) => q.eq("status", "approved")),
      submitted("knowledge_resource"),
      decided("knowledge_resource", "approve"),
      submitted("module"),
      decided("module", "approve"),
      submitted("expert"),
      decided("expert", "approve"),
      times("expert_service_requests", "submitted_at"),
      times("expert_service_request_events", "created_at", (q) => q.eq("action", "complete")),
    ]);
    const series = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
    return { from: data.from, to: data.to, months: period.months, rows: summarize(series, period), generatedAt: new Date().toISOString() };
  });

// ============================================================================
// BARUNA Governance Review Foundation — Server functions (Phase 1.1)
// ----------------------------------------------------------------------------
// Institutional QA review layer. Reviewers issue recommendations only; final
// decisions are recorded by admin/management. All privileged writes (roles,
// audit log) go through the service-role client after in-handler role checks.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canOperateTrainingNeeds, getGovernanceRoles } from "./governance-roles";


const Recommendation = z.enum(["approve", "reject", "request_changes"]);
// Approval of a training request goes through its TNA (Slide 25, migration
// 20261126010000); here only "tutup" (reject) and "kembalikan" remain.
const Decision = z.enum(["reject", "return_for_revision"]);

async function assertRole(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: { supabase: any; userId: string },
  role: "admin" | "management" | "qa_reviewer",
) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: role,
  });
  if (error) throw new Error((error as { message?: string }).message ?? "role_check_failed");
  return Boolean(data);
}

// ─── Role queries ──────────────────────────────────────────────────────────
// Same rule as the database (public.has_role → rbac_user_roles), not the legacy
// user_roles table, so the page never shows access the database would refuse.
export const getMyRoles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<string[]> => getGovernanceRoles(context));

// ─── Reviewer queue ────────────────────────────────────────────────────────
export const listMyReviewQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("review_assignments")
      .select(
        "id, subject_id, status, due_at, assigned_at, conflict_of_interest_declared, conflict_of_interest_reason, review_subjects(id, kind, title, current_status, submitted_by)",
      )
      .eq("reviewer_id", context.userId)
      .in("status", ["active", "recused"])
      .order("assigned_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getReviewSubject = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: subject, error } = await context.supabase
      .from("review_subjects")
      .select("id, kind, external_ref, title, description, submitted_by, current_status, required_recommendations, metadata, created_at")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!subject) return null;

    const { data: assignment } = await context.supabase
      .from("review_assignments")
      .select("id, status, due_at, conflict_of_interest_declared, conflict_of_interest_reason, conflict_declared_at, template_version_id")
      .eq("subject_id", data.id)
      .eq("reviewer_id", context.userId)
      // A reviewer can be assigned again after a reassignment: show the newest.
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: myRecord } = await context.supabase
      .from("review_records")
      .select("id, recommendation, rationale, criteria, status, submitted_at, updated_at")
      .eq("subject_id", data.id)
      .eq("reviewer_id", context.userId)
      .in("status", ["draft", "submitted"])
      .maybeSingle();

    return { subject, assignment: assignment ?? null, myRecord: myRecord ?? null };
  });

// ─── Draft / submit / withdraw ─────────────────────────────────────────────
export const saveReviewDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        subjectId: z.string().uuid(),
        assignmentId: z.string().uuid(),
        recommendation: Recommendation,
        rationale: z.string().max(4000).optional(),
        criteria: z.record(z.unknown()).default({}),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // Migration 20261201020000: drafts are written only by review_record_save, which checks
    // the active assignment and refuses to change a recommendation already submitted.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: id, error } = await (context.supabase as any).rpc("review_record_save", {
      _subject_id: data.subjectId,
      _recommendation: data.recommendation,
      _rationale: data.rationale ?? null,
      _criteria: data.criteria,
    });
    if (error) throw new Error(toFriendlyReviewError(error.message));
    return { id: id as string, status: "draft" as const };
  });

export const submitReviewRecommendation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ recordId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Atomic RPC re-validates ownership, assignment status, COI, and criteria
    // against the assignment's template version schema. It also emits the
    // review_submitted audit entry.
    const { error } = await context.supabase.rpc("submit_review_recommendation", {
      _record_id: data.recordId,
    });
    if (error) throw new Error(toFriendlyReviewError(error.message));

    const { data: rec } = await context.supabase
      .from("review_records")
      .select("id, subject_id, status")
      .eq("id", data.recordId)
      .maybeSingle();
    // submit_review_recommendation already moves the request to decision_pending when
    // enough recommendations are in, in the same transaction.
    return rec ?? { id: data.recordId, subject_id: null, status: "submitted" };
  });

export const withdrawReviewRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ recordId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // review_record_withdraw also returns the request to under_review when fewer
    // submitted recommendations remain than required, and logs the event.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: res, error } = await (context.supabase as any).rpc("review_record_withdraw", { _record_id: data.recordId });
    if (error) throw new Error(toFriendlyReviewError(error.message));
    const r = res as { id: string; subject_id: string; subjectStatus: string };
    return { id: r.id, subject_id: r.subject_id, status: "withdrawn" as const, subjectStatus: r.subjectStatus };
  });

/** Readable messages for the reviewer's draft/withdraw errors. */
function toFriendlyReviewError(message: string): string {
  if (/record_already_submitted/.test(message)) return "Rekomendasi sudah dikirim dan tidak bisa diubah. Tarik dulu bila perlu diganti.";
  if (/request_in_tna_review/.test(message)) return "Permintaan ini sedang diajukan dalam TNA, jadi rekomendasinya tidak bisa ditarik.";
  if (/subject_not_open/.test(message)) return "Pengajuan ini sudah selesai, rekomendasi tidak bisa diubah lagi.";
  if (/assignment_not_active/.test(message)) return "Anda tidak lagi ditugaskan pada pengajuan ini.";
  if (/unresolved_conflict_of_interest/.test(message)) return "Anda sudah menyatakan konflik kepentingan pada pengajuan ini.";
  if (/Could not find the function/.test(message)) return "Fitur ini menunggu migrasi database 20261201020000.";
  return message;
}

// ─── Conflict of interest ──────────────────────────────────────────────────
export const declareConflict = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        assignmentId: z.string().uuid(),
        reason: z.string().min(1).max(1000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // One transaction: own ACTIVE assignment only, conflict columns + 'recused'
    // only, audit entry included (migration 20261021090000).
    const { data: updated, error } = await context.supabase.rpc(
      "review_assignment_declare_conflict" as never,
      { _assignment_id: data.assignmentId, _reason: data.reason } as never,
    );
    if (error) throw new Error(error.message);
    return updated as unknown as { id: string; subject_id: string; status: string };
  });

// ─── Admin / management ────────────────────────────────────────────────────
export const listPendingDecisions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await assertRole(context, "admin")) && !(await assertRole(context, "management"))) {
      throw new Error("forbidden");
    }
    const { data, error } = await context.supabase
      .from("review_subjects")
      .select("id, kind, title, current_status, submitted_by, created_at")
      .in("current_status", ["decision_pending", "under_review", "pending"])
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listSubmittedRecommendations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ subjectId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await assertRole(context, "admin")) && !(await assertRole(context, "management"))) {
      throw new Error("forbidden");
    }
    const { data: rows, error } = await context.supabase
      .from("review_records")
      .select("id, reviewer_id, recommendation, rationale, criteria, submitted_at")
      .eq("subject_id", data.subjectId)
      .eq("status", "submitted")
      .order("submitted_at", { ascending: true });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// Close or return a Request a Training submission (Slide 12/25). Approval happens
// through the TNA recommendation (tna.functions.ts). Expert, module and Knowledge Hub
// submissions are decided through their own verification RPCs; finalize_decision /
// return_for_revision refuse those kinds in the database (migration 20261020070000),
// and this function refuses them first. An Operator may only return a request during
// its completeness check (return_for_revision checks that, migration 20261126010000).
export const recordFinalDecision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        subjectId: z.string().uuid(),
        decision: Decision,
        rationale: z.string().trim().min(1, "Alasan keputusan wajib diisi.").max(5000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // Rights first (same rule as the console menu), then the submission.
    const decider = (await assertRole(context, "admin")) || (await assertRole(context, "management"));
    const operator = !decider && data.decision === "return_for_revision" && (await canOperateTrainingNeeds(context.supabase, context.userId));
    if (!decider && !operator) {
      throw new Error("forbidden: hanya Approver atau Administrator yang dapat memutuskan permintaan pelatihan.");
    }
    const { data: subject, error: subjectError } = await context.supabase
      .from("review_subjects")
      .select("id, kind")
      .eq("id", data.subjectId)
      .maybeSingle();
    if (subjectError) throw new Error(subjectError.message);
    if (!subject) throw new Error("Pengajuan tidak ditemukan.");
    if (subject.kind !== "training_need") {
      throw new Error(
        "Pengajuan expert, modul, dan publikasi diputuskan lewat menu Verifikasi masing-masing di Konsol Kurasi.",
      );
    }
    const { data: id, error } =
      data.decision === "return_for_revision"
        ? await context.supabase.rpc("return_for_revision", { _subject_id: data.subjectId, _rationale: data.rationale })
        : await context.supabase.rpc("finalize_decision", {
            _subject_id: data.subjectId,
            _decision: data.decision,
            _rationale: data.rationale,
          });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

// Subjects are created by submit_draft_for_review / submitTrainingNeedRequest and
// reviewers are assigned through assign_reviewer (governance-ops.functions.ts);
// the direct-write versions that lived here were removed with migration
// 20261021090000.

// ─── Audit trail (admin/management) ────────────────────────────────────────
export const listGovernanceAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ subjectId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await assertRole(context, "admin")) && !(await assertRole(context, "management"))) {
      throw new Error("forbidden");
    }
    const { data: rows, error } = await context.supabase
      .from("governance_audit_log")
      .select("id, event_type, actor_id, entity_type, entity_id, before, after, created_at")
      .eq("subject_id", data.subjectId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const exportGovernanceAuditCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        subjectId: z.string().uuid().optional(),
        eventType: z.string().max(100).optional(),
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
        limit: z.number().int().min(1).max(50000).default(5000),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    // Delegates to export_governance_audit_csv RPC. The RPC enforces the
    // admin/management gate, neutralises CSV formula injection, RFC4180
    // quotes fields, and logs the export in the audit trail itself.
    const args: Record<string, unknown> = { _limit: data.limit };
    if (data.subjectId) args._subject_id = data.subjectId;
    if (data.eventType) args._event_type = data.eventType;
    if (data.from) args._from = data.from;
    if (data.to) args._to = data.to;
    const { data: csv, error } = await context.supabase.rpc(
      "export_governance_audit_csv",
      args as never,
    );
    if (error) throw new Error(error.message);
    return { csv: (csv as string) ?? "" };
  });


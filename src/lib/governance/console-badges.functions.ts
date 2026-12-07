import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requirePermission } from "@/lib/auth/permissions.server";
import type { ConsoleMenuKey } from "./console-access.functions";

// Sidebar badges: how many items wait in each queue, so a curator sees new work
// without opening every menu. Counts only (head requests), and only for menus the
// account may open; the rule is the one each queue page uses for "Menunggu".
// The service-role client is used for counting because several queues are not
// readable through RLS; access is checked first (readConsoleAccess / users.read).

export type ConsoleBadges = Partial<Record<ConsoleMenuKey, number>>;
export type AdminBadges = { accessRequests?: number; trainerApplications?: number; serviceRequests?: number };

/** review_subjects still in the review chain (same as the "Menunggu" tabs). */
const OPEN_REVIEW = ["pending", "under_review", "decision_pending"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CountQuery = PromiseLike<{ count: number | null; error: any }>;

/** A failed count hides that one badge instead of breaking the sidebar. */
async function countOf(query: CountQuery): Promise<number | undefined> {
  try {
    const { count, error } = await query;
    return error ? undefined : (count ?? 0);
  } catch {
    return undefined;
  }
}

export const getConsoleBadges = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ConsoleBadges> => {
    const { readConsoleAccess } = await import("./console-access.server");
    const access = await readConsoleAccess(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const head = (table: string) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabaseAdmin as any).from(table).select("id", { count: "exact", head: true });
    const review = (kind: string) => head("review_subjects").eq("kind", kind).in("current_status", OPEN_REVIEW);

    const queries: Partial<Record<ConsoleMenuKey, () => CountQuery>> = {
      experts: () => review("expert"),
      modules: () => review("module"),
      publications: () => review("knowledge_resource"),
      trainingNeeds: () => trainingNeedWork(access.menus.trainingNeeds?.decide ?? false),
      enrollments: () => head("course_enrollment_applications").eq("status", "pending"),
      completions: () => completionWork(),
      programs: () => head("academy_program_drafts").eq("status", "submitted"),
      masterData: () => head("master_data_change_requests").eq("status", "pending"),
      // Drafts waiting for a decision, plus new submissions of forms marked "notify on submit"
      // (a failed count, e.g. before the migration, hides the badge).
      cms: () => cmsWork(),
      assignments: () => assignmentWork(access.menus.assignments?.decide ?? false),
      // Tagihan (3.3): bills still to issue plus proofs waiting for someone else's verification.
      billing: () => billingWork(),
    };
    const billingWork = async () => {
      const { readPaymentStaffWork } = await import("@/lib/notifications/payment-notifications.server");
      const work = await readPaymentStaffWork(context.userId);
      if (!work) return { count: 0, error: null };
      return { count: work.unbilled.reduce((n, o) => n + Number(o.count), 0) + (work.awaitingTotal ?? work.awaiting.length), error: null };
    };
    // Penugasan Expert (Slide 38): operational steps for those who operate, plus
    // proposals of someone else waiting for a decider.
    const assignmentWork = (canDecide: boolean) => serviceRequestWork(context.userId, canDecide);
    // Request a Training (Slide 25): open requests, plus for deciders the TNAs of someone
    // else waiting for approval (the TNA count is left out before migration 20261126010000).
    const trainingNeedWork = async (canDecide: boolean) => {
      const [open, tna] = await Promise.all([
        review("training_need"),
        canDecide
          ? head("training_need_analyses").eq("status", "submitted").neq("submitted_by", context.userId)
          : Promise.resolve({ count: 0, error: null }),
      ]);
      if (open.error) return { count: null, error: open.error };
      return { count: (open.count ?? 0) + (tna.error ? 0 : (tna.count ?? 0)), error: null };
    };
    // Persetujuan Kelulusan: Course Offering plus self-paced module certificates
    // (module_completions, migration 20261203020000; left out before it).
    const completionWork = async () => {
      const [course, mod] = await Promise.all([
        head("course_completions").eq("status", "pending_review"),
        head("module_completions").eq("status", "pending_review"),
      ]);
      if (course.error) return { count: null, error: course.error };
      return { count: (course.count ?? 0) + (mod.error ? 0 : (mod.count ?? 0)), error: null };
    };
    const cmsWork = async () => {
      const [drafts, subs] = await Promise.all([
        head("cms_drafts").eq("status", "submitted"),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabaseAdmin as any).from("cms_form_submissions").select("id, cms_forms!inner(notify_on_submit)", { count: "exact", head: true })
          .eq("status", "new").eq("cms_forms.notify_on_submit", true),
      ]);
      if (drafts.error || subs.error) return { count: null, error: drafts.error ?? subs.error };
      return { count: (drafts.count ?? 0) + (subs.count ?? 0), error: null };
    };
    const keys = (Object.keys(queries) as ConsoleMenuKey[]).filter((k) => access.menus[k]?.read);
    const values = await Promise.all(keys.map((k) => countOf(queries[k]!())));
    const out: ConsoleBadges = {};
    keys.forEach((k, i) => {
      if (values[i] !== undefined) out[k] = values[i];
    });
    return out;
  });

/**
 * Penugasan Expert work for one person: requests waiting for an operational step
 * (check, match, propose, re-propose after a decline or a returned proposal), plus,
 * for deciders, proposals made by someone else waiting for approval (#4b).
 */
async function serviceRequestWork(userId: string, canDecide: boolean): Promise<{ count: number | null; error: unknown }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const head = () => supabaseAdmin.from("expert_service_requests").select("id", { count: "exact", head: true });
  const [ops, approvals] = await Promise.all([
    head().in("status", ["submitted", "under_review", "expert_matching"]),
    canDecide
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (head() as any).eq("status", "assignment_review").neq("proposed_by", userId)
      : Promise.resolve({ count: 0, error: null }),
  ]);
  if (ops.error || approvals.error) return { count: null, error: ops.error ?? approvals.error };
  return { count: (ops.count ?? 0) + (approvals.count ?? 0), error: null };
}

export const getAdminBadges = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminBadges> => {
    await requirePermission(context, "users.read");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [accessRequests, trainerApplications, serviceRequests] = await Promise.all([
      countOf(supabaseAdmin.from("rbac_role_change_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
      countOf(supabaseAdmin.from("expert_trainer_applications").select("id", { count: "exact", head: true }).eq("status", "submitted")),
      // Penugasan Expert (Slide 38): requests waiting for an admin step (check, match, propose,
      // or approve someone else's proposal). Requests waiting for the expert or requester are not counted.
      countOf(serviceRequestWork(context.userId, true)),
    ]);
    return { accessRequests, trainerApplications, serviceRequests };
  });

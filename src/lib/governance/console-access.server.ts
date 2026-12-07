// ============================================================================
// Curation console access — server only.
// ----------------------------------------------------------------------------
// What the signed-in account may see and do in /governance, per menu. Nothing
// here is a new rule: every answer comes from the check that the menu's own
// server functions and decision RPCs already enforce, so the console can never
// show a button the server would refuse (and the server still checks anyway).
//
//   Verifikasi Expert     getExpertGovernanceAccess (experts.functions)
//   Verifikasi Modul      assertAdminOrReviewer (modules.functions) + _can_decide_review
//   Verifikasi Publikasi  assertAdminOrReviewer (publications.functions) + _can_decide_review
//   Persetujuan Peserta   assertAdminAccess (enrollments.functions) = _is_enrollment_admin
//   Permintaan Pelatihan  has_role(admin|management|qa_reviewer) or _tn_can_operate (operator|admin);
//                         decide = admin|management; operate = _tn_can_operate (cek kelengkapan, reviewer, TNA)
//   Program Academy       _program_can_manage (super_admin|admin|operator|approver); decide = _can_decide_review
//   Persetujuan Kelulusan completion_overview (_can_decide_review|operator|reviewer); decide = _can_decide_review
//   Konten Situs (CMS)    cms_overview (pengelola, reviewer kiriman, pemutus, publisher); decide = _can_decide_review
//   Penugasan Expert      _service_request_can_view (operator|admin|pemutus); decide = _can_decide_review
//   Profil Tanpa Akun     _expert_profile_can_view (sama); decide (= membuat/mengarsipkan) = _expert_profile_can_manage
// ============================================================================
import type { ConsoleAccess } from "./console-access.functions";
import { canOperateTrainingNeeds, getGovernanceRoles } from "./governance-roles";
import { REPORT_ROLES } from "@/lib/reports/management-report.functions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = { supabase: any; userId: string };

const PROGRAM_MANAGER_ROLES = ["super_admin", "admin", "operator", "approver"];
const COMPLETION_READER_ROLES = ["operator", "reviewer"];
const PUBLISHER_ROLES = ["publisher", "admin", "super_admin"];
// cms_overview opens for content editors (manager roles), submission reviewers, deciders
// and publishers (migration 20261118010000); the page itself shows what each may do.
const CMS_ROLES = ["super_admin", "admin", "operator", "approver", "publisher", "reviewer"];

export async function readConsoleAccess(context: Ctx): Promise<ConsoleAccess> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { getExpertGovernanceAccess } = await import("@/lib/admin/experts.functions");
  const { assertAdminOrReviewer: canReadModules } = await import("@/lib/admin/modules.functions");
  const { assertAdminOrReviewer: canReadPublications } = await import("@/lib/admin/publications.functions");
  const { assertAdminAccess: canUseEnrollments } = await import("@/lib/admin/enrollments.functions");

  const now = new Date().toISOString();
  const [experts, modulesRead, publicationsRead, enrollments, governanceRoles, decideReview, roleRows, isAdmin, assignmentsView, profilesManage, trainingOperate] =
    await Promise.all([
      getExpertGovernanceAccess(context),
      canReadModules(context),
      canReadPublications(context),
      canUseEnrollments(context),
      getGovernanceRoles(context),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabaseAdmin as any).rpc("_can_decide_review", { _uid: context.userId }),
      context.supabase
        .from("rbac_user_roles")
        .select("rbac_roles!inner(code)")
        .eq("user_id", context.userId)
        .eq("status", "active")
        .lte("valid_from", now)
        .or(`valid_until.is.null,valid_until.gt.${now}`),
      context.supabase.rpc("_is_service_admin", { _user_id: context.userId }),
      // Migration 20261123040000; before it is run the menu stays hidden (error -> false).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (context.supabase as any).rpc("_service_request_can_view", { _user_id: context.userId }),
      // Migration 20261124010000; before it is run the create button stays hidden.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (context.supabase as any).rpc("_expert_profile_can_manage", { _user_id: context.userId }),
      // Migration 20261126010000; before it is run Operators keep no access here (false).
      canOperateTrainingNeeds(context.supabase, context.userId),
    ]);

  if (decideReview.error) throw new Error(`Gagal memeriksa hak keputusan: ${decideReview.error.message}`);
  const canDecideReview = Boolean(decideReview.data);
  const trainingRead = governanceRoles.length > 0 || trainingOperate;
  const trainingDecide = governanceRoles.includes("admin") || governanceRoles.includes("management");

  const roles = Array.from(
    new Set(
      ((roleRows.data ?? []) as Array<{ rbac_roles: { code: string } | { code: string }[] }>).flatMap((row) =>
        Array.isArray(row.rbac_roles) ? row.rbac_roles.map((r) => r.code) : [row.rbac_roles.code],
      ),
    ),
  ).sort();

  return {
    roles,
    isAdmin: Boolean(isAdmin.data),
    menus: {
      experts: { read: experts.canRead, decide: experts.canRead && experts.canDecide },
      modules: { read: Boolean(modulesRead), decide: Boolean(modulesRead) && canDecideReview },
      // Slide 38: Operator/Admin propose, Approver/Admin approve someone else's proposal.
      assignments: { read: !assignmentsView.error && Boolean(assignmentsView.data), decide: !assignmentsView.error && Boolean(assignmentsView.data) && canDecideReview },
      // Slide 37/38: same lane; Operator/Admin create profiles without an account.
      expertProfiles: {
        read: !assignmentsView.error && Boolean(assignmentsView.data) && !profilesManage.error,
        decide: !profilesManage.error && Boolean(profilesManage.data),
      },
      publications: { read: Boolean(publicationsRead), decide: Boolean(publicationsRead) && canDecideReview },
      enrollments: { read: Boolean(enrollments), decide: Boolean(enrollments) },
      trainingNeeds: { read: trainingRead, decide: trainingDecide, operate: trainingOperate },
      // Same role list as public._program_can_manage (migration 20261104010000).
      programs: {
        read: roles.some((r) => PROGRAM_MANAGER_ROLES.includes(r)),
        decide: roles.some((r) => PROGRAM_MANAGER_ROLES.includes(r)) && canDecideReview,
      },
      // Same rule as public.completion_overview / completion_decide (migration 20261109010000).
      completions: {
        read: canDecideReview || roles.some((r) => COMPLETION_READER_ROLES.includes(r)),
        decide: canDecideReview,
      },
      // Same rule as public._can_view_master_data (migration 20261116010000): Operators
      // read and propose; Approver/Admin decide.
      masterData: { read: canDecideReview || roles.includes("operator"), decide: canDecideReview },
      // Same rule as public._can_publish (migration 20261116020000).
      publishing: {
        read: roles.some((r) => PUBLISHER_ROLES.includes(r)),
        decide: roles.some((r) => PUBLISHER_ROLES.includes(r)),
      },
      cms: { read: roles.some((r) => CMS_ROLES.includes(r)), decide: canDecideReview },
      // Same rule as getManagementReport (REPORT_ROLES); a report has nothing to decide.
      reports: { read: roles.some((r) => (REPORT_ROLES as readonly string[]).includes(r)), decide: false },
      // Same rule as public.payment_bills_issue (_program_can_manage) and payment_bill_cancel
      // (_can_decide_review), migration 20261207020000 (3.3, Slide 46).
      billing: {
        read: roles.some((r) => PROGRAM_MANAGER_ROLES.includes(r)),
        decide: roles.some((r) => PROGRAM_MANAGER_ROLES.includes(r)) && canDecideReview,
      },
    },
  };
}

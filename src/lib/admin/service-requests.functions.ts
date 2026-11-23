import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import type { ServiceRequest } from "@/lib/experts/portal-services.types";
import { toFriendlyServiceError } from "@/lib/experts/service-request-errors";

/**
 * PB-EXP-03 Expert Assignment console (Portal Admin and Konsol Kurasi). Every
 * check (role per step, state machine, optimistic lock, conflict of interest,
 * availability, four-eyes approval, facilitation history) lives in the
 * SECURITY DEFINER RPCs; these functions only validate input shape.
 * Roles (migration 20261123040000): Operator/Admin run the request and propose
 * candidates; Approver/Admin approve a proposal made by someone else and close
 * requests.
 */

// The RPCs added in 20261123030000/040000 are not in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRpc = { rpc: (fn: string, args?: Record<string, unknown>) => any };
const rpc = (supabase: unknown) => supabase as AnyRpc;

/** Result of public._expert_availability_check (Slide 38 "Cek Availability Expert"). */
export type ExpertAvailability = {
  status: "available" | "limited" | "unavailable" | "unknown";
  availableModes: string[];
  nextAvailableFrom: string | null;
  availableUntil: string | null;
  datesMissing: boolean;
  /** The expert recorded an unavailable period on the activity dates: cannot be proposed or approved. */
  blocked: boolean;
  /** Activity outside the expert's general window: warning only. */
  outsideWindow: boolean;
  periods: Array<{ startsOn: string; endsOn: string; reason: string | null }>;
  /** Other active assignments on overlapping dates: warning only. */
  clashes: Array<{ requestNumber: string; status: string; startsOn: string; endsOn: string }>;
};

export type AssignmentCandidate = {
  id: string;
  rank: number;
  expertId: string;
  expertName: string;
  expertSlug: string;
  headline: string | null;
  reason: string;
  status: "proposed" | "approved" | "not_selected" | "returned" | "withdrawn";
  /** Availability seen when the candidate was proposed. */
  availability: Partial<ExpertAvailability>;
  proposedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
};

export type AdminServiceRequest = ServiceRequest & {
  submittedAt: string | null;
  requesterId: string;
  requesterName: string | null;
  requesterEmail: string | null;
  assignedAt: string | null;
  facilitationHistoryId: string | null;
  assignmentRound: number;
  proposedAt: string | null;
  proposedByName: string | null;
  proposedByMe: boolean;
  /** Candidates of the current proposal round. */
  candidates: AssignmentCandidate[];
};

export type ServiceConsoleAccess = { canOperate: boolean; canDecide: boolean };

export type AdminServiceRequestPage = {
  items: AdminServiceRequest[];
  total: number;
  counts: { open: number; unassigned: number; awaitingApproval: number; confirmed: number; completed: number; closed: number };
  access: ServiceConsoleAccess;
};

export type AssignableExpert = {
  id: string;
  name: string;
  slug: string;
  headline: string | null;
  country: string | null;
  expertiseAreas: string[];
  ownerId: string | null;
  openAssignments: number;
  availability: ExpertAvailability;
};

export const ADMIN_SERVICE_REQUEST_FILTERS = [
  "open", "unassigned", "assignment_review", "information_requested", "confirmed", "scheduled", "completed", "declined", "cancelled", "all",
] as const;

export const listAdminServiceRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        status: z.enum(ADMIN_SERVICE_REQUEST_FILTERS).default("open"),
        search: z.string().trim().max(120).default(""),
        page: z.number().int().min(0).max(10_000).default(0),
        pageSize: z.number().int().min(1).max(100).default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }): Promise<AdminServiceRequestPage> => {
    const { data: result, error } = await context.supabase.rpc("admin_service_requests_list", {
      _status: data.status,
      _search: data.search || null,
      _limit: data.pageSize,
      _offset: data.page * data.pageSize,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return result as unknown as AdminServiceRequestPage;
  });

export const listAssignableExperts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ search: z.string().trim().max(120).default(""), requestId: z.string().uuid().optional() }).parse(input ?? {}),
  )
  .handler(async ({ context, data }): Promise<AssignableExpert[]> => {
    const { data: result, error } = await rpc(context.supabase).rpc("admin_service_request_assignable_experts", {
      _search: data.search || null,
      _request_id: data.requestId ?? null,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return (result ?? []) as AssignableExpert[];
  });

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD");
const DateRange = z
  .object({ startsOn: IsoDate, endsOn: IsoDate })
  .refine((v) => v.startsOn <= v.endsOn, { message: "Tanggal selesai tidak boleh sebelum tanggal mulai.", path: ["endsOn"] });

/** Availability of up to 10 experts for dates that are not saved yet (proposal form). */
export const checkExpertAvailability = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ requestId: z.string().uuid(), expertIds: z.array(z.string().uuid()).max(10), startsOn: IsoDate, endsOn: IsoDate }).parse(input),
  )
  .handler(async ({ context, data }): Promise<Record<string, ExpertAvailability>> => {
    if (data.expertIds.length === 0) return {};
    const { data: result, error } = await rpc(context.supabase).rpc("service_request_check_availability", {
      _request_id: data.requestId,
      _expert_ids: data.expertIds,
      _starts_on: data.startsOn,
      _ends_on: data.endsOn,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return (result ?? {}) as Record<string, ExpertAvailability>;
  });

export const setServiceRequestDates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ requestId: z.string().uuid(), expectedUpdatedAt: z.string().min(10).max(64), dates: DateRange }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: result, error } = await rpc(context.supabase).rpc("admin_service_request_set_dates", {
      _request_id: data.requestId,
      _starts_on: data.dates.startsOn,
      _ends_on: data.dates.endsOn,
      _expected_updated_at: data.expectedUpdatedAt,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return result as { id: string; status: string; startsOn: string; endsOn: string; updatedAt: string };
  });

export const proposeAssignmentCandidates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        requestId: z.string().uuid(),
        expectedUpdatedAt: z.string().min(10).max(64),
        dates: DateRange,
        candidates: z
          .array(z.object({ expertId: z.string().uuid(), reason: z.string().trim().min(10, "Alasan kandidat minimal 10 karakter.").max(1000) }))
          .min(1, "Pilih minimal satu kandidat.")
          .max(3, "Maksimal tiga kandidat."),
        note: z.string().trim().max(2000).optional(),
      })
      .refine((v) => new Set(v.candidates.map((c) => c.expertId)).size === v.candidates.length, {
        message: "Expert yang sama diusulkan lebih dari sekali.",
        path: ["candidates"],
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: result, error } = await rpc(context.supabase).rpc("service_request_propose_candidates", {
      _request_id: data.requestId,
      _candidates: data.candidates as unknown as Json,
      _starts_on: data.dates.startsOn,
      _ends_on: data.dates.endsOn,
      _expected_updated_at: data.expectedUpdatedAt,
      _note: data.note || null,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return result as { id: string; status: string; round: number };
  });

export const decideAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        requestId: z.string().uuid(),
        expectedUpdatedAt: z.string().min(10).max(64),
        decision: z.enum(["approve", "return"]),
        candidateId: z.string().uuid().optional(),
        note: z.string().trim().max(2000).optional(),
      })
      .superRefine((v, ctx) => {
        if (v.decision === "approve" && !v.candidateId) ctx.addIssue({ code: "custom", path: ["candidateId"], message: "Pilih kandidat." });
        if (v.decision === "return" && (v.note?.length ?? 0) < 5) {
          ctx.addIssue({ code: "custom", path: ["note"], message: "Tuliskan alasan mengembalikan usulan (minimal 5 karakter)." });
        }
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: result, error } = await rpc(context.supabase).rpc("service_request_decide_assignment", {
      _request_id: data.requestId,
      _decision: data.decision,
      _candidate_id: data.candidateId ?? null,
      _note: data.note || null,
      _expected_updated_at: data.expectedUpdatedAt,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return result as { id: string; status: string };
  });

const Completion = z
  .object({
    activityTitle: z.string().trim().min(3).max(240),
    organizer: z.string().trim().max(240).optional(),
    startDate: IsoDate.optional(),
    endDate: IsoDate.optional(),
    participantCount: z.number().int().min(0).max(100_000).optional(),
    country: z.string().trim().max(120).optional(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
    message: "Tanggal selesai tidak boleh sebelum tanggal mulai.",
    path: ["endDate"],
  });

/** Steps of admin_service_request_transition. Assigning goes through the proposal (#4b). */
export const ADMIN_SERVICE_ACTIONS = [
  "review", "matching", "unassign", "request_info", "schedule", "complete", "decline", "cancel",
] as const;
export type AdminServiceAction = (typeof ADMIN_SERVICE_ACTIONS)[number];
/** Closing a request is a decision (Approver/Admin); the other steps are operational (Operator/Admin). */
export const DECIDER_ACTIONS = new Set<AdminServiceAction>(["decline", "cancel"]);
export const MESSAGE_REQUIRED_ACTIONS = new Set<AdminServiceAction>(["request_info", "decline", "cancel", "unassign"]);

export const transitionAdminServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        requestId: z.string().uuid(),
        action: z.enum(ADMIN_SERVICE_ACTIONS),
        // Raw updated_at string from the list payload (microsecond precision):
        // never round-trip it through Date, or the optimistic lock always fails.
        expectedUpdatedAt: z.string().min(10).max(64),
        message: z.string().trim().max(2000).optional(),
        completion: Completion.optional(),
      })
      .superRefine((v, ctx) => {
        if (v.action === "complete" && !v.completion) {
          ctx.addIssue({ code: "custom", path: ["completion"], message: "Lengkapi data riwayat fasilitasi." });
        }
        if (MESSAGE_REQUIRED_ACTIONS.has(v.action) && (v.message?.length ?? 0) < 5) {
          ctx.addIssue({ code: "custom", path: ["message"], message: "Pesan wajib diisi (minimal 5 karakter)." });
        }
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: result, error } = await context.supabase.rpc("admin_service_request_transition", {
      _request_id: data.requestId,
      _action: data.action,
      _expected_updated_at: data.expectedUpdatedAt,
      _message: data.message || null,
      _expert_id: null,
      _completion: (data.completion ?? null) as Json,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return result as { id: string; status: string };
  });

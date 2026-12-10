import type { FileMeta, RequestStatus, RequestType } from "@/lib/experts";
import type { Json } from "@/integrations/supabase/types";

export type PortalAccess = "registered_user" | "expert_non_trainer" | "active_trainer";

export type TrainerModule = {
  id: string;
  title: string;
  summary: string | null;
  status: string;
  hours: number | null;
  version: number;
  language: string | null;
  moduleType: string;
  targetParticipants: string | null;
  updatedAt: string;
};

export type TrainingHistory = {
  id: string;
  title: string;
  organizer: string | null;
  role: string | null;
  startDate: string | null;
  endDate: string | null;
  participants: number | null;
  country: string | null;
};

export type TrainerPortalBootstrap = {
  access: PortalAccess;
  expertName?: string;
  trainerStatus?: string;
  /** Level quota computed in the database: approved/published + new modules waiting for review. */
  moduleQuota?: { limit: number; used: number; live: number; queued: number; level: string };
  trainer?: {
    expertId: string;
    fullName: string;
    title: string | null;
    organization: string | null;
    country: string | null;
    expertiseAreas: string[];
    languages: string[];
    trainingRoles: string[];
    level: "not_assigned" | "certified" | "advanced" | "senior" | "master";
    status: string;
    approvedAt: string;
    uniqueSuccessfulParticipants: number;
  };
  modules?: TrainerModule[];
  history?: TrainingHistory[];
  moduleDrafts?: Array<{
    id: string; title: string; status: string; subjectId: string | null;
    reviewStatus: string | null; payload: Json;
    createdAt: string; updatedAt: string;
    supersededDraftIds?: string[];
    reviewHistory: Array<{ kind: string; at: string; actor: string; decision: string; comment: string | null }>;
  }>;
  certificates?: Array<{
    id: string; type: string; title: string; subtitle: string | null;
    number: string; issueDate: string; documentUrl: string | null; metadata: Json;
  }>;
  recognitionRules?: Array<{ level: string; minimumParticipants: number; evidenceRequirements: string | null }>;
  analytics?: {
    countries: Array<{ country: string; participants: number }>;
    completionRate: number | null; averageRating: number | null; hasUnresolvedComplaint: boolean | null;
  };
};

export type ServiceRequestEvent = {
  id: string;
  actorRole: "requester" | "expert" | "admin";
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  message: string | null;
  createdAt: string;
};

export type ServiceRequest = {
  id: string;
  requestNumber: string;
  type: RequestType;
  status: string;
  payload: { values?: Record<string, string>; files?: Record<string, FileMeta> };
  createdAt: string;
  updatedAt: string;
  targetExpertId?: string | null;
  /** Set only after an admin assigned the request (Slide 38: approval before the assignment is active). */
  assignedExpert?: string | null;
  /** Expert the requester asked for, while not yet assigned. */
  preferredExpert?: string | null;
  targetExpertSlug?: string | null;
  completedAt?: string | null;
  /** Activity dates (YYYY-MM-DD), set from the form or by the BARUNA team (Slide 38). */
  activityStartsOn?: string | null;
  activityEndsOn?: string | null;
  events?: ServiceRequestEvent[];
};

/** Latest date a date field accepts; stops a mistyped year such as 262026 (the browser allows 6 digits). */
export const MAX_FORM_DATE = "2099-12-31";

/** A real YYYY-MM-DD date with a 4-digit year. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value && value <= MAX_FORM_DATE;
}

/** Friendly message for a date field, or null when it is fine. */
export function dateProblem(value: string, label: string): string | null {
  if (!value) return `Isi ${label}.`;
  return isIsoDate(value) ? null : `${label[0].toUpperCase()}${label.slice(1)} tidak valid. Periksa tahunnya (4 digit, mis. 12/12/2026).`;
}

/** "12 Des 2026" or "12–14 Des 2026"; null when no date is set. */
export function activityDatesText(startsOn?: string | null, endsOn?: string | null, locale = "id-ID"): string | null {
  if (!startsOn) return null;
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const a = fmt.format(new Date(`${startsOn}T00:00:00Z`));
  if (!endsOn || endsOn === startsOn) return a;
  return `${a} – ${fmt.format(new Date(`${endsOn}T00:00:00Z`))}`;
}

/** Pipeline stage for the progress bar. Closed states have no stage. */
const STATUS_MAP: Record<string, RequestStatus> = {
  draft: "Draft", submitted: "Submitted", under_review: "Under Review",
  expert_matching: "Expert Matching", assignment_review: "Expert Matching", expert_contacted: "Expert Matching",
  information_requested: "Under Review", confirmed: "Confirmed", scheduled: "Confirmed",
  completed: "Completed",
};

export function requestStatusLabel(status: string): RequestStatus {
  return STATUS_MAP[status] ?? "Submitted";
}

/** Exact state shown to people; never collapses declined/cancelled into "Completed". */
export const SERVICE_REQUEST_STATUS_TEXT: Record<string, string> = {
  draft: "Draft",
  submitted: "Submitted",
  under_review: "Under Review",
  expert_matching: "Expert Matching",
  assignment_review: "Assignment Awaiting Approval",
  expert_contacted: "Waiting for Expert",
  information_requested: "Information Requested",
  confirmed: "Confirmed",
  scheduled: "Scheduled",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

export const CLOSED_SERVICE_REQUEST_STATUSES = new Set(["completed", "declined", "cancelled"]);
/** The BARUNA team or the expert holds the request: the requester's page re-checks by itself (CATATAN 2dv). */
export const WAITING_ON_TEAM_SERVICE_STATUSES = new Set([
  "submitted", "under_review", "expert_matching", "assignment_review", "expert_contacted",
]);
/** Must match expert_service_request_cancel. */
export const REQUESTER_CANCELLABLE_STATUSES = new Set([
  "submitted", "under_review", "expert_matching", "assignment_review", "expert_contacted",
  "information_requested", "confirmed", "scheduled",
]);

export function serviceRequestStatusText(status: string): string {
  return SERVICE_REQUEST_STATUS_TEXT[status] ?? status.replaceAll("_", " ");
}

/** Latest information request message (the question the requester must answer). */
export function latestInfoRequest(events: ServiceRequestEvent[] | undefined): ServiceRequestEvent | null {
  const list = events ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].toStatus === "information_requested") return list[i];
  }
  return null;
}

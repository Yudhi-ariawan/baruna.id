// Loader for proposal-notifications.ts (server only; CATATAN 2ec): decisions on the
// Program Academy and CMS drafts the user wrote, read from governance_audit_log so every
// decision stays in the history (a revision request is still listed after the later
// approval), and decisions on the user's Data Master change requests.
import {
  buildProposalNotifs,
  DRAFT_DECISION_EVENTS,
  PROPOSAL_NOTICES_SINCE,
  type DraftDecision,
  type DraftSource,
  type MasterDataDecision,
  type ProposalNotif,
} from "./proposal-notifications";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLE: Record<DraftSource, string> = { program: "academy_program_drafts", cms: "cms_drafts" };
/** Drafts per source looked at; 100 ids also keep the log request inside URL limits. */
const DRAFT_LIMIT = 100;

export async function buildProposalNotifications(userId: string): Promise<ProposalNotif[]> {
  if (!UUID.test(userId)) return [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  const sinceIso = new Date(PROPOSAL_NOTICES_SINCE).toISOString();

  const draftDecisions = async (source: DraftSource): Promise<DraftDecision[]> => {
    // Drafts the user wrote or sent, touched since the feature went live. updated_at, not
    // decided_at: a draft sent again after a revision request may have its decision
    // cleared, and the earlier revision request must stay in the bell.
    const { data: drafts, error } = await db
      .from(TABLE[source])
      .select("id, kind")
      .or(`created_by.eq.${userId},submitted_by.eq.${userId}`)
      .gte("updated_at", sinceIso)
      .order("updated_at", { ascending: false })
      .limit(DRAFT_LIMIT);
    if (error) throw new Error(error.message);
    const kindOf = new Map(((drafts ?? []) as Array<{ id: string; kind: string }>).map((d) => [d.id, d.kind]));
    if (!kindOf.size) return [];
    const events = DRAFT_DECISION_EVENTS[source];
    const { data: log, error: lErr } = await db
      .from("governance_audit_log")
      .select("id, event_type, after, created_at")
      .in("event_type", Object.keys(events))
      .in("after->>draft_id", [...kindOf.keys()])
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(200);
    if (lErr) throw new Error(lErr.message);
    type Row = { id: string; event_type: string; after: { draft_id?: string; note?: string | null; payload?: unknown } | null; created_at: string };
    return ((log ?? []) as Row[])
      .filter((r) => r.after?.draft_id && kindOf.has(r.after.draft_id) && events[r.event_type])
      .map((r) => ({
        logId: r.id,
        source,
        draftId: r.after!.draft_id as string,
        draftKind: kindOf.get(r.after!.draft_id as string) as string,
        decision: events[r.event_type],
        note: r.after?.note ?? null,
        payload: r.after?.payload ?? null,
        createdAt: r.created_at,
      }));
  };

  const masterDecisions = async (): Promise<MasterDataDecision[]> => {
    const { data, error } = await db
      .from("master_data_change_requests")
      .select("id, summary, status, decision_note, decided_at")
      .eq("requested_by", userId)
      .in("status", ["approved", "rejected"])
      .gte("decided_at", sinceIso)
      .order("decided_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    type Row = { id: string; summary: string; status: "approved" | "rejected"; decision_note: string | null; decided_at: string };
    return ((data ?? []) as Row[]).map((r) => ({ id: r.id, summary: r.summary, status: r.status, note: r.decision_note, decidedAt: r.decided_at }));
  };

  // A failure in one source must not hide the others.
  const [program, cms, masterData] = await Promise.all([
    draftDecisions("program").catch(() => [] as DraftDecision[]),
    draftDecisions("cms").catch(() => [] as DraftDecision[]),
    masterDecisions().catch(() => [] as MasterDataDecision[]),
  ]);
  return buildProposalNotifs({ drafts: [...program, ...cms], masterData });
}

// Penugasan Expert (Slide 38): bell notifications for the BARUNA team. Requesters and
// experts already hear about the team's actions (notifications.functions.ts); this is
// the other direction, so the team knows when a request needs them without watching
// the console:
// * Operator/Admin: a new request, a requester answering the team's question, an
//   expert accepting or declining, a requester cancelling, and the decision on a
//   proposal they made (approved / returned);
// * Approver/Admin: a proposal by someone else waiting for approval (#4b).
// Built from the append-only event log, so nothing extra is stored.
import type { InAppNotification } from "./notifications.functions";

type RawNotif = InAppNotification & { subjectId: string };
type Copy = { type: InAppNotification["type"]; title: string; body: string };
type Ev = { id: string; request_id: string; actor_id: string | null; actor_role: string; action: string; to_status: string | null; message: string | null; created_at: string };
type Req = { id: string; request_number: string; requester_id: string; payload: unknown; proposed_by: string | null };
export type ServiceLaneRoles = { canOperate: boolean; canDecide: boolean; isAdmin: boolean };

/** Statuses a requester's answer goes back to when the TEAM asked (not the expert). */
const ADMIN_STAGES = new Set(["submitted", "under_review", "expert_matching"]);

function copyFor(ev: Ev, req: Req, userId: string, roles: ServiceLaneRoles): Copy | null {
  if (ev.actor_role === "requester" && roles.canOperate) {
    if (ev.action === "submit") return { type: "revision_requested", title: "Permintaan expert baru", body: "Periksa kelengkapannya, tetapkan tanggal kegiatan, lalu usulkan kandidat expert." };
    if (ev.action === "reply" && ev.to_status && ADMIN_STAGES.has(ev.to_status)) {
      return { type: "revision_requested", title: "Pemohon menjawab pertanyaan Anda", body: "Lanjutkan pemeriksaan atau usulkan kandidat expert." };
    }
    if (ev.action === "cancel") return { type: "info", title: "Pemohon membatalkan permintaan", body: "Permintaan ditutup oleh pemohon; tidak perlu tindakan." };
  }
  if (ev.actor_role === "expert" && roles.canOperate) {
    if (ev.action === "accept") return { type: "approved", title: "Expert menerima penugasan", body: "Tandai terjadwal setelah jadwal disepakati, lalu selesaikan untuk mencatat riwayat fasilitasi." };
    if (ev.action === "decline") return { type: "revision_requested", title: "Expert menolak penugasan", body: "Permintaan kembali ke Pencocokan: usulkan kandidat lain atau minta Approver/Admin menolak dengan alasan." };
  }
  if (ev.actor_role === "admin") {
    // A proposal of someone else waits for a decider.
    if (ev.action === "propose" && roles.canDecide && ev.actor_id !== userId) {
      return { type: "revision_requested", title: "Usulan penugasan menunggu persetujuan", body: "Setujui salah satu kandidat atau kembalikan usulan dengan alasan." };
    }
    // The proposer hears the decision on their proposal.
    if (req.proposed_by === userId && ev.actor_id !== userId) {
      if (ev.action === "assign" && ev.to_status === "expert_contacted") {
        return { type: "approved", title: "Usulan penugasan disetujui", body: "Expert sudah dihubungi; tunggu jawaban expert." };
      }
      if (ev.action === "return_proposal") {
        return { type: "revision_requested", title: "Usulan penugasan dikembalikan", body: "Usulkan kandidat lain sesuai catatan penyetuju." };
      }
    }
  }
  return null;
}

export async function buildServiceRequestAdminNotifications(userId: string, roles: ServiceLaneRoles): Promise<RawNotif[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: events } = await supabaseAdmin
    .from("expert_service_request_events")
    .select("id, request_id, actor_id, actor_role, action, to_status, message, created_at")
    .in("action", ["submit", "reply", "cancel", "accept", "decline", "propose", "assign", "return_proposal"])
    .order("created_at", { ascending: false })
    .limit(150);
  const candidates = ((events ?? []) as Ev[]).filter((e) => e.actor_id !== userId);
  if (!candidates.length) return [];

  const ids = [...new Set(candidates.map((e) => e.request_id))];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: requests, error } = await (supabaseAdmin as any)
    .from("expert_service_requests")
    .select("id, request_number, requester_id, payload, proposed_by")
    .in("id", ids);
  // Before migration 20261123040000 there is no proposed_by column: fall back without it.
  let rows = (requests ?? []) as Req[];
  if (error) {
    const { data: legacy } = await supabaseAdmin.from("expert_service_requests").select("id, request_number, requester_id, payload").in("id", ids);
    rows = ((legacy ?? []) as Omit<Req, "proposed_by">[]).map((r) => ({ ...r, proposed_by: null }));
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const targetUrl = roles.isAdmin ? "/admin/service-requests" : "/governance/expert-assignments";

  const out: RawNotif[] = [];
  for (const ev of candidates) {
    const req = byId.get(ev.request_id);
    // Requests the person made themselves are handled by someone else (cannot_process_own_request).
    if (!req || req.requester_id === userId) continue;
    const copy = copyFor(ev, req, userId, roles);
    if (!copy) continue;
    const values = ((req.payload as { values?: Record<string, string> } | null)?.values ?? {});
    const topic = values.eventName || values.trainingTitle || values.subjectArea || values.objective || values.technicalIssue || "";
    const message = ev.message?.trim();
    out.push({
      id: `sre-adm-${ev.id}`,
      subjectId: `sr-adm-${ev.request_id}`,
      type: copy.type,
      title: `${copy.title} (${req.request_number})`,
      body: [topic ? `“${topic}”.` : "", copy.body, message ? `Pesan: ${message}` : ""].filter(Boolean).join(" "),
      subjectKind: "service_request",
      subjectTitle: req.request_number,
      targetUrl,
      createdAt: ev.created_at,
      actorName: ev.actor_role === "expert" ? "Expert" : ev.actor_role === "admin" ? "Tim BARUNA" : "Pemohon",
    });
  }
  return out;
}

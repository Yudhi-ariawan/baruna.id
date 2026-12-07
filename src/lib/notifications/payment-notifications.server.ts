// Bell notifications of payments (kurikulum 3.3, Slide 46; Slide 13: every status change
// notifies). Built when read, like the other learning notifications:
// - participant: bill issued (from the bill), proof rejected / payment verified / bill
//   cancelled (from the audit trail, so a rejection stays in the history after payment);
// - staff: participants of paid offerings still without a bill (program managers) and
//   proofs waiting for verification by someone else (Approver/Admin; _payment_staff_work).
import type { InAppNotification } from "./notifications.functions";

type RawNotif = InAppNotification & { subjectId: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const PAYER = { participant: "Anda", institution: "instansi Anda", sponsor: "sponsor" } as Record<string, string>;

export async function buildPaymentNotifications(userId: string): Promise<RawNotif[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as Db;
  const [bills, events] = await Promise.all([
    db
      .from("payment_transactions")
      .select("id, reference, payer_type, payer_name, share_percent, payment_for, issued_at, course_offerings(offering_code, offering_title)")
      .eq("learner_id", userId)
      .order("issued_at", { ascending: false })
      .limit(100),
    db
      .from("governance_audit_log")
      .select("id, event_type, entity_id, after, created_at")
      .eq("subject_id", userId)
      .eq("entity_type", "payment_transaction")
      .in("event_type", ["payment_rejected", "payment_verified", "payment_bill_cancelled"])
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (bills.error) throw new Error(bills.error.message);
  type Bill = {
    id: string; reference: string; payer_type: string; payer_name: string | null; share_percent: number; payment_for: string; issued_at: string;
    course_offerings: { offering_code: string; offering_title: string } | null;
  };
  const rows = (bills.data ?? []) as Bill[];
  const byId = new Map(rows.map((b) => [b.id, b]));
  const out: RawNotif[] = rows.map((b) => {
    const title = b.course_offerings?.offering_title ?? "Pelatihan BARUNA";
    return {
      id: `pay-${b.id}-issued`,
      subjectId: `pay-${b.id}`,
      type: "info" as const,
      title: b.payment_for === "certificate" ? `Tagihan biaya sertifikat: "${title}"` : `Tagihan diterbitkan: "${title}"`,
      body: `Nomor ${b.reference}, ditagihkan ke ${PAYER[b.payer_type] ?? "pembayar"}${b.payer_type !== "participant" && b.payer_name ? ` (${b.payer_name})` : ""}, ${b.share_percent}% biaya. `
        + (b.payment_for === "certificate"
          ? "Kelulusan Anda sudah tercatat; kirim bukti bayar di halaman course, sertifikat terbit otomatis setelah pembayaran diverifikasi."
          : "Kirim bukti bayar di halaman course; akses belajar terbuka setelah pembayaran diverifikasi."),
      subjectKind: "other" as const,
      subjectTitle: title,
      targetUrl: b.course_offerings ? `/academy/course/${b.course_offerings.offering_code}` : "/academy/learn",
      createdAt: b.issued_at,
      actorName: "BARUNA Academy",
    };
  });
  type Ev = { id: string; event_type: string; entity_id: string | null; after: Record<string, unknown> | null; created_at: string };
  for (const e of ((events.error ? [] : events.data) ?? []) as Ev[]) {
    const b = e.entity_id ? byId.get(e.entity_id) : undefined;
    if (!b) continue;
    const title = b.course_offerings?.offering_title ?? "Pelatihan BARUNA";
    const note = String(e.after?.note ?? "").trim();
    const url = b.course_offerings ? `/academy/course/${b.course_offerings.offering_code}` : "/academy/learn";
    const content =
      e.event_type === "payment_verified"
        ? { type: "approved" as const, title: `Pembayaran lunas: "${title}"`, body: b.payment_for === "certificate"
            ? `Biaya sertifikat ${b.reference} sudah diverifikasi. Sertifikat Anda terbit dan bisa diunduh di halaman course.`
            : `Tagihan ${b.reference} sudah diverifikasi. Akses belajar terbuka bila semua tagihan Anda untuk course ini lunas.` }
        : e.event_type === "payment_rejected"
          ? { type: "revision_requested" as const, title: `Bukti bayar ditolak: "${title}"`, body: `${note || "Bukti bayar belum sesuai."} Kirim bukti baru untuk tagihan ${b.reference} di halaman course.` }
          : { type: "archived" as const, title: `Tagihan dibatalkan: "${title}"`, body: `Tagihan ${b.reference} dibatalkan.${note ? ` Alasan: ${note}` : ""}` };
    out.push({ id: `pay-${b.id}-${e.id}`, subjectId: `pay-${b.id}`, ...content, subjectKind: "other" as const, subjectTitle: title, targetUrl: url, createdAt: e.created_at, actorName: "BARUNA Academy" });
  }
  return out;
}

type StaffWork = {
  canManage: boolean;
  canDecide: boolean;
  unbilled: Array<{ offeringId: string; code: string; title: string; count: number; latest: string }>;
  /** Newest 50 proofs waiting; awaitingTotal is the real number (migration 20261207070000). */
  awaiting: Array<{ id: string; reference: string; code: string; title: string; paidAt: string; payerType: string; payerName: string | null }>;
  awaitingTotal?: number;
};

export async function readPaymentStaffWork(userId: string): Promise<StaffWork | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as Db).rpc("_payment_staff_work", { _uid: userId });
  // Before migration 20261207040000 there is nothing to report.
  if (error || !data?.canManage) return null;
  return data as StaffWork;
}

export async function buildPaymentStaffNotifications(userId: string): Promise<RawNotif[]> {
  const work = await readPaymentStaffWork(userId);
  if (!work) return [];
  const unbilled: RawNotif[] = work.unbilled.map((o) => ({
    // A new participant changes "latest", so the reminder comes back as unread.
    id: `pay-unbilled-${o.offeringId}-${o.latest}`,
    subjectId: `pay-unbilled-${o.offeringId}`,
    type: "info" as const,
    title: `Peserta belum ditagih: "${o.title}"`,
    body: `${o.count} tagihan belum diterbitkan untuk peserta course berbayar ini. Terbitkan di Konsol → Tagihan.`,
    subjectKind: "other" as const,
    subjectTitle: o.title,
    targetUrl: "/governance/billing",
    createdAt: o.latest,
    actorName: "BARUNA Academy",
  }));
  const awaiting: RawNotif[] = work.awaiting.map((t) => ({
    id: `pay-proof-${t.id}-${t.paidAt}`,
    subjectId: `pay-proof-${t.id}`,
    type: "info" as const,
    title: `Bukti bayar menunggu verifikasi: "${t.title}"`,
    body: `Tagihan ${t.reference} (${t.payerType === "participant" ? "peserta" : t.payerType === "institution" ? "instansi" : "sponsor"}${t.payerName ? `: ${t.payerName}` : ""}) sudah dikirim buktinya. Periksa di Konsol → Tagihan.`,
    subjectKind: "other" as const,
    subjectTitle: t.title,
    targetUrl: "/governance/billing",
    createdAt: t.paidAt,
    actorName: "BARUNA Academy",
  }));
  return [...unbilled, ...awaiting];
}

import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ServiceRequestTimeline } from "@/components/baruna/experts/ServiceRequestTimeline";
import { REQUEST_TYPE_CONFIG, formatDate } from "@/lib/experts";
import { serviceRequestStatusText } from "@/lib/experts/portal-services.types";
import { getServiceRequestFileUrl } from "@/lib/experts/service-request-files.functions";
import {
  DECIDER_ACTIONS,
  MESSAGE_REQUIRED_ACTIONS,
  transitionAdminServiceRequest,
  type AdminServiceAction,
  type AdminServiceRequest,
  type ServiceConsoleAccess,
} from "@/lib/admin/service-requests.functions";
import { ActivityDatesSection } from "./ActivityDatesSection";
import { AssignmentDecisionSection } from "./AssignmentDecisionSection";
import { ProposeCandidatesForm } from "./ProposeCandidatesForm";

/** "propose" opens the candidate proposal; the others are admin_service_request_transition steps. */
type PanelAction = AdminServiceAction | "propose";

/** Must match the state machine in admin_service_request_transition / service_request_propose_candidates. */
const ACTIONS_BY_STATUS: Record<string, PanelAction[]> = {
  submitted: ["review", "matching", "propose", "request_info", "decline", "cancel"],
  under_review: ["matching", "propose", "request_info", "decline", "cancel"],
  expert_matching: ["propose", "request_info", "decline", "cancel"],
  assignment_review: ["decline", "cancel"],
  expert_contacted: ["unassign", "decline", "cancel"],
  information_requested: ["decline", "cancel"],
  confirmed: ["schedule", "complete", "cancel"],
  scheduled: ["complete", "cancel"],
};

const ACTION_LABEL: Record<PanelAction, string> = {
  review: "Mulai Review",
  matching: "Mulai Pencocokan Expert",
  propose: "Usulkan Kandidat Expert",
  unassign: "Tarik Penugasan",
  request_info: "Minta Info ke Pemohon",
  schedule: "Tandai Terjadwal",
  complete: "Selesai & Catat Riwayat",
  decline: "Tolak Permintaan",
  cancel: "Batalkan",
};

/** Toast after each step: the new state, who received a notification, the next step. */
const AFTER_ACTION: Record<AdminServiceAction, { title: string; description: string }> = {
  review: { title: "Status: Ditinjau", description: "Pemohon mendapat notifikasi. Berikutnya: minta info bila kurang, atau Mulai Pencocokan." },
  matching: { title: "Status: Pencocokan expert", description: "Pemohon mendapat notifikasi. Berikutnya: Usulkan Kandidat Expert." },
  unassign: { title: "Penugasan ditarik", description: "Permintaan kembali ke Pencocokan; usulkan kandidat lain untuk disetujui." },
  request_info: { title: "Pertanyaan dikirim ke pemohon", description: "Status: Menunggu Info. Anda mendapat notifikasi di lonceng saat pemohon menjawab." },
  schedule: { title: "Status: Terjadwal", description: "Pemohon dan expert mendapat notifikasi. Setelah kegiatan berjalan, pilih Selesai & Catat Riwayat." },
  complete: { title: "Selesai dan tercatat", description: "Riwayat fasilitasi expert bertambah. Pemohon dan expert mendapat notifikasi." },
  decline: { title: "Permintaan ditolak", description: "Pemohon mendapat notifikasi beserta alasan Anda." },
  cancel: { title: "Permintaan dibatalkan", description: "Pemohon (dan expert, bila sudah ditugaskan) mendapat notifikasi beserta alasan Anda." },
};
const LABEL_KEYS: Record<string, string> = {
  eventName: "Nama kegiatan", trainingTitle: "Judul pelatihan", subjectArea: "Bidang", objective: "Tujuan",
  technicalIssue: "Isu teknis", organization: "Organisasi", country: "Negara", eventDate: "Tanggal",
  trainingDates: "Tanggal pelatihan", eventFormat: "Format", deliveryMode: "Mode", timeline: "Linimasa",
};

const allowed = (a: PanelAction, access: ServiceConsoleAccess) =>
  a === "propose" || !DECIDER_ACTIONS.has(a) ? access.canOperate : access.canDecide;

export function ServiceRequestActionPanel({
  request: r,
  access,
  onClose,
  onChanged,
}: {
  request: AdminServiceRequest;
  access: ServiceConsoleAccess;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const transition = useServerFn(transitionAdminServiceRequest);
  const openFile = useServerFn(getServiceRequestFileUrl);
  const [action, setAction] = useState<PanelAction | null>(null);
  const [message, setMessage] = useState("");
  const values = r.payload.values ?? {};
  const [completion, setCompletion] = useState({
    activityTitle: values.eventName || values.trainingTitle || values.subjectArea || "",
    organizer: values.organization || "",
    startDate: r.activityStartsOn ?? "",
    endDate: r.activityEndsOn ?? "",
    participantCount: "",
    country: values.country || "",
  });
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const actions = (ACTIONS_BY_STATUS[r.status] ?? []).filter((a) => allowed(a, access));

  const submit = async () => {
    if (!action || action === "propose" || inFlight.current) return;
    if (MESSAGE_REQUIRED_ACTIONS.has(action) && message.trim().length < 5) {
      toast.error("Pesan wajib diisi (minimal 5 karakter).");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      await transition({
        data: {
          requestId: r.id,
          action,
          expectedUpdatedAt: r.updatedAt,
          message: message.trim() || undefined,
          completion:
            action === "complete"
              ? {
                  activityTitle: completion.activityTitle.trim(),
                  organizer: completion.organizer.trim() || undefined,
                  startDate: completion.startDate || undefined,
                  endDate: completion.endDate || undefined,
                  participantCount: completion.participantCount === "" ? undefined : Number(completion.participantCount),
                  country: completion.country.trim() || undefined,
                }
              : undefined,
        },
      });
      // Say what happens next and who was told, so nobody is left guessing.
      toast.success(AFTER_ACTION[action].title, { description: AFTER_ACTION[action].description, duration: 7000 });
      await onChanged();
      onClose();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal memproses permintaan.");
      await onChanged();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const open = async (fileKey: string) => {
    try {
      const { url } = await openFile({ data: { requestId: r.id, fileKey } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal membuka berkas.");
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-navy">
            {r.requestNumber} · {REQUEST_TYPE_CONFIG[r.type]?.label ?? r.type}
          </DialogTitle>
          <DialogDescription>
            Status: <strong>{serviceRequestStatusText(r.status)}</strong> · Pemohon: {r.requesterName || r.requesterEmail || "—"} · Diajukan {formatDate(r.submittedAt || r.createdAt)}
          </DialogDescription>
        </DialogHeader>

        <section className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-slate-50 p-3 text-xs sm:grid-cols-2">
          {Object.entries(values).filter(([, v]) => v).slice(0, 24).map(([k, v]) => (
            <div key={k} className="min-w-0">
              <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">{LABEL_KEYS[k] ?? k}</span>
              <span className="block whitespace-pre-wrap break-words font-medium text-navy">{v}</span>
            </div>
          ))}
        </section>

        {Object.keys(r.payload.files ?? {}).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {Object.entries(r.payload.files ?? {}).map(([key, file]) => (
              <button key={key} type="button" disabled={!file.path} onClick={() => void open(key)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-marine hover:bg-muted disabled:opacity-50">
                <Paperclip className="h-3 w-3" /> {file.name}
              </button>
            ))}
          </div>
        )}

        <ActivityDatesSection request={r} canEdit={access.canOperate} onChanged={onChanged} />

        <p className="text-xs text-muted-foreground">
          Expert ditugaskan: <strong className="text-navy">{r.assignedExpert || "Belum ada"}</strong>
          {!r.assignedExpert && r.preferredExpert ? <> · Pilihan pemohon: <strong className="text-navy">{r.preferredExpert}</strong> (belum melihat permintaan ini)</> : null}
          {r.facilitationHistoryId && " · Tercatat di riwayat fasilitasi"}
        </p>

        {r.status === "assignment_review" && <AssignmentDecisionSection request={r} access={access} onChanged={onChanged} onClose={onClose} />}

        <details open={r.status !== "assignment_review"}>
          <summary className="cursor-pointer text-xs font-semibold text-marine">Riwayat aktivitas</summary>
          <ServiceRequestTimeline events={r.events} />
        </details>

        {actions.length > 0 ? (
          <section className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap gap-2">
              {actions.map((a) => (
                <button key={a} type="button" disabled={busy} onClick={() => setAction(a)} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${action === a ? "border-navy bg-navy text-white" : "border-border text-navy hover:bg-muted"} ${a === "decline" || a === "cancel" ? "text-destructive" : ""}`}>
                  {ACTION_LABEL[a]}
                </button>
              ))}
            </div>

            {action === "propose" && <ProposeCandidatesForm request={r} onCancel={() => setAction(null)} onDone={async () => { await onChanged(); onClose(); }} />}

            {action === "complete" && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Field label="Judul kegiatan *" value={completion.activityTitle} onChange={(v) => setCompletion((c) => ({ ...c, activityTitle: v }))} className="sm:col-span-2" />
                <Field label="Penyelenggara" value={completion.organizer} onChange={(v) => setCompletion((c) => ({ ...c, organizer: v }))} />
                <Field label="Negara" value={completion.country} onChange={(v) => setCompletion((c) => ({ ...c, country: v }))} />
                <Field label="Tanggal mulai" type="date" value={completion.startDate} onChange={(v) => setCompletion((c) => ({ ...c, startDate: v }))} />
                <Field label="Tanggal selesai" type="date" value={completion.endDate} onChange={(v) => setCompletion((c) => ({ ...c, endDate: v }))} />
                <Field label="Jumlah peserta" type="number" value={completion.participantCount} onChange={(v) => setCompletion((c) => ({ ...c, participantCount: v.replace(/[^0-9]/g, "") }))} />
              </div>
            )}

            {action && action !== "propose" && (
              <>
                <label className="block text-xs font-semibold text-navy">
                  {MESSAGE_REQUIRED_ACTIONS.has(action) ? (action === "unassign" ? "Alasan menarik penugasan *" : "Pesan untuk pemohon / expert *") : "Catatan (opsional)"}
                  <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
                </label>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => setAction(null)}>Batal</Button>
                  <Button size="sm" disabled={busy} onClick={() => void submit()} className="bg-navy text-white hover:bg-navy/90">
                    {busy ? "Memproses…" : `Konfirmasi: ${ACTION_LABEL[action]}`}
                  </Button>
                </div>
              </>
            )}
          </section>
        ) : (
          <p className="border-t border-border pt-4 text-xs text-muted-foreground">
            {r.status === "completed" || r.status === "declined" || r.status === "cancelled"
              ? "Permintaan ini sudah ditutup; tidak ada aksi yang tersedia."
              : "Tidak ada langkah untuk peran Anda pada status ini."}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, value, onChange, type = "text", className = "" }: { label: string; value: string; onChange: (v: string) => void; type?: string; className?: string }) {
  return (
    <label className={`block text-xs font-semibold text-navy ${className}`}>
      {label}
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} maxLength={240} className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
    </label>
  );
}

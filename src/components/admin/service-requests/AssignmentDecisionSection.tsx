// Slide 38 "Review & Approval Assignment": an Approver/Admin who did not make the
// proposal approves one candidate (the assignment becomes active and the expert is
// notified) or returns the proposal with a reason (back to matching).
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Hourglass, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { decideAssignment, type AdminServiceRequest, type ServiceConsoleAccess } from "@/lib/admin/service-requests.functions";
import { formatDate } from "@/lib/experts";
import { AvailabilityNotes } from "./AvailabilityNotes";

export function AssignmentDecisionSection({ request: r, access, onChanged, onClose }: { request: AdminServiceRequest; access: ServiceConsoleAccess; onChanged: () => Promise<void>; onClose: () => void }) {
  const decide = useServerFn(decideAssignment);
  const [returning, setReturning] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const pending = r.candidates.filter((c) => c.status === "proposed");
  const mayDecide = access.canDecide && !r.proposedByMe;

  const run = async (decision: "approve" | "return", candidateId?: string, name?: string) => {
    if (inFlight.current) return;
    if (decision === "return" && note.trim().length < 5) return toast.error("Tuliskan alasan mengembalikan usulan (minimal 5 karakter).");
    inFlight.current = true;
    setBusy(true);
    try {
      await decide({ data: { requestId: r.id, expectedUpdatedAt: r.updatedAt, decision, candidateId, note: note.trim() || undefined } });
      toast.success(
        decision === "approve" ? `Penugasan disetujui: ${name}` : "Usulan dikembalikan ke Pencocokan",
        {
          description: decision === "approve"
            ? "Expert dan pemohon mendapat notifikasi. Tunggu expert menerima, bertanya, atau menolak."
            : "Pengusul mendapat notifikasi beserta alasan Anda dan dapat mengusulkan kandidat baru.",
          duration: 8000,
        },
      );
      await onChanged();
      onClose();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal menyimpan keputusan.");
      await onChanged();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/40 p-3 text-xs">
      <p className="font-bold text-violet-900">
        Usulan penugasan (ronde {r.assignmentRound}) · diusulkan {r.proposedByMe ? "oleh Anda" : r.proposedByName ? `oleh ${r.proposedByName}` : ""}{r.proposedAt ? `, ${formatDate(r.proposedAt)}` : ""}
      </p>
      <ol className="space-y-2">
        {pending.map((c) => (
          <li key={c.id} className="rounded-lg border border-border bg-white p-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">Kandidat {c.rank}: {c.expertName}</p>
                {c.headline && <p className="truncate text-muted-foreground">{c.headline}</p>}
                <p className="mt-1 whitespace-pre-wrap text-foreground/80">Alasan: {c.reason}</p>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">Ketersediaan saat diusulkan (dicek ulang saat disetujui)</p>
                <AvailabilityNotes availability={c.availability} compact />
              </div>
              {mayDecide && (
                <Button size="sm" disabled={busy} onClick={() => void run("approve", c.id, c.expertName)} className="h-8 bg-emerald-700 text-xs text-white hover:bg-emerald-800">
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Setujui kandidat ini
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>

      {mayDecide ? (
        returning ? (
          <div className="space-y-2">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} placeholder="Alasan mengembalikan usulan (dikirim ke pengusul)…" className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-marine/30" />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setReturning(false)}>Batal</Button>
              <Button size="sm" disabled={busy} onClick={() => void run("return")} className="bg-navy text-white hover:bg-navy/90">{busy ? "Menyimpan…" : "Kembalikan Usulan"}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block min-w-0 flex-1 text-[11px] text-muted-foreground">
              Catatan persetujuan (opsional)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className="mt-0.5 w-full rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-marine/30" />
            </label>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setReturning(true)} className="h-8 text-xs"><Undo2 className="mr-1 h-3.5 w-3.5" /> Kembalikan usulan</Button>
          </div>
        )
      ) : (
        <p className="inline-flex items-center gap-1.5 text-violet-900">
          <Hourglass className="h-3.5 w-3.5" />
          {r.proposedByMe
            ? "Usulan Anda menunggu persetujuan Approver/Admin lain (Anda tidak dapat menyetujui usulan sendiri)."
            : "Menunggu keputusan Approver/Admin."}
        </p>
      )}
    </section>
  );
}

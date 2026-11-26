// "Approval Rekomendasi" (Slide 25): another Approver/Admin approves the TNA
// recommendation (deciding every request in it) or returns it to its author. The
// author, or a decider, may also withdraw the TNA; its requests are then released.
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, RotateCcw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { decideTna, withdrawTna, type TnaDetail } from "@/lib/governance/tna.functions";
import { RECOMMENDATION_SHORT, tnaField } from "./labels";

type Props = { tna: TnaDetail; onChanged: () => Promise<unknown> | void };

export function TnaDecisionPanel({ tna, onChanged }: Props) {
  const decide = useServerFn(decideTna);
  const withdraw = useServerFn(withdrawTna);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const count = tna.requests.filter((r) => !r.released).length;

  const run = async (fn: () => Promise<unknown>, done: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      setNote("");
      setReason("");
      setShowWithdraw(false);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal memproses TNA.");
    } finally {
      inFlight.current = false;
      setBusy(false);
      await onChanged();
    }
  };

  const approve = () => {
    const what = tna.recommendation === "close"
      ? `menutup ${count} permintaan dengan alasan rekomendasi`
      : tna.recommendation === "new_master_course"
        ? `menyetujui ${count} permintaan dan membuat draf Master Course "${tna.proposedCourseTitle}"`
        : `menyetujui ${count} permintaan dan mengarahkan pemohon ke "${tna.offering?.title ?? "program"}"`;
    if (!window.confirm(`Setujui rekomendasi TNA ini? Tindakan ini akan ${what}. Pemohon langsung diberi tahu.`)) return;
    void run(() => decide({ data: { id: tna.id, decision: "approve", note, expectedUpdatedAt: tna.updatedAt } }), "Rekomendasi TNA disetujui");
  };
  const sendBack = () => {
    if (note.trim().length < 10) return toast.error("Tuliskan catatan untuk penyusun (minimal 10 karakter).");
    void run(() => decide({ data: { id: tna.id, decision: "return", note, expectedUpdatedAt: tna.updatedAt } }), "TNA dikembalikan ke penyusun");
  };
  const cancel = () => {
    if (reason.trim().length < 5) return toast.error("Tuliskan alasan penarikan (minimal 5 karakter).");
    void run(() => withdraw({ data: { id: tna.id, reason, expectedUpdatedAt: tna.updatedAt } }), "TNA ditarik; permintaannya bisa dikelompokkan lagi");
  };

  return (
    <div className="space-y-3">
      {tna.status === "submitted" && !tna.canDecide ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {tna.decideBlockedReason === "author"
            ? "Anda menyusun atau mengajukan TNA ini, jadi persetujuannya oleh Approver/Admin lain."
            : tna.decideBlockedReason === "participant"
              ? "Anda pemohon atau reviewer salah satu permintaan di TNA ini, jadi persetujuannya oleh Approver/Admin lain."
              : "Menunggu persetujuan Approver/Admin."}
        </p>
      ) : null}
      {tna.canDecide ? (
        <div className="space-y-2 rounded-xl border border-marine/30 bg-marine/[0.03] p-3">
          <p className="text-xs text-navy">
            Rekomendasi: <b>{tna.recommendation ? RECOMMENDATION_SHORT[tna.recommendation] : "-"}</b>. Menyetujui akan memutuskan <b>{count}</b> permintaan sekaligus.
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="Catatan (wajib bila dikembalikan, tercatat di jejak audit)"
            className={tnaField}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={approve} className="bg-emerald-600 text-white hover:bg-emerald-700">
              <CheckCircle2 className="mr-1 h-4 w-4" /> Setujui rekomendasi
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={sendBack} className="border-amber-400 text-amber-800">
              <RotateCcw className="mr-1 h-4 w-4" /> Kembalikan ke penyusun
            </Button>
          </div>
        </div>
      ) : null}
      {tna.canWithdraw ? (
        showWithdraw ? (
          <div className="space-y-2 rounded-xl border border-border p-3">
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={2}
              placeholder="Alasan TNA ditarik (wajib)" className={tnaField} />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setShowWithdraw(false)}>Batal</Button>
              <Button size="sm" variant="destructive" disabled={busy} onClick={cancel}>Tarik TNA</Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setShowWithdraw(true)} className="text-muted-foreground">
            <Undo2 className="mr-1 h-4 w-4" /> Tarik TNA
          </Button>
        )
      ) : null}
    </div>
  );
}

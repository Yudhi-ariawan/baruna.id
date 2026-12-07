// Console actions on one bill (3.3 hari 2-3): view the proof, verify or reject it
// (Approver/Admin, not the person who sent it), cancel an unpaid bill, or upload a proof
// on behalf of the payer (e.g. a sponsor that transferred directly).
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Ban, CheckCircle2, ExternalLink, Loader2, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { cancelBill, decidePayment, getPaymentProofUrl } from "@/lib/academy/billing.functions";
import type { BillItem } from "@/lib/academy/billing";
import { PaymentProofForm } from "@/components/baruna/learning/PaymentProofForm";

type Mode = null | "cancel" | "reject" | "upload";

export function BillRowActions({ bill: b, canDecide, onChanged }: { bill: BillItem; canDecide: boolean; onChanged: () => void }) {
  const cancelFn = useServerFn(cancelBill);
  const decideFn = useServerFn(decidePayment);
  const urlFn = useServerFn(getPaymentProofUrl);
  const [mode, setMode] = useState<Mode>(null);
  const [note, setNote] = useState("");
  const done = (msg: string) => {
    toast.success(msg);
    setMode(null);
    setNote("");
    onChanged();
  };
  const fail = (e: unknown) => {
    toast.error(e instanceof Error ? e.message : String(e));
    onChanged();
  };
  const cancelM = useMutation({
    mutationFn: () => cancelFn({ data: { id: b.id, note: note.trim(), expectedUpdatedAt: b.updatedAt } }),
    onSuccess: () => done("Tagihan dibatalkan."),
    onError: fail,
  });
  const decideM = useMutation({
    mutationFn: (decision: "verify" | "reject") =>
      decideFn({ data: { billId: b.id, decision, note: note.trim() || null, expectedUpdatedAt: b.updatedAt } }),
    onSuccess: (_r, decision) => done(decision === "verify" ? "Pembayaran diverifikasi: lunas." : "Bukti ditolak, pembayar diminta mengirim ulang."),
    onError: fail,
  });
  const busy = cancelM.isPending || decideM.isPending;
  const openProof = async () => {
    try {
      const { url } = await urlFn({ data: { billId: b.id } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const btn = "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold disabled:opacity-50";

  return (
    <div className="flex w-60 flex-col items-start gap-1.5">
      {b.hasProof ? (
        <button type="button" onClick={() => void openProof()} className={`${btn} border border-border text-navy hover:bg-muted`}>
          <ExternalLink className="h-3 w-3" /> Lihat bukti
        </button>
      ) : null}

      {b.status === "paid" && canDecide && !b.mine && mode === null ? (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} data-action="verify"
            onClick={() => { if (window.confirm(`Verifikasi ${b.reference} sebagai LUNAS?\n\nSetelah lunas, tagihan tidak bisa diubah lagi.`)) decideM.mutate("verify"); }}
            className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>
            {decideM.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />} Verifikasi lunas
          </button>
          <button type="button" disabled={busy} onClick={() => { setMode("reject"); setNote(""); }} className={`${btn} border border-red-200 text-red-700 hover:bg-red-50`}>
            <XCircle className="h-3 w-3" /> Tolak bukti
          </button>
        </div>
      ) : null}
      {b.status === "paid" && canDecide && b.mine ? (
        <p className="text-[11px] text-muted-foreground">Bukti yang Anda kirim diverifikasi Approver/Admin lain.</p>
      ) : null}

      {(b.status === "pending" || b.status === "rejected") && mode === null ? (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setMode("upload")} className={`${btn} border border-marine/40 text-marine hover:bg-marine/5`}>
            <Upload className="h-3 w-3" /> Unggah bukti
          </button>
          {canDecide ? (
            <button type="button" onClick={() => { setMode("cancel"); setNote(""); }} className={`${btn} border border-red-200 text-red-700 hover:bg-red-50`}>
              <Ban className="h-3 w-3" /> Batalkan
            </button>
          ) : null}
        </div>
      ) : null}

      {mode === "upload" ? (
        <div className="w-full">
          <PaymentProofForm bill={{ id: b.id, updatedAt: b.updatedAt }} lang="id" onDone={() => done("Bukti terkirim, menunggu verifikasi.")} onError={(m) => fail(new Error(m))} />
          <button type="button" onClick={() => setMode(null)} className="mt-1 text-[11px] text-muted-foreground underline">Tutup</button>
        </div>
      ) : null}

      {mode === "cancel" || mode === "reject" ? (
        <div className="w-full space-y-1.5">
          <textarea className="w-full rounded-lg border border-border px-2 py-1 text-xs" rows={2} maxLength={2000} value={note}
            placeholder={mode === "cancel" ? "Alasan, mis. peserta mengundurkan diri" : "Alasan, mis. nominal transfer tidak sesuai"}
            onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-1.5">
            <button type="button" disabled={busy || note.trim().length < 5}
              onClick={() => (mode === "cancel" ? cancelM.mutate() : decideM.mutate("reject"))}
              className={`${btn} bg-red-600 text-white`}>
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : null} {mode === "cancel" ? "Batalkan tagihan" : "Tolak bukti"}
            </button>
            <button type="button" onClick={() => setMode(null)} className={`${btn} border border-border`}>Tutup</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// Bills of one Course Offering (3.3 hari 2): reference, payer, share, amount, status,
// and cancelling an unpaid bill with a reason (Approver/Admin).
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Ban, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cancelBill } from "@/lib/academy/billing.functions";
import { BILL_PAYER_LABEL, BILL_STATUS_LABEL, billAmountText, type BillItem, type BillStatus } from "@/lib/academy/billing";

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(d)) : "-");

const STATUS_CLS: Record<BillStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  paid: "bg-sky-100 text-sky-900",
  verified: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-100 text-red-800",
  cancelled: "bg-slate-100 text-slate-600",
};

export function BillsTable({ items, canCancel, onChanged }: { items: BillItem[]; canCancel: boolean; onChanged: () => void }) {
  const cancelFn = useServerFn(cancelBill);
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const m = useMutation({
    mutationFn: (b: BillItem) => cancelFn({ data: { id: b.id, note: note.trim(), expectedUpdatedAt: b.updatedAt } }),
    onSuccess: () => {
      toast.success("Tagihan dibatalkan.");
      setCancelFor(null);
      setNote("");
      onChanged();
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : String(e));
      onChanged();
    },
  });

  if (items.length === 0) {
    return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Belum ada tagihan untuk offering ini.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-white">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Nomor referensi</th>
            <th className="px-3 py-2">Peserta</th>
            <th className="px-3 py-2">Ditagihkan ke</th>
            <th className="px-3 py-2">Porsi</th>
            <th className="px-3 py-2">Nominal</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Diterbitkan</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {items.map((b) => (
            <tr key={b.id} className="border-t border-border align-top" data-bill={b.reference}>
              <td className="px-3 py-2 font-mono text-xs font-semibold text-navy">{b.reference}</td>
              <td className="px-3 py-2">
                {b.participant ?? <span className="text-muted-foreground">(akun dihapus)</span>}
                {b.enrolmentStatus === "withdrawn" ? <span className="ml-1 text-[11px] text-amber-700">· mengundurkan diri</span> : null}
              </td>
              <td className="px-3 py-2">
                <span className="block text-xs text-muted-foreground">{BILL_PAYER_LABEL[b.payerType]}</span>
                {b.payerName ?? <span className="text-amber-800">nama belum diisi</span>}
              </td>
              <td className="px-3 py-2">{b.sharePercent}%</td>
              <td className="px-3 py-2 text-xs">{billAmountText(b.amount, b.currency)}</td>
              <td className="px-3 py-2">
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLS[b.status]}`}>{BILL_STATUS_LABEL[b.status]}</span>
                {b.decisionNote ? <span className="mt-1 block text-[11px] text-muted-foreground">{b.decisionNote}</span> : null}
              </td>
              <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(b.issuedAt)}</td>
              <td className="px-3 py-2">
                {canCancel && (b.status === "pending" || b.status === "rejected") ? (
                  cancelFor === b.id ? (
                    <div className="w-56 space-y-1.5">
                      <textarea className="w-full rounded-lg border border-border px-2 py-1 text-xs" rows={2} maxLength={2000} value={note}
                        placeholder="Alasan, mis. peserta mengundurkan diri" onChange={(e) => setNote(e.target.value)} />
                      <div className="flex gap-1.5">
                        <button type="button" disabled={m.isPending || note.trim().length < 5} onClick={() => m.mutate(b)}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50">
                          {m.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : null} Batalkan tagihan
                        </button>
                        <button type="button" onClick={() => setCancelFor(null)} className="rounded-lg border border-border px-2.5 py-1 text-xs">Tutup</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => { setCancelFor(b.id); setNote(""); }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50">
                      <Ban className="h-3 w-3" /> Batalkan
                    </button>
                  )
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

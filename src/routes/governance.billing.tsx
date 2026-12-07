// Tagihan (kurikulum 3.3 hari 2, Slide 46 "Buat/Terbitkan Billing"): pick a paid Course
// Offering, see its payment scheme and bills, and issue the bills of participants who have
// none yet. Rules (who is billed, statuses, roles) are in migration 20261207020000.
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, Loader2, Receipt } from "lucide-react";
import { toast } from "sonner";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { BillsTable } from "@/components/governance/billing/BillsTable";
import { ReconciliationPanel } from "@/components/governance/billing/ReconciliationPanel";
import { getBillsOverview, issueBills, listBillableOfferings } from "@/lib/academy/billing.functions";
import { BILL_STATUS_LABEL, type BillStatus } from "@/lib/academy/billing";
import { paymentPublicSummary } from "@/lib/academy/payment-scheme";

export const Route = createFileRoute("/governance/billing")({
  head: () => ({ meta: [{ title: "Tagihan — Konsol Kurasi" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: BillingPage,
});

const STATUSES: BillStatus[] = ["pending", "paid", "verified", "rejected", "cancelled"];

function BillingPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listBillableOfferings);
  const overviewFn = useServerFn(getBillsOverview);
  const issueFn = useServerFn(issueBills);
  const [picked, setPicked] = useState<string | null>(null);
  // "Per offering" (issue / verify) or "Rekonsiliasi" across offerings (3.3 hari 4).
  const [view, setView] = useState<"offering" | "report">("offering");

  const offeringsQ = useQuery({ queryKey: ["governance", "billing", "offerings"], queryFn: () => listFn(), staleTime: 30_000 });
  const offerings = offeringsQ.data ?? [];
  const selectedId = picked ?? offerings[0]?.id ?? null;
  const selected = offerings.find((o) => o.id === selectedId) ?? null;
  const overviewQ = useQuery({
    queryKey: ["governance", "billing", "overview", selectedId],
    queryFn: () => overviewFn({ data: { offeringId: selectedId! } }),
    enabled: Boolean(selectedId),
    staleTime: 10_000,
  });
  const ov = overviewQ.data;
  const refresh = () => void qc.invalidateQueries({ queryKey: ["governance", "billing"] });
  // What the issue button can do for this offering (the server checks the same).
  const issueState: { enabled: boolean; label: string; hint?: string } = !ov
    ? { enabled: false, label: "Terbitkan tagihan" }
    : ov.profile.paymentFor === "certificate"
      // Certificate fee: billed with the completion; a cancelled bill can be issued again here (20261207070000).
      ? ov.unbilled > 0
        ? { enabled: true, label: `Terbitkan ulang tagihan sertifikat (${ov.unbilled})`, hint: "Untuk peserta yang sudah lulus dan sertifikatnya tertahan tanpa tagihan (mis. tagihan sebelumnya dibatalkan)." }
        : { enabled: false, label: "Ditagih bersama sertifikat", hint: "Biaya sertifikat (Gratis belajar) ditagih otomatis saat kelulusan peserta disetujui; sertifikat terbit setelah lunas." }
      : (selected?.participants ?? 0) === 0
        ? { enabled: false, label: "Belum ada peserta terdaftar", hint: "Tagihan dibuat untuk peserta yang sudah terdaftar di offering ini." }
        : ov.unbilled > 0
          ? { enabled: true, label: `Terbitkan tagihan (${ov.unbilled})` }
          : { enabled: false, label: "Semua peserta sudah ditagih" };

  const issueM = useMutation({
    mutationFn: () => issueFn({ data: { offeringId: selectedId! } }),
    onSuccess: (r) => {
      toast.success(r.created ? `${r.created} tagihan diterbitkan.` : "Semua peserta sudah punya tagihan.");
      refresh();
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : String(e));
      refresh();
    },
  });
  const issue = () => {
    if (!ov) return;
    const what = ov.profile.paymentFor === "certificate"
      ? `${ov.unbilled} tagihan biaya sertifikat untuk peserta yang sudah lulus`
      : `${ov.unbilled} tagihan untuk peserta yang belum ditagih`;
    if (!window.confirm(`Terbitkan ${what}?\n\nNomor referensi dibuat otomatis. Nominal menyusul setelah tarif resmi (PNBP) berlaku.`)) return;
    issueM.mutate();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-navy"><Receipt className="h-6 w-6 text-marine" /> Tagihan</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Tagihan peserta untuk Course Offering berbayar (Slide 46). Siapa yang ditagih mengikuti penanggung biaya offering:
          peserta, instansi peserta, sponsor, atau berbagi biaya. Pembayaran terpisah dan tidak menentukan kelulusan (Slide 22/24).
          Nominal belum ada karena tarif resmi (PNBP) belum ditetapkan.
        </p>
      </div>

      <div className="flex gap-1 border-b border-border" role="tablist">
        {([["offering", "Per offering"], ["report", "Rekonsiliasi"]] as const).map(([key, text]) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setView(key)} data-tab={key}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${view === key ? "border-marine text-marine" : "border-transparent text-muted-foreground hover:text-navy"}`}>
            {text}
          </button>
        ))}
      </div>
      {view === "report" ? <ReconciliationPanel offerings={offerings} /> : null}

      {offeringsQ.isLoading ? <LoadingSkeleton /> : null}
      {offeringsQ.isError ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{String((offeringsQ.error as Error).message)}</p> : null}
      {view === "offering" && !offeringsQ.isLoading && !offeringsQ.isError && offerings.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Belum ada Course Offering berbayar. Offering gratis, dana pemerintah, atau penanggung biaya "Belum ditentukan" tidak ditagih.
        </p>
      ) : null}

      {view === "offering" && offerings.length > 0 ? (
        <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
          <ul className="space-y-2" aria-label="Course Offering berbayar">
            {offerings.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => setPicked(o.id)} data-offering={o.code}
                  className={`w-full rounded-xl border px-3 py-2 text-left text-sm transition ${o.id === selectedId ? "border-marine bg-marine/5" : "border-border bg-white hover:border-marine/40"}`}>
                  <span className="block font-semibold text-navy">{o.title}</span>
                  <span className="block text-xs text-muted-foreground">{o.courseTitle}</span>
                  <span className="mt-1 block text-xs">{paymentPublicSummary(o.profile).short} · {o.participants} peserta · {o.bills} tagihan</span>
                </button>
              </li>
            ))}
          </ul>

          <section className="min-w-0 space-y-4">
            {selected && ov ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border bg-white p-4">
                  <div className="text-sm">
                    <p className="font-semibold text-navy">{selected.title}</p>
                    <p className="text-xs text-muted-foreground">Kode {selected.code} · {selected.courseTitle}</p>
                    <p className="mt-1 text-xs">
                      <span className="font-semibold">Skema:</span> {paymentPublicSummary(ov.profile).label}. {paymentPublicSummary(ov.profile).detail}
                    </p>
                    <p className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                      {STATUSES.map((s) => (
                        <span key={s} className="rounded-md bg-muted px-2 py-0.5">{BILL_STATUS_LABEL[s]}: <b>{ov.counts[s] ?? 0}</b></span>
                      ))}
                    </p>
                  </div>
                  <div className="max-w-xs text-right">
                    <button type="button" onClick={issue} disabled={issueM.isPending || !issueState.enabled} data-action="issue-bills"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50">
                      {issueM.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FilePlus2 className="h-3.5 w-3.5" />}
                      {issueState.label}
                    </button>
                    {issueState.hint ? <p className="mt-1 text-[11px] text-muted-foreground">{issueState.hint}</p> : null}
                  </div>
                </div>
                <BillsTable items={ov.items} canDecide={Boolean(ov.canVerify ?? ov.canCancel)} onChanged={refresh} />
              </>
            ) : overviewQ.isError ? (
              <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{String((overviewQ.error as Error).message)}</p>
            ) : (
              <LoadingSkeleton />
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}

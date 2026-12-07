// Rekonsiliasi (kurikulum 3.3 hari 4, Slide 46 "Tindak Lanjut / Rekonsiliasi"): every bill
// across offerings, filtered by issue date (WIB), status and offering, with totals per status,
// payer and purpose, and a CSV export for the finance team.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Search } from "lucide-react";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { getPaymentReport } from "@/lib/academy/billing.functions";
import {
  BILL_PAYER_LABEL,
  BILL_PURPOSE_LABEL,
  BILL_STATUS_LABEL,
  billAmountText,
  filterReportRows,
  reportCsvLines,
  type BillableOffering,
  type BillPayerType,
  type BillStatus,
} from "@/lib/academy/billing";
import { csvTable, downloadCsv } from "@/lib/reports/management-report";

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(d)) : "");
const STATUSES: BillStatus[] = ["pending", "paid", "verified", "rejected", "cancelled"];
const input = "rounded-lg border border-border bg-white px-2 py-1.5 text-sm";
const label = "block text-xs font-semibold text-navy";

export function ReconciliationPanel({ offerings }: { offerings: BillableOffering[] }) {
  const reportFn = useServerFn(getPaymentReport);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<BillStatus | "">("");
  const [offeringId, setOfferingId] = useState("");
  const [query, setQuery] = useState("");
  const bad = from && to && to < from;
  const q = useQuery({
    queryKey: ["governance", "billing", "report", from, to, status, offeringId],
    queryFn: () => reportFn({ data: { from: from || null, to: to || null, status: status || null, offeringId: offeringId || null } }),
    enabled: !bad,
    staleTime: 15_000,
  });
  const rows = useMemo(() => filterReportRows(q.data?.rows ?? [], query), [q.data, query]);
  const exportCsv = () => {
    const name = `rekonsiliasi-tagihan-${from || "awal"}-sd-${to || "kini"}.csv`;
    downloadCsv(name, csvTable(reportCsvLines(rows, fmt)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-white p-4">
        <label className={label}>Diterbitkan dari
          <input type="date" className={`mt-1 ${input}`} value={from} onChange={(e) => setFrom(e.target.value)} data-field="from" />
        </label>
        <label className={label}>sampai
          <input type="date" className={`mt-1 ${input}`} value={to} onChange={(e) => setTo(e.target.value)} data-field="to" />
        </label>
        <label className={label}>Status
          <select className={`mt-1 ${input}`} value={status} onChange={(e) => setStatus(e.target.value as BillStatus | "")} data-field="status">
            <option value="">Semua</option>
            {STATUSES.map((s) => <option key={s} value={s}>{BILL_STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className={label}>Course Offering
          <select className={`mt-1 max-w-[16rem] ${input}`} value={offeringId} onChange={(e) => setOfferingId(e.target.value)} data-field="offering">
            <option value="">Semua</option>
            {offerings.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </select>
        </label>
        <label className={`${label} min-w-[14rem] flex-1`}>Cari
          <span className="mt-1 flex items-center gap-1.5 rounded-lg border border-border bg-white px-2">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input className="w-full py-1.5 text-sm outline-none" placeholder="Nomor, peserta, pembayar, no. transaksi" value={query}
              onChange={(e) => setQuery(e.target.value)} data-field="query" />
          </span>
        </label>
        <button type="button" onClick={exportCsv} disabled={!rows.length} data-action="export-csv"
          className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50">
          <Download className="h-3.5 w-3.5" /> Unduh CSV ({rows.length})
        </button>
      </div>
      {bad ? <p className="text-sm text-red-700">Tanggal akhir tidak boleh sebelum tanggal awal.</p> : null}
      {q.isError ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{(q.error as Error).message}</p> : null}
      {q.isLoading ? <LoadingSkeleton /> : null}

      {q.data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="report-summary">
            <div className="rounded-2xl border border-border bg-white p-4 text-sm">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Per status ({q.data.total} tagihan)</p>
              {STATUSES.map((s) => (
                <p key={s} className="mt-1 flex justify-between gap-2">
                  <span>{BILL_STATUS_LABEL[s]}</span>
                  <span className="font-semibold text-navy">
                    {q.data!.byStatus[s]?.count ?? 0}
                    {q.data!.byStatus[s]?.amount ? ` · ${billAmountText(q.data!.byStatus[s]!.amount, "IDR")}` : ""}
                  </span>
                </p>
              ))}
            </div>
            <div className="rounded-2xl border border-border bg-white p-4 text-sm">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Ditagihkan ke</p>
              {(Object.keys(BILL_PAYER_LABEL) as BillPayerType[]).map((k) => (
                <p key={k} className="mt-1 flex justify-between"><span>{BILL_PAYER_LABEL[k]}</span><span className="font-semibold text-navy">{q.data!.byPayer[k] ?? 0}</span></p>
              ))}
            </div>
            <div className="rounded-2xl border border-border bg-white p-4 text-sm">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Tujuan</p>
              {(["enrolment", "certificate"] as const).map((k) => (
                <p key={k} className="mt-1 flex justify-between"><span>{BILL_PURPOSE_LABEL[k]}</span><span className="font-semibold text-navy">{q.data!.byPurpose[k] ?? 0}</span></p>
              ))}
              <p className="mt-2 text-[11px] text-muted-foreground">Nominal kosong sampai tarif resmi (PNBP) ditetapkan.</p>
            </div>
          </div>
          {q.data.truncated ? <p className="text-xs text-amber-800">Menampilkan 5.000 tagihan terbaru dari {q.data.total}. Persempit periode untuk melihat sisanya.</p> : null}

          <div className="overflow-x-auto rounded-2xl border border-border bg-white">
            <table className="w-full min-w-[980px] text-left text-sm" data-testid="report-table">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Nomor</th><th className="px-3 py-2">Offering</th><th className="px-3 py-2">Peserta</th>
                  <th className="px-3 py-2">Ditagihkan ke</th><th className="px-3 py-2">Tujuan</th><th className="px-3 py-2">Porsi</th>
                  <th className="px-3 py-2">Status</th><th className="px-3 py-2">Diterbitkan</th><th className="px-3 py-2">Diputuskan</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Tidak ada tagihan untuk filter ini.</td></tr>
                ) : rows.map((r) => (
                  <tr key={r.id} className="border-t border-border align-top" data-report-row={r.reference}>
                    <td className="px-3 py-2 font-mono text-xs font-semibold text-navy">{r.reference}{r.payerReference ? <span className="block font-sans font-normal text-muted-foreground">TRX {r.payerReference}</span> : null}</td>
                    <td className="px-3 py-2 text-xs">{r.offeringTitle}<span className="block text-muted-foreground">{r.offeringCode}</span></td>
                    <td className="px-3 py-2 text-xs">{r.participant ?? "(akun dihapus)"}</td>
                    <td className="px-3 py-2 text-xs"><span className="block text-muted-foreground">{BILL_PAYER_LABEL[r.payerType]}</span>{r.payerName ?? "-"}</td>
                    <td className="px-3 py-2 text-xs">{BILL_PURPOSE_LABEL[r.paymentFor]}</td>
                    <td className="px-3 py-2 text-xs">{r.sharePercent}%</td>
                    <td className="px-3 py-2 text-xs font-semibold">{BILL_STATUS_LABEL[r.status]}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(r.issuedAt)}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{r.decidedAt ? `${fmt(r.decidedAt)}${r.decidedBy ? ` · ${r.decidedBy}` : ""}` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}

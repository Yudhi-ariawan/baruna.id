import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getReportPayments } from "@/lib/reports/report-sections.functions";
import { PAYER_LABEL, PURPOSE_LABEL, paymentCsvLines, rupiah } from "@/lib/reports/report-payments";
import { csvTable, downloadCsv } from "@/lib/reports/management-report";
import { formatDuration } from "@/lib/reports/report-sla";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { ErrorBox, SectionHead } from "./ServicePerformanceSection";

function Tile({ label, value, hint, tone = "navy" }: { label: string; value: string | number; hint?: string; tone?: "navy" | "amber" | "red" }) {
  const color = tone === "amber" ? "text-amber-700" : tone === "red" ? "text-red-700" : "text-navy";
  return (
    <div className="rounded-xl border border-border bg-white p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 font-display text-2xl font-bold tabular-nums ${color}`}>{typeof value === "number" ? value.toLocaleString("id-ID") : value}</div>
      {hint ? <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

/** Slide 46 (payment status, reconciliation): bills, proofs, verification, per payer and programme. */
export function PaymentsSection({ period }: { period: { from: string; to: string; program?: string } }) {
  const fn = useServerFn(getReportPayments);
  const q = useQuery({ queryKey: ["governance", "report-payments", period.from, period.to, period.program ?? ""], queryFn: () => fn({ data: period }), staleTime: 60_000, gcTime: 10 * 60_000, refetchInterval: false });
  const s = q.data;

  const exportCsv = () => {
    if (s) downloadCsv(`pembayaran_${period.from}_${period.to}${period.program ? `_${period.program}` : ""}.csv`, csvTable(paymentCsvLines(s, period)));
  };

  return (
    <section className="space-y-3">
      <SectionHead title="Pembayaran" subtitle="Tagihan Course Offering berbayar: terbit, bukti dikirim, diverifikasi, dan yang masih tertunda." onExport={exportCsv} disabled={!s} />
      {q.isLoading ? <LoadingSkeleton /> : q.isError ? <ErrorBox error={q.error} /> : s ? (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Dalam periode</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Tagihan terbit" value={s.period.issued} />
            <Tile label="Bukti bayar dikirim" value={s.period.proofsSent} />
            <Tile label="Diverifikasi lunas" value={s.period.verified}
              hint={s.period.medianVerifyHours === null ? undefined : `Median waktu verifikasi ${formatDuration(s.period.medianVerifyHours)}`} />
            <Tile label="Nominal diverifikasi" value={rupiah(s.period.verifiedAmount)}
              hint={s.period.verifiedWithoutAmount ? `${s.period.verifiedWithoutAmount} lunas tanpa nominal (tarif belum ditetapkan)` : undefined} />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Saat ini</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Belum dibayar" value={s.now.unpaid} hint="Termasuk yang buktinya ditolak" />
            <Tile label="Menunggu verifikasi" value={s.now.awaiting} tone={s.now.awaiting ? "amber" : "navy"} />
            <Tile label="Menunggu lebih dari 2 hari" value={s.now.awaitingOver2Days} tone={s.now.awaitingOver2Days ? "red" : "navy"} hint="Perlu segera diverifikasi operator" />
            <Tile label="Nominal belum lunas" value={rupiah(s.now.outstandingAmount)} />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {[
              { title: "Per pembayar (diverifikasi dalam periode)", rows: s.byPayer.map((p) => ({ k: PAYER_LABEL[p.payerType], n: p.verified, amt: p.verifiedAmount })) },
              { title: "Per tujuan (diverifikasi dalam periode)", rows: s.byPurpose.map((p) => ({ k: PURPOSE_LABEL[p.paymentFor], n: p.verified, amt: p.verifiedAmount })) },
            ].map((t) => (
              <div key={t.title} className="overflow-hidden rounded-xl border border-border bg-white">
                <p className="border-b border-border bg-muted/40 px-3 py-2 text-xs font-semibold text-muted-foreground">{t.title}</p>
                <table className="w-full text-sm">
                  <tbody>
                    {t.rows.map((r) => (
                      <tr key={r.k} className="border-t border-border/60 first:border-t-0">
                        <td className="px-3 py-2 text-navy">{r.k}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.n}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{rupiah(r.amt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {s.programs.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-white p-4 text-center text-xs text-muted-foreground">Belum ada Course Offering berbayar dengan tagihan.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-white">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">Program</th>
                    <th className="px-3 py-2 text-right">Terbit</th>
                    <th className="px-3 py-2 text-right">Diverifikasi</th>
                    <th className="px-3 py-2 text-right">Nominal</th>
                    <th className="border-l border-border px-3 py-2 text-right">Belum dibayar</th>
                    <th className="px-3 py-2 text-right">Menunggu verifikasi</th>
                  </tr>
                  <tr className="text-[10px] normal-case tracking-normal">
                    <th />
                    <th colSpan={3} className="px-3 pb-1 text-center font-medium">dalam periode</th>
                    <th colSpan={2} className="border-l border-border px-3 pb-1 text-center font-medium">saat ini</th>
                  </tr>
                </thead>
                <tbody>
                  {s.programs.map((p) => (
                    <tr key={p.code} className="border-t border-border/60">
                      <td className="px-3 py-2">
                        <div className="font-medium text-navy">{p.title}</div>
                        <div className="font-mono text-xs text-muted-foreground">{p.code}</div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.issued}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.verified}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{rupiah(p.verifiedAmount)}</td>
                      <td className="border-l border-border px-3 py-2 text-right tabular-nums">{p.unpaid}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${p.awaiting ? "font-semibold text-amber-700" : ""}`}>{p.awaiting}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Nominal dijumlah dari tagihan yang sudah berisi nominal; selama tarif PNBP belum ditetapkan banyak tagihan masih tanpa nominal,
        jadi gunakan jumlah tagihan sebagai patokan utama. Penolakan dihitung selama tagihan masih berstatus ditolak (bila bukti dikirim
        ulang, penolakan sebelumnya tidak lagi terhitung). Rincian per transaksi ada di Konsol → Tagihan → Rekonsiliasi.
      </p>
    </section>
  );
}

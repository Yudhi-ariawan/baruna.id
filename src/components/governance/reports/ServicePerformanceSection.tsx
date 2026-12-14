import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { getReportServicePerformance } from "@/lib/reports/report-sections.functions";
import { SLA_KIND_LABEL, SLA_STEP_LABEL, formatDuration } from "@/lib/reports/report-sla";
import { csvTable, downloadCsv } from "@/lib/reports/management-report";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";

/** Slide 13: how long each team step takes, against its SLA target where one is set. */
export function ServicePerformanceSection({ period }: { period: { from: string; to: string } }) {
  const fn = useServerFn(getReportServicePerformance);
  const q = useQuery({ queryKey: ["governance", "report-sla", period.from, period.to], queryFn: () => fn({ data: period }), staleTime: 60_000, gcTime: 10 * 60_000, refetchInterval: false });

  const exportCsv = () => {
    if (!q.data) return;
    downloadCsv(`kinerja-layanan_${period.from}_${period.to}.csv`, csvTable([
      ["Kinerja Layanan BARUNA"], ["Periode", `${period.from} s.d. ${period.to} (WIB)`], [],
      ["Alur", "Tahap", "Target SLA (jam)", "Selesai dalam periode", "Rata-rata (jam)", "Median (jam)", "Tepat waktu", "Tepat waktu (%)", "Berjalan sekarang", "Terlambat sekarang"],
      ...q.data.map((r) => [SLA_KIND_LABEL[r.kind] ?? r.kind, SLA_STEP_LABEL[r.step], r.targetHours ?? "", r.finished,
        r.avgHours === null ? "" : r.avgHours.toFixed(1), r.medianHours === null ? "" : r.medianHours.toFixed(1),
        r.onTime ?? "", r.onTimePct ?? "", r.openNow, r.overdueNow]),
    ]));
  };

  return (
    <section className="space-y-3">
      <SectionHead title="Kinerja layanan (SLA)" subtitle="Lama setiap tahap yang menjadi tanggung jawab tim, dibandingkan target SLA." onExport={exportCsv} disabled={!q.data} />
      {q.isLoading ? <LoadingSkeleton /> : q.isError ? <ErrorBox error={q.error} /> : (
        <div className="overflow-x-auto rounded-xl border border-border bg-white">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Alur dan tahap</th>
                <th className="px-3 py-2 text-right">Target</th>
                <th className="px-3 py-2 text-right">Selesai</th>
                <th className="px-3 py-2 text-right">Rata-rata</th>
                <th className="px-3 py-2 text-right">Median</th>
                <th className="px-3 py-2 text-right">Tepat waktu</th>
                <th className="px-3 py-2 text-right">Berjalan</th>
                <th className="px-3 py-2 text-left">Terlambat sekarang</th>
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((r) => (
                <tr key={`${r.kind}:${r.step}`} className="border-t border-border/60">
                  <td className="px-3 py-2">
                    <div className="font-medium text-navy">{SLA_KIND_LABEL[r.kind] ?? r.kind}: {SLA_STEP_LABEL[r.step]}</div>
                    {r.responsible ? <div className="text-xs text-muted-foreground">{r.responsible}</div> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.targetHours === null ? <span className="text-muted-foreground">belum ada</span> : formatDuration(r.targetHours)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.finished}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatDuration(r.avgHours)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatDuration(r.medianHours)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.onTimePct === null ? "–" : `${r.onTimePct}% (${r.onTime}/${r.finished})`}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.openNow}</td>
                  <td className="px-3 py-2">
                    {r.targetHours === null ? <span className="text-xs text-muted-foreground">tanpa target</span>
                      : r.overdueNow ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive"><AlertTriangle className="h-3.5 w-3.5" /> {r.overdueNow} terlambat</span>
                        : <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> tidak ada</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Tahap dihitung pada periode saat tahap itu selesai. Waktu pemohon merevisi tidak dihitung. Pengajuan lama yang
        riwayatnya direkonstruksi (sebelum 21 Okt 2026) tidak diukur. Target SLA saat ini baru ada untuk Permintaan
        Pelatihan dan masih bersifat sementara.
      </p>
    </section>
  );
}

export function SectionHead({ title, subtitle, onExport, disabled }: { title: string; subtitle: string; onExport: () => void; disabled: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="font-display text-lg font-bold text-navy">{title}</h2>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <button type="button" onClick={onExport} disabled={disabled}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-muted disabled:opacity-50">
        <Download className="h-4 w-4" /> CSV
      </button>
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  return <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{(error as Error).message}</p>;
}

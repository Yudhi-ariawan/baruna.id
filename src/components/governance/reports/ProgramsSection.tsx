import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getReportPrograms } from "@/lib/reports/report-sections.functions";
import { csvTable, downloadCsv } from "@/lib/reports/management-report";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { ErrorBox, SectionHead } from "./ServicePerformanceSection";

/** Figures per Course Offering: in the period, and now / all time. */
export function ProgramsSection({ period }: { period: { from: string; to: string; program?: string } }) {
  const fn = useServerFn(getReportPrograms);
  const q = useQuery({ queryKey: ["governance", "report-programs", period.from, period.to, period.program ?? ""], queryFn: () => fn({ data: period }), staleTime: 60_000, gcTime: 10 * 60_000, refetchInterval: false });

  const exportCsv = () => {
    if (!q.data) return;
    downloadCsv(`program_${period.from}_${period.to}${period.program ? `_${period.program}` : ""}.csv`, csvTable([
      ["Rincian per Program (Course Offering)"], ["Periode", `${period.from} s.d. ${period.to} (WIB)`], [],
      ["Kode", "Program", "Status", "Pendaftar (periode)", "Disetujui (periode)", "Lulus (periode)", "Sedang belajar (sekarang)", "Total peserta", "Total lulus", "Tingkat kelulusan (%)"],
      ...q.data.map((r) => [r.code, r.title, r.status ?? "", r.applied, r.approved, r.passed, r.learningNow, r.enrolledTotal, r.passedTotal, r.passRatePct ?? ""]),
    ]));
  };

  return (
    <section className="space-y-3">
      <SectionHead title="Rincian per program" subtitle="Setiap Course Offering yang punya pendaftar atau peserta." onExport={exportCsv} disabled={!q.data} />
      {q.isLoading ? <LoadingSkeleton /> : q.isError ? <ErrorBox error={q.error} /> : (q.data ?? []).length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-white p-4 text-center text-xs text-muted-foreground">Belum ada program dengan pendaftar atau peserta.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Program</th>
                <th className="px-3 py-2 text-right" title="Dalam periode">Pendaftar</th>
                <th className="px-3 py-2 text-right" title="Dalam periode">Disetujui</th>
                <th className="px-3 py-2 text-right" title="Dalam periode">Lulus</th>
                <th className="border-l border-border px-3 py-2 text-right">Sedang belajar</th>
                <th className="px-3 py-2 text-right">Total peserta</th>
                <th className="px-3 py-2 text-right">Total lulus</th>
                <th className="px-3 py-2 text-right">Tingkat kelulusan</th>
              </tr>
              <tr className="text-[10px] normal-case tracking-normal">
                <th />
                <th colSpan={3} className="px-3 pb-1 text-center font-medium">dalam periode</th>
                <th colSpan={4} className="border-l border-border px-3 pb-1 text-center font-medium">saat ini / sepanjang waktu</th>
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((r) => (
                <tr key={r.code} className="border-t border-border/60">
                  <td className="px-3 py-2">
                    <div className="font-medium text-navy">{r.title}</div>
                    <div className="font-mono text-xs text-muted-foreground">{r.code}{r.status && r.status !== "published" ? ` · ${r.status}` : ""}</div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.applied}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.approved}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.passed}</td>
                  <td className="border-l border-border px-3 py-2 text-right tabular-nums">{r.learningNow}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.enrolledTotal}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.passedTotal}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.passRatePct === null ? "–" : `${r.passRatePct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Tingkat kelulusan = total lulus dibagi total peserta yang terdaftar (tidak termasuk yang mengundurkan diri),
        sepanjang waktu. Modul mandiri dan Full Training belum termasuk di rincian ini.
      </p>
    </section>
  );
}

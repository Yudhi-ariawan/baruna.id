import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getReportKnowledgeUsage } from "@/lib/reports/report-sections.functions";
import { csvTable, downloadCsv } from "@/lib/reports/management-report";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { ErrorBox, SectionHead } from "./ServicePerformanceSection";

/** Slide 29/34 usage & analytics (Feature Gap Matrix C12): cumulative views and downloads. */
export function KnowledgeUsageSection() {
  const fn = useServerFn(getReportKnowledgeUsage);
  const q = useQuery({ queryKey: ["governance", "report-knowledge-usage"], queryFn: () => fn(), staleTime: 60_000, gcTime: 10 * 60_000, refetchInterval: false });

  const exportCsv = () => {
    if (!q.data) return;
    downloadCsv("pemakaian-knowledge-hub.csv", csvTable([
      ["Pemakaian Knowledge Hub (kumulatif)"], [],
      ["Jumlah resource tercatat", q.data.totals.resources], ["Total dilihat", q.data.totals.views], ["Total diunduh", q.data.totals.downloads], [],
      ["Peringkat", "Judul", "Jenis", "Status", "Dilihat", "Diunduh"],
      ...q.data.top.map((r, i) => [i + 1, r.title, r.type ?? "", r.status, r.views, r.downloads]),
    ]));
  };

  return (
    <section className="space-y-3">
      <SectionHead title="Pemakaian Knowledge Hub" subtitle="Berapa kali publikasi dilihat dan diunduh, sejak penghitung dipasang." onExport={exportCsv} disabled={!q.data} />
      {q.isLoading ? <LoadingSkeleton /> : q.isError ? <ErrorBox error={q.error} /> : q.data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[["Resource tercatat", q.data.totals.resources], ["Total dilihat", q.data.totals.views], ["Total diunduh", q.data.totals.downloads]].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-border bg-white p-4">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="mt-1 font-display text-2xl font-bold text-navy">{Number(value).toLocaleString("id-ID")}</div>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-white">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">#</th>
                  <th className="px-3 py-2 text-left">Publikasi (10 teratas)</th>
                  <th className="px-3 py-2 text-right">Dilihat</th>
                  <th className="px-3 py-2 text-right">Diunduh</th>
                </tr>
              </thead>
              <tbody>
                {q.data.top.map((r, i) => (
                  <tr key={r.id} className="border-t border-border/60">
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">{i + 1}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-navy">{r.title}</div>
                      <div className="text-xs text-muted-foreground">{[r.type, r.status !== "published" ? r.status : null].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.views.toLocaleString("id-ID")}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.downloads.toLocaleString("id-ID")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Angka ini kumulatif dan tidak mengikuti filter periode, karena penghitung Knowledge Hub hanya menyimpan
        jumlah total, bukan tanggal tiap kunjungan.
      </p>
    </section>
  );
}

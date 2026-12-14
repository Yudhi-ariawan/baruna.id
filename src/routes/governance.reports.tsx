import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, Download, Filter, Info } from "lucide-react";
import { getManagementReport } from "@/lib/reports/management-report.functions";
import { getReportProgramOptions } from "@/lib/reports/report-sections.functions";
import { downloadCsv, reportCsv, reportPeriod } from "@/lib/reports/management-report";
import { ReportTable } from "@/components/governance/reports/ReportTable";
import { ReportTrendChart } from "@/components/governance/reports/ReportTrendChart";
import { ServicePerformanceSection } from "@/components/governance/reports/ServicePerformanceSection";
import { ProgramsSection } from "@/components/governance/reports/ProgramsSection";
import { KnowledgeUsageSection } from "@/components/governance/reports/KnowledgeUsageSection";
import { PaymentsSection } from "@/components/governance/reports/PaymentsSection";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";

// Slide 8 and 14 (pelaporan dan analytics), kurikulum 3.4, Feature Gap Matrix A11:
// counts per period and per month from the database, exported as CSV. Read only.
export const Route = createFileRoute("/governance/reports")({
  head: () => ({ meta: [{ title: "Laporan Manajemen — Konsol Kurasi BARUNA" }] }),
  component: ReportsPage,
});

/** Today in Asia/Jakarta as YYYY-MM-DD. */
const jakartaToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

function presets(today: string): Array<{ key: string; label: string; from: string; to: string }> {
  const [y, m] = today.split("-").map(Number);
  const back = (months: number) => {
    const d = new Date(Date.UTC(y, m - 1 - months, 1));
    return d.toISOString().slice(0, 10);
  };
  return [
    { key: "month", label: "Bulan ini", from: back(0), to: today },
    { key: "3m", label: "3 bulan terakhir", from: back(2), to: today },
    { key: "year", label: "Tahun ini", from: `${y}-01-01`, to: today },
    { key: "12m", label: "12 bulan terakhir", from: back(11), to: today },
  ];
}

function ReportsPage() {
  const today = jakartaToday();
  const options = useMemo(() => presets(today), [today]);
  // program: Course Offering code, "" = semua program (CATATAN 2dz).
  const [draft, setDraft] = useState({ from: options[1].from, to: today, program: "" });
  const [period, setPeriod] = useState(draft);
  const check = reportPeriod(draft.from, draft.to);
  const draftError = "error" in check
    ? check.error === "period_reversed" ? "Tanggal akhir harus sesudah tanggal awal." : check.error === "period_too_long" ? "Periode paling panjang 3 tahun." : "Tanggal tidak valid."
    : null;

  const reportFn = useServerFn(getManagementReport);
  const optionsFn = useServerFn(getReportProgramOptions);
  const programs = useQuery({ queryKey: ["governance", "report-program-options"], queryFn: () => optionsFn(), staleTime: 5 * 60_000, gcTime: 30 * 60_000, refetchInterval: false });
  const query = { from: period.from, to: period.to, program: period.program || undefined };
  const q = useQuery({
    queryKey: ["governance", "management-report", period.from, period.to, period.program],
    queryFn: () => reportFn({ data: query }),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    // A report is read, not worked from: no 30-second Konsol refresh, which would re-read
    // whole tables all day while the tab is open (CATATAN 2eb). Reopening the tab after a
    // minute or changing the filter still loads fresh figures.
    refetchInterval: false,
  });

  const download = () => {
    if (q.data) downloadCsv(`laporan-baruna_${q.data.from}_${q.data.to}${q.data.program ? `_${q.data.program.code}` : ""}.csv`, reportCsv(q.data));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-navy">
          <BarChart3 className="h-6 w-6 text-marine" /> Laporan Manajemen
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Jumlah kegiatan Academy, Permintaan Pelatihan, Pembayaran, Knowledge Hub, dan Experts dalam periode yang dipilih,
          dihitung langsung dari database. Bisa diunduh sebagai CSV untuk Excel.
        </p>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-white p-4">
        <div className="flex flex-wrap gap-2">
          {options.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => { const next = { ...draft, from: p.from, to: p.to }; setDraft(next); setPeriod(next); }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${period.from === p.from && period.to === p.to ? "border-marine bg-marine text-white" : "border-border hover:bg-muted"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => { e.preventDefault(); if (!draftError) setPeriod(draft); }}
        >
          <label className="text-xs font-medium text-muted-foreground">
            Dari
            <input type="date" value={draft.from} max={today} onChange={(e) => setDraft({ ...draft, from: e.target.value })}
              className="mt-1 block rounded-lg border border-border px-2 py-1.5 text-sm text-navy" />
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            Sampai
            <input type="date" value={draft.to} max={today} onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              className="mt-1 block rounded-lg border border-border px-2 py-1.5 text-sm text-navy" />
          </label>
          <label className="min-w-[220px] flex-1 text-xs font-medium text-muted-foreground sm:max-w-sm">
            Program
            <select value={draft.program} onChange={(e) => setDraft({ ...draft, program: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm text-navy">
              <option value="">Semua program</option>
              {(programs.data ?? []).map((o) => (
                <option key={o.code} value={o.code}>{o.title}{o.status && o.status !== "published" ? ` (${o.status})` : ""}</option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={Boolean(draftError)} className="rounded-lg bg-marine px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            Tampilkan
          </button>
          <button type="button" onClick={download} disabled={!q.data || q.isFetching}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-xs font-semibold text-navy hover:bg-muted disabled:opacity-50">
            <Download className="h-4 w-4" /> Unduh CSV ringkasan
          </button>
        </form>
        {draftError ? <p className="text-xs text-destructive">{draftError}</p> : null}
      </div>

      {q.isLoading ? (
        <LoadingSkeleton />
      ) : q.isError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{(q.error as Error).message}</p>
      ) : q.data ? (
        <>
          {q.data.program ? (
            <div className="flex flex-wrap items-start gap-2 rounded-xl border border-marine/30 bg-marine/5 p-3 text-xs text-navy">
              <Filter className="mt-0.5 h-4 w-4 shrink-0 text-marine" />
              <p className="min-w-0 flex-1">
                Menampilkan program <b>{q.data.program.title}</b> <span className="font-mono">({q.data.program.code})</span>. Indikator Academy,
                rincian program, dan pembayaran disaring ke program ini. Permintaan Pelatihan, Knowledge Hub, Experts, kinerja layanan (SLA),
                dan pemakaian Knowledge Hub tidak terkait satu program, jadi disembunyikan.
              </p>
              <button type="button" onClick={() => { const next = { ...draft, program: "" }; setDraft(next); setPeriod(next); }}
                className="rounded-lg border border-marine/40 bg-white px-2.5 py-1 font-semibold text-marine hover:bg-marine/10">
                Tampilkan semua program
              </button>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Periode {q.data.from} s.d. {q.data.to} (WIB). Diperbarui {new Date(q.data.generatedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}.
          </p>
          <div className={q.isFetching ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <ReportTrendChart report={q.data} />
          </div>
          <h2 className="font-display text-lg font-bold text-navy">Ringkasan indikator</h2>
          <ReportTable report={q.data} />
          <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Setiap angka adalah jumlah kejadian dalam periode, menurut tanggal kejadiannya (dikirim, diputuskan, atau
              terbit). Satu pengajuan yang diminta perbaikan lalu disetujui terhitung di kedua baris, tetapi pengajuan
              yang disetujui berkali-kali (siklus revisi) dihitung satu. Kelulusan "remedial" yang kemudian disetujui
              hanya terhitung sebagai disetujui. Publikasi dan modul yang dimasukkan tanpa alur pengajuan (data awal)
              tidak terhitung sebagai diajukan.
            </p>
          </div>
        </>
      ) : null}

      {/* Not tied to one programme: hidden while a programme is chosen. */}
      {period.program ? null : <ServicePerformanceSection period={period} />}
      <ProgramsSection period={query} />
      <PaymentsSection period={query} />
      {period.program ? null : <KnowledgeUsageSection />}
    </div>
  );
}

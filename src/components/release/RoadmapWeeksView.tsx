// "Laporan per Minggu" tab on the temporary /kesiapanrilis page. Each week is shown like a
// row of the curriculum's "Materi Pembelajaran" table (Topik Materi, Deskripsi, Output)
// with its evidence: the roadmap status, the output documents, and every dated item of
// KESIAPAN_RILIS.md in the week of its date. The sidebar and dates follow
// dokumen/roadmap/RENCANA_HARIAN_KURIKULUM.md; the curriculum text comes from
// dokumen/roadmap/KURIKULUM_MATERI.md (copied from the signed curriculum PDF).
import { copyText } from "@/lib/browser-safe";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardCopy, Check, Table2 } from "lucide-react";
import type { BoardColumnKey } from "@/lib/release/readiness-board";
import type { CurriculumDoc } from "@/lib/release/curriculum-outputs";
import { weekOfDate, weekReportText, type ReportItem, type RoadmapReport, type RoadmapWeek } from "@/lib/release/roadmap-weeks";
import { ReleaseMarkdown } from "./ReleaseMarkdown";
import { CodeText } from "./CatatanNotes";
import { CurriculumOverviewTable, RoadmapStatusBadge, WeekTopicTable } from "./CurriculumWeekTable";

const STATUS: Record<BoardColumnKey, { label: string; cls: string }> = {
  manual: { label: "Sudah diuji manual", cls: "bg-emerald-100 text-emerald-900" },
  done: { label: "Selesai, uji otomatis", cls: "bg-sky-100 text-sky-900" },
  todo: { label: "Belum dikerjakan", cls: "bg-amber-100 text-amber-900" },
  bug: { label: "Bug", cls: "bg-rose-100 text-rose-900" },
};
const OVERVIEW = "ringkasan", UNDATED = "tanpa-tanggal";
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const today = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
};

function ItemsTable({ items, showDate = true }: { items: ReportItem[]; showDate?: boolean }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">Belum ada pekerjaan kesiapan rilis bertanggal di minggu ini.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead className="bg-muted/60 text-[11px] uppercase text-muted-foreground">
          <tr>
            {showDate ? <th className="px-3 py-2">Tanggal</th> : null}
            <th className="px-3 py-2">Pekerjaan</th>
            <th className="px-3 py-2">Bukti</th>
            <th className="px-3 py-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map(({ card, status }) => (
            <tr key={card.id} className="align-top">
              {showDate ? <td className="whitespace-nowrap px-3 py-2 font-semibold text-navy">{card.date ? fmtDay(card.date) : "–"}</td> : null}
              <td className="px-3 py-2">
                {card.body ? (
                  <details>
                    <summary className="cursor-pointer font-semibold text-navy">{card.title}</summary>
                    <div className="mt-2 text-xs"><ReleaseMarkdown>{card.body}</ReleaseMarkdown></div>
                  </details>
                ) : <span className="font-semibold text-navy">{card.title}</span>}
              </td>
              <td className="px-3 py-2 text-[11px] text-muted-foreground">{card.meta ? <CodeText text={card.meta} /> : "–"}</td>
              <td className="px-3 py-2"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS[status].cls}`}>{STATUS[status].label}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Props = { report: RoadmapReport | null; docs: CurriculumDoc[]; onOpenDoc: (key: string) => void };

export function RoadmapWeeksView({ report, docs, onOpenDoc }: Props) {
  const weeks = useMemo(() => report?.months.flatMap((m) => m.weeks) ?? [], [report]);
  const nowWeek = useMemo(() => (report ? weekOfDate(report.months, today()) : null), [report]);
  const [current, setCurrent] = useState<string>(nowWeek?.id ?? OVERVIEW);
  const [copied, setCopied] = useState(false);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { activeRef.current?.scrollIntoView({ block: "nearest" }); }, [current]);

  if (!report || !weeks.length) {
    return (
      <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Rencana roadmap (dokumen/roadmap/RENCANA_HARIAN_KURIKULUM.md) tidak ada di server ini.
      </p>
    );
  }
  const now = today();
  const order = [OVERVIEW, ...weeks.map((w) => w.id), UNDATED];
  const idx = order.indexOf(current);
  const go = (id: string) => { setCurrent(id); setCopied(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const week: RoadmapWeek | undefined = weeks.find((w) => w.id === current);
  const month = week ? report.months.find((m) => m.month === week.month) : undefined;
  const items = week ? report.items[week.id] ?? [] : [];
  const topic = week ? report.topics[week.code] : undefined;
  const copy = async () => {
    if (!week) return;
    try {
      await copyText(weekReportText(week, items, (s) => STATUS[s].label, topic));
      setCopied(true);
    } catch { setCopied(false); }
  };
  const label = (w: RoadmapWeek) => (w.kind === "cadangan" ? `Hari cadangan · ${w.rangeText}` : `${w.code} ${w.title}`);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
      {/* Phone/tablet: dropdown */}
      <label className="block lg:hidden">
        <span className="mb-1 block text-xs font-semibold text-navy">Pilih minggu</span>
        <select value={current} onChange={(e) => go(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option value={OVERVIEW}>Tabel kurikulum (semua minggu)</option>
          {report.months.map((m) => (
            <optgroup key={m.month} label={`${m.title} (${m.rangeText})`}>
              {m.weeks.map((w) => <option key={w.id} value={w.id}>{w.kind === "topic" ? `Minggu ke-${w.weekNo} · ` : ""}{label(w)}{w.id === nowWeek?.id ? " · minggu ini" : ""}</option>)}
            </optgroup>
          ))}
          <option value={UNDATED}>Tanpa tanggal ({report.undated.length})</option>
        </select>
      </label>

      {/* Desktop: the roadmap as a side list */}
      <nav aria-label="Minggu roadmap" className="hidden self-start overscroll-contain rounded-2xl border border-border bg-card px-3 pb-3 lg:sticky lg:top-4 lg:block lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <button type="button" onClick={() => go(OVERVIEW)} ref={current === OVERVIEW ? activeRef : undefined}
          className={`mt-3 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold ${current === OVERVIEW ? "bg-marine text-white" : "text-navy hover:bg-muted"}`}>
          <Table2 className="h-3.5 w-3.5" /> Tabel kurikulum (semua minggu)
        </button>
        {report.months.map((m) => (
          <div key={m.month} className="mt-3">
            <p className="sticky top-0 z-10 -mx-1 bg-card px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              {m.title}<span className="block font-normal normal-case tracking-normal">{m.rangeText}</span>
            </p>
            <ul className="space-y-0.5">
              {m.weeks.map((w) => {
                const n = report.items[w.id]?.length ?? 0;
                const on = w.id === current;
                return (
                  <li key={w.id}>
                    <button type="button" onClick={() => go(w.id)} ref={on ? activeRef : undefined} aria-current={on ? "page" : undefined}
                      className={`w-full rounded-lg px-2 py-1.5 text-left text-xs ${on ? "bg-marine text-white" : "text-navy hover:bg-muted"}`}>
                      <span className="flex items-start justify-between gap-2">
                        <span className={w.kind === "cadangan" ? "italic" : "font-semibold"}>
                          {w.kind === "topic" ? `Minggu ke-${w.weekNo}` : "Hari cadangan"}
                        </span>
                        {n ? <span className={`shrink-0 rounded-full px-1.5 text-[10px] font-bold ${on ? "bg-white/25" : "bg-marine/10 text-marine"}`} title="Jumlah bukti pekerjaan">{n}</span> : null}
                      </span>
                      <span className={`block text-[11px] ${on ? "text-white/90" : "text-navy/80"}`}>
                        {w.kind === "topic" ? `${w.status ? `${w.status} ` : ""}${w.code} ${w.title}` : "Mengejar yang tertinggal dan rekap bulan"}
                      </span>
                      <span className={`block text-[11px] ${on ? "text-white/75" : "text-muted-foreground"}`}>
                        {w.rangeText}{w.id === nowWeek?.id ? " · minggu ini" : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <button type="button" onClick={() => go(UNDATED)} ref={current === UNDATED ? activeRef : undefined}
          className={`mt-3 w-full rounded-lg px-2 py-1.5 text-left text-xs ${current === UNDATED ? "bg-marine text-white" : "text-navy hover:bg-muted"}`}>
          Tanpa tanggal ({report.undated.length})
        </button>
      </nav>

      <div className="min-w-0 space-y-4">
        {current === OVERVIEW ? (
          <article className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-6">
            <div>
              <h2 className="font-display text-xl font-bold text-navy">Materi Pembelajaran per Minggu</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Topik Materi, Deskripsi, dan Output mengikuti tabel kurikulum magang. Kolom Bukti berisi status di roadmap, dokumen output,
                dan jumlah pekerjaan yang tercatat pada minggu itu. Klik baris untuk melihat buktinya.
              </p>
            </div>
            {Object.keys(report.topics).length ? (
              <CurriculumOverviewTable report={report} docs={docs} today={now} nowWeekId={nowWeek?.id ?? null} onSelect={go} />
            ) : (
              <p className="text-sm text-muted-foreground">Tabel kurikulum (dokumen/roadmap/KURIKULUM_MATERI.md) tidak ada di server ini.</p>
            )}
            <details className="rounded-xl bg-muted/40 p-3 text-xs">
              <summary className="cursor-pointer font-semibold text-navy">Kalender ringkas di roadmap</summary>
              <div className="mt-2"><ReleaseMarkdown>{report.calendar}</ReleaseMarkdown></div>
            </details>
          </article>
        ) : current === UNDATED ? (
          <article className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-8">
            <h2 className="font-display text-xl font-bold text-navy">Pekerjaan tanpa tanggal</h2>
            <p className="text-xs text-muted-foreground">Butir KESIAPAN_RILIS yang tandanya belum memuat tanggal, jadi belum bisa ditempatkan di minggu mana pun.</p>
            <ItemsTable items={report.undated} showDate={false} />
          </article>
        ) : week ? (
          <>
            <article className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {month?.title} · {week.kind === "topic" ? `Minggu ke-${week.weekNo} dari 24` : "Hari cadangan"}{week.id === nowWeek?.id ? " · minggu ini" : ""}
                </p>
                <h2 className="mt-1 flex flex-wrap items-center gap-2 font-display text-xl font-bold text-navy">
                  {week.kind === "topic" ? `${week.code} ${topic?.title ?? week.title}` : `Hari cadangan Bulan ${week.month}`}
                  {week.kind === "topic" ? <RoadmapStatusBadge week={week} today={now} /> : null}
                </h2>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-navy"><CalendarDays className="h-4 w-4 text-marine" /> {fmtDay(week.start)}{week.end !== week.start ? ` – ${fmtDay(week.end)}` : ""}</p>
              </div>
              {week.kind === "topic" ? (
                <WeekTopicTable week={week} topic={topic} items={items} docs={docs} today={now} onOpenDoc={onOpenDoc} />
              ) : week.markdown ? (
                <ReleaseMarkdown key={week.id}>{week.markdown}</ReleaseMarkdown>
              ) : null}
              {week.kind === "topic" && week.markdown ? (
                <details className="rounded-xl bg-muted/40 p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-navy">Rencana harian di roadmap</summary>
                  <div className="mt-2"><ReleaseMarkdown key={week.id}>{week.markdown}</ReleaseMarkdown></div>
                </details>
              ) : null}
              {month?.intro ? (
                <details className="rounded-xl bg-muted/40 p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-navy">Catatan {month.title.split(":")[0]} di roadmap</summary>
                  <div className="mt-2"><ReleaseMarkdown>{month.intro}</ReleaseMarkdown></div>
                </details>
              ) : null}
            </article>
            <section id="bukti-pekerjaan" className="scroll-mt-4 space-y-3 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-navy">Bukti pekerjaan minggu ini ({items.length})</h3>
                <button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-navy hover:bg-muted">
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <ClipboardCopy className="h-3.5 w-3.5" />} {copied ? "Tersalin" : "Salin untuk laporan"}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Dari KESIAPAN_RILIS.md menurut tanggal tiap butir (tanggal di akhir pekan ikut minggu sebelumnya). Kolom Bukti berisi kode Catatan Perbaikan
                dan hasil uji; klik kode untuk membaca isinya. Klik judul pekerjaan untuk rinciannya.
              </p>
              <ItemsTable items={items} />
            </section>
          </>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <button type="button" disabled={idx <= 0} onClick={() => go(order[idx - 1])}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-navy disabled:opacity-40">
            <ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya
          </button>
          <button type="button" disabled={idx >= order.length - 1} onClick={() => go(order[idx + 1])}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-navy disabled:opacity-40">
            Berikutnya <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

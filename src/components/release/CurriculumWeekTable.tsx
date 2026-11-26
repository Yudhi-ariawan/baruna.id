// Curriculum tables for the "Laporan per Minggu" tab on /kesiapanrilis, laid out like the
// "Materi Pembelajaran" table of the signed curriculum PDF (Topik Materi, Deskripsi,
// Output) with one more column, Bukti: the roadmap status, the output documents, and the
// release-readiness work recorded in that week.
import { FileText } from "lucide-react";
import type { CurriculumDoc } from "@/lib/release/curriculum-outputs";
import { docKey, type CurriculumTopic } from "@/lib/release/curriculum-topics";
import type { ReportItem, RoadmapReport, RoadmapWeek } from "@/lib/release/roadmap-weeks";

const ROADMAP_STATUS: Record<string, { label: string; cls: string }> = {
  "✅": { label: "Selesai", cls: "bg-emerald-100 text-emerald-900" },
  "🟡": { label: "Sebagian", cls: "bg-amber-100 text-amber-900" },
  "⬜": { label: "Belum", cls: "bg-slate-100 text-slate-700" },
  "⏳": { label: "Menunggu keputusan", cls: "bg-violet-100 text-violet-900" },
};
const th = "px-3 py-2 align-bottom font-semibold";
const td = "px-3 py-2 align-top";

export function RoadmapStatusBadge({ week, today }: { week: RoadmapWeek; today: string }) {
  const s = week.status ? ROADMAP_STATUS[week.status] : null;
  const label = s?.label ?? (week.start > today ? "Belum dimulai" : "Belum dinilai");
  return <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${s?.cls ?? "bg-slate-100 text-slate-700"}`}>{week.status ? `${week.status} ` : ""}{label}</span>;
}

/** "3 uji manual · 5 uji otomatis · 1 belum" for the work recorded in a week. */
function workSummary(items: ReportItem[]): string {
  if (!items.length) return "Belum ada pekerjaan tercatat";
  const n = (k: ReportItem["status"]) => items.filter((i) => i.status === k).length;
  const parts = [[n("manual"), "uji manual"], [n("done"), "uji otomatis"], [n("todo"), "belum selesai"], [n("bug"), "bug"]]
    .filter(([c]) => Number(c) > 0).map(([c, l]) => `${c} ${l}`);
  return `${items.length} pekerjaan: ${parts.join(" · ")}`;
}

function docList(topic: CurriculumTopic | undefined, docs: CurriculumDoc[]) {
  const byKey = new Map(docs.map((d) => [docKey(d.month, d.slug), d]));
  return (topic?.docs ?? []).map((k) => ({ key: k, doc: byKey.get(k) })).filter((x): x is { key: string; doc: CurriculumDoc } => Boolean(x.doc));
}

type WeekProps = {
  week: RoadmapWeek;
  topic: CurriculumTopic | undefined;
  items: ReportItem[];
  docs: CurriculumDoc[];
  today: string;
  onOpenDoc: (key: string) => void;
};

/** One week as one row of the curriculum table, plus its evidence. */
export function WeekTopicTable({ week, topic, items, docs, today, onOpenDoc }: WeekProps) {
  const proofDocs = docList(topic, docs);
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[880px] text-left text-xs">
        <thead className="bg-navy text-white">
          <tr>
            <th className={`${th} w-[110px]`}>Minggu</th>
            <th className={`${th} w-[170px]`}>Topik Materi</th>
            <th className={th}>Deskripsi</th>
            <th className={`${th} w-[190px]`}>Output</th>
            <th className={`${th} w-[230px]`}>Bukti</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={td}>
              <p className="font-bold text-navy">Minggu ke-{week.weekNo}</p>
              <p className="text-muted-foreground">{week.rangeText}</p>
              <p className="mt-1 text-muted-foreground">Bulan {week.month} · No {week.code.split(".")[1]}</p>
            </td>
            <td className={td}>
              <p className="font-semibold text-navy">{topic?.title ?? week.title}</p>
              {topic ? <p className="mt-1 text-muted-foreground">{topic.kind} · {topic.duration}</p> : null}
            </td>
            <td className={`${td} leading-relaxed`}>{topic?.description ?? <span className="text-muted-foreground">Deskripsi kurikulum belum tersedia (dokumen/roadmap/KURIKULUM_MATERI.md).</span>}</td>
            <td className={`${td} font-medium text-navy`}>{topic?.output ?? "–"}</td>
            <td className={`${td} space-y-2`}>
              <div>
                <RoadmapStatusBadge week={week} today={today} />
                {week.statusNote ? <p className="mt-1">{week.statusNote}</p> : null}
                {week.remaining ? <p className="mt-1 text-amber-800"><b>Sisa:</b> {week.remaining}</p> : null}
              </div>
              {proofDocs.length ? (
                <div>
                  <p className="font-semibold text-navy">Dokumen output ({proofDocs.length})</p>
                  <ul className="mt-0.5 space-y-0.5">
                    {proofDocs.map(({ key, doc }) => (
                      <li key={key}>
                        <button type="button" onClick={() => onOpenDoc(key)} className="inline-flex items-start gap-1 text-left text-marine hover:underline">
                          <FileText className="mt-0.5 h-3 w-3 shrink-0" /> {doc.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <a href="#bukti-pekerjaan" className="block text-marine hover:underline">{workSummary(items)}</a>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

type OverviewProps = {
  report: RoadmapReport;
  docs: CurriculumDoc[];
  today: string;
  nowWeekId: string | null;
  onSelect: (weekId: string) => void;
};

/** All topic weeks, grouped per month like the curriculum PDF; a row opens its week. */
export function CurriculumOverviewTable({ report, docs, today, nowWeekId, onSelect }: OverviewProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[1000px] text-left text-xs">
        <thead className="bg-navy text-white">
          <tr>
            <th className={`${th} w-[70px]`}>Bulan</th>
            <th className={`${th} w-[40px]`}>No</th>
            <th className={`${th} w-[105px]`}>Minggu</th>
            <th className={`${th} w-[170px]`}>Topik Materi</th>
            <th className={th}>Deskripsi</th>
            <th className={`${th} w-[180px]`}>Output</th>
            <th className={`${th} w-[170px]`}>Bukti</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {report.months.flatMap((m) => {
            const topicWeeks = m.weeks.filter((w) => w.kind === "topic");
            return topicWeeks.map((w, i) => {
              const topic = report.topics[w.code];
              const nDocs = docList(topic, docs).length;
              const now = w.id === nowWeekId;
              return (
                <tr key={w.id} onClick={() => onSelect(w.id)} className={`cursor-pointer hover:bg-marine/5 ${now ? "bg-amber-50" : ""}`}>
                  {i === 0 ? <td rowSpan={topicWeeks.length} className={`${td} border-r border-border bg-muted/40 font-bold text-navy`}>Bulan {m.month}</td> : null}
                  <td className={`${td} text-center`}>{w.code.split(".")[1]}</td>
                  <td className={td}>
                    <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(w.id); }} className="text-left font-bold text-marine hover:underline">
                      Minggu ke-{w.weekNo}
                    </button>
                    <p className="text-muted-foreground">{w.rangeText}{now ? " · minggu ini" : ""}</p>
                  </td>
                  <td className={`${td} font-semibold text-navy`}>{topic?.title ?? w.title}</td>
                  <td className={`${td} leading-relaxed`}>{topic?.description ?? "–"}</td>
                  <td className={`${td} text-navy`}>{topic?.output ?? "–"}</td>
                  <td className={`${td} space-y-1`}>
                    <RoadmapStatusBadge week={w} today={today} />
                    {nDocs ? <p>{nDocs} dokumen output</p> : null}
                    <p className="text-muted-foreground">{workSummary(report.items[w.id] ?? [])}</p>
                  </td>
                </tr>
              );
            });
          })}
        </tbody>
      </table>
    </div>
  );
}

// "Laporan per Minggu" on the temporary /kesiapanrilis page: the weeks of the internship
// roadmap (dokumen/roadmap/RENCANA_HARIAN_KURIKULUM.md), read from the document itself so
// the sidebar and tables stay exactly as written there, with the release-readiness work
// (dokumen/KESIAPAN_RILIS.md cards) placed in the week of its date. Pure helpers only.
//
// Read from the roadmap:
//   * "Kalender ringkas" table: per month its date range, Topik 1-4 ranges, Cadangan;
//   * "## Bulan N: Title (...)" sections: month title and intro text;
//   * "### N.k Title (...)" sections (months 3-6) or "| N.k | Title | ..." rows of the
//     month table (months 1-2): topic title, status and the text/table shown for the week;
//   * a cadangan week also shows any other "##" section that names its dates
//     (e.g. "Posisi sekarang ... hari cadangan 18–20 Nov").
import type { BoardCard, BoardColumnKey, ReadinessBoard } from "./readiness-board";
import { parseCurriculumTopics, type CurriculumTopic } from "./curriculum-topics";

export type RoadmapWeek = {
  id: string;
  month: number;
  /** "3.1", or "2.C" for a cadangan (spare) week. */
  code: string;
  kind: "topic" | "cadangan";
  /** Week number counted over topic weeks (1..24); null for cadangan. */
  weekNo: number | null;
  title: string;
  /** Date range exactly as written in the roadmap calendar, e.g. "23–27 Nov". */
  rangeText: string;
  start: string;
  end: string;
  status: string | null;
  /** What the roadmap says is done for the topic ("✅ login, profil, …" or the note after the status). */
  statusNote: string | null;
  /** What the roadmap says is still open ("Sisa" column), if any. */
  remaining: string | null;
  markdown: string;
};
export type RoadmapMonth = { month: number; title: string; rangeText: string; intro: string; weeks: RoadmapWeek[] };
export type ReportItem = { card: BoardCard; status: BoardColumnKey };
export type RoadmapReport = {
  title: string;
  months: RoadmapMonth[];
  /** Readiness cards per week id, oldest first. */
  items: Record<string, ReportItem[]>;
  /** Cards whose tag has no date (shown apart, in document order). */
  undated: ReportItem[];
  /** The roadmap's "Kalender ringkas" section, as written. */
  calendar: string;
  /** Curriculum topics (Topik Materi, Deskripsi, Output) per code "N.k"; empty without the file. */
  topics: Record<string, CurriculumTopic>;
};

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8,
  sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};
type D = { d: number; m: number | null; y: number | null };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const clean = (s: string) => s.replace(/\*\*/g, "").trim();

function token(s: string): D | null {
  const t = /^(\d{1,2})(?:\s+([A-Za-z]{3,}))?(?:\s+(\d{4}))?$/.exec(s.trim());
  if (!t) return null;
  const m = t[2] ? MONTHS[t[2].slice(0, 3).toLowerCase()] ?? null : null;
  return { d: Number(t[1]), m, y: t[3] ? Number(t[3]) : null };
}
/** "21–25 Sep", "28 Sep – 2 Okt", "20 Jan", "21 Des 2026 – 20 Jan 2027" -> start/end parts. */
function rangeParts(text: string): [D, D] | null {
  const parts = clean(text).split(/\s*[–—-]\s*/).filter(Boolean);
  if (parts.length === 1) {
    const one = token(parts[0]);
    return one ? [one, one] : null;
  }
  if (parts.length !== 2) return null;
  const a = token(parts[0]), b = token(parts[1]);
  if (!a || !b || b.m == null) return null;
  return [{ ...a, m: a.m ?? b.m }, b];
}

/** Year of a month inside a month row that may cross the new year (Des -> Jan). */
function yearResolver(monthRange: string): (m: number) => number {
  const r = rangeParts(monthRange);
  const endY = r?.[1].y ?? 2026;
  const startM = r?.[0].m ?? 1;
  const endM = r?.[1].m ?? 12;
  const startY = r?.[0].y ?? (startM > endM ? endY - 1 : endY);
  return (m) => (startY === endY ? endY : m >= startM ? startY : endY);
}

function sections(md: string, level: "##" | "###"): Array<{ heading: string; body: string[] }> {
  const out: Array<{ heading: string; body: string[] }> = [];
  let cur: { heading: string; body: string[] } | null = null;
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    const isH2 = /^## /.test(line), isH3 = /^### /.test(line);
    if ((level === "##" && isH2) || (level === "###" && isH3)) { cur = { heading: line.replace(/^#+\s*/, "").trim(), body: [] }; out.push(cur); continue; }
    if (level === "###" && isH2) { cur = null; continue; }
    if (cur) cur.body.push(line);
  }
  return out;
}
const trimBody = (lines: string[]) => lines.join("\n").replace(/\n-{3,}\s*$/m, "").replace(/^\s*-{3,}\s*$/gm, "").trim();
const STATUS = /[✅🟡⬜⏳]/u;

export function parseRoadmap(md: string): { title: string; months: RoadmapMonth[] } {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const title = (lines.find((l) => /^# /.test(l)) ?? "# Rencana").slice(2).trim();
  const h2 = sections(md, "##");
  const h3 = sections(md, "###");
  const cal = lines.filter((l) => /^\|\s*\d+\s*\|/.test(l) && (l.match(/\|/g)?.length ?? 0) >= 8);
  const months: RoadmapMonth[] = [];
  let weekNo = 0;
  for (const row of cal) {
    const cells = row.split("|").slice(1, -1).map((c) => c.trim());
    const month = Number(cells[0]);
    if (!month) continue;
    const yearOf = yearResolver(cells[1]);
    const sec = h2.find((s) => new RegExp(`^Bulan ${month}\\b`).test(s.heading));
    const monthTitle = sec ? sec.heading.replace(/\s*\(.*$/, "") : `Bulan ${month}`;
    const intro = sec ? trimBody(sec.body.filter((l) => !/^\|/.test(l)).join("\n").split("\n### ")[0].split("\n")) : "";
    const weeks: RoadmapWeek[] = [];
    const add = (code: string, kind: RoadmapWeek["kind"], rangeText: string, t: string, status: string | null, markdown: string,
      statusNote: string | null = null, remaining: string | null = null) => {
      const r = rangeParts(rangeText);
      if (!r || r[0].m == null || r[1].m == null) return;
      weeks.push({
        id: `w-${code}`, month, code, kind, weekNo: kind === "topic" ? ++weekNo : null, title: t,
        rangeText: clean(rangeText), start: iso(r[0].y ?? yearOf(r[0].m), r[0].m, r[0].d), end: iso(r[1].y ?? yearOf(r[1].m), r[1].m, r[1].d),
        status, statusNote, remaining, markdown,
      });
    };
    for (let k = 1; k <= 4; k++) {
      const code = `${month}.${k}`;
      const head = h3.find((s) => s.heading.startsWith(`${code} `));
      if (head) {
        // "3.1 Dynamic CMS (Sen 23 – Jum 27 Nov), status 🟡 (inti selesai 18 Nov)"
        const note = /status\s+[✅🟡⬜⏳]\s*\((.+)\)\s*$/u.exec(head.heading)?.[1] ?? null;
        add(code, "topic", cells[1 + k], head.heading.slice(code.length + 1).replace(/\s*\(.*$/, "").trim(),
          STATUS.exec(head.heading)?.[0] ?? null, `#### ${head.heading}\n\n${trimBody(head.body)}`, note);
        continue;
      }
      // Months 1-2: the topic is a row of the month table.
      const tableLines = sec?.body ?? [];
      const rowIdx = tableLines.findIndex((l) => new RegExp(`^\\|\\s*${code.replace(".", "\\.")}\\s*\\|`).test(l));
      if (rowIdx === -1) { add(code, "topic", cells[1 + k], `Topik ${code}`, null, ""); continue; }
      let headerIdx = rowIdx;
      while (headerIdx > 0 && /^\|/.test(tableLines[headerIdx - 1])) headerIdx--;
      const rowCells = tableLines[rowIdx].split("|").slice(1, -1).map((c) => c.trim());
      const headCells = tableLines[headerIdx].split("|").slice(1, -1).map((c) => c.trim().toLowerCase());
      const cell = (name: string) => { const i = headCells.indexOf(name); return i >= 0 ? rowCells[i] || null : null; };
      const statusCell = cell("status");
      add(code, "topic", cells[1 + k], rowCells[1] ?? `Topik ${code}`, STATUS.exec(rowCells.slice(2).join(" "))?.[0] ?? null,
        [tableLines[headerIdx], tableLines[headerIdx + 1], tableLines[rowIdx]].join("\n"),
        statusCell && statusCell.replace(STATUS, "").trim() ? statusCell.replace(/^[✅🟡⬜⏳]\s*/u, "") : null, cell("sisa"));
    }
    const cad = clean(cells[6] ?? "");
    if (cad && cad !== "–" && cad !== "-") {
      const extra = h2.filter((s) => !/^(Bulan \d|Cara memakai|Kalender)/.test(s.heading) && s.body.join("\n").includes(cad));
      add(`${month}.C`, "cadangan", cad, "Hari cadangan", null,
        extra.map((s) => `#### ${s.heading}\n\n${trimBody(s.body)}`).join("\n\n"));
    }
    months.push({ month, title: monthTitle, rangeText: clean(cells[1]), intro, weeks });
  }
  return { title, months };
}

/** Places every dated readiness card in the roadmap week of its date (a date between two
 *  weeks, e.g. a weekend, belongs to the week before it). */
export function buildRoadmapReport(roadmapMd: string, board: ReadinessBoard, curriculumMd = ""): RoadmapReport {
  const { title, months } = parseRoadmap(roadmapMd);
  const weeks = months.flatMap((m) => m.weeks).sort((a, b) => a.start.localeCompare(b.start));
  const items: Record<string, ReportItem[]> = Object.fromEntries(weeks.map((w) => [w.id, []]));
  const undated: ReportItem[] = [];
  for (const col of board.columns) {
    for (const card of col.cards) {
      if (!card.date || !weeks.length) { undated.push({ card, status: col.key }); continue; }
      const week = [...weeks].reverse().find((w) => w.start <= card.date!) ?? weeks[0];
      items[week.id].push({ card, status: col.key });
    }
  }
  for (const id of Object.keys(items)) items[id].sort((a, b) => a.card.date!.localeCompare(b.card.date!));
  const cal = sections(roadmapMd, "##").find((s) => /^Kalender/i.test(s.heading));
  return { title, months, items, undated, calendar: cal ? trimBody(cal.body) : "", topics: curriculumMd ? parseCurriculumTopics(curriculumMd) : {} };
}

/** Plain text of one week for a report message (Maganghub / supervisor). */
export function weekReportText(week: RoadmapWeek, items: ReportItem[], label: (s: BoardColumnKey) => string, topic?: CurriculumTopic): string {
  const head = week.kind === "cadangan"
    ? `Hari cadangan Bulan ${week.month} (${week.rangeText})`
    : `Minggu ke-${week.weekNo} (${week.rangeText}) — Topik ${week.code} ${topic?.title ?? week.title}`;
  const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const lines = items.map((i) => `- ${fmt(i.card.date!)}: ${i.card.title}${i.card.meta ? ` (${i.card.meta})` : ""} — ${label(i.status)}`);
  const about = topic ? [`Output: ${topic.output}`, ...(week.statusNote ? [`Status: ${week.statusNote}`] : []), ...(week.remaining ? [`Sisa: ${week.remaining}`] : [])] : [];
  return [head, ...about, "Bukti pekerjaan:", ...(lines.length ? lines : ["- (belum ada pekerjaan kesiapan rilis bertanggal di minggu ini)"])].join("\n");
}

/** The week that contains a date, or the last one that started before it. */
export function weekOfDate(months: RoadmapMonth[], date: string): RoadmapWeek | null {
  const weeks = months.flatMap((m) => m.weeks).sort((a, b) => a.start.localeCompare(b.start));
  return [...weeks].reverse().find((w) => w.start <= date) ?? weeks[0] ?? null;
}

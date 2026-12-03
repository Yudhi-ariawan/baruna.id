// Audit perubahan status di /kesiapanrilis: membandingkan status sekarang dengan titik
// audit terakhir pemilik proyek, agar perubahan (kosong → kuning → hijau, kartu baru,
// atau yang mundur) tidak perlu dicek manual satu per satu.
// Tiga sumber:
//   * Papan kartu (KESIAPAN_RILIS.md): belum dikerjakan = kuning, sudah dikerjakan =
//     hijau, sudah diuji manual = hijau + uji manual, bug = bug.
//   * Feature Gap Matrix (dokumen/output/bulan-1/FEATURE_GAP_MATRIX.md): ⬜ / 🟡 / ✅.
//   * Status topik kurikulum per minggu (RENCANA_HARIAN_KURIKULUM.md): ⬜ / 🟡 / ✅ / ⏳.
// Hanya impor tipe (terhapus saat dijalankan), jadi bisa diuji langsung dengan Node.
import type { ReadinessBoard } from "./readiness-board";
import type { CurriculumDoc } from "./curriculum-outputs";
import type { RoadmapReport } from "./roadmap-weeks";

export type StatusLevel = "empty" | "waiting" | "yellow" | "green" | "manual" | "bug";
export type StatusSource = "board" | "gap" | "roadmap";
export type StatusEntry = { key: string; source: StatusSource; label: string; level: StatusLevel };
export type StatusSnapshot = {
  v: 1;
  savedAt: string;
  entries: Record<string, StatusEntry>;
  /** auto = dibuat saat kunjungan pertama; seed = berkas titik audit awal; user = "Tandai sudah diaudit". */
  origin?: "auto" | "seed" | "user";
  /** Nama titik audit untuk tampilan, mis. "Akhir 1 Des 2026". */
  label?: string;
};

export const SOURCE_LABEL: Record<StatusSource, string> = {
  board: "Papan",
  gap: "Gap Matrix",
  roadmap: "Kurikulum",
};
export const LEVEL_LABEL: Record<StatusLevel, string> = {
  empty: "Kosong",
  waiting: "Menunggu keputusan",
  yellow: "Kuning",
  green: "Hijau",
  manual: "Hijau (uji manual)",
  bug: "Bug",
};
/** Urutan kemajuan; bug di luar urutan. */
const RANK: Record<StatusLevel, number> = { empty: 0, waiting: 0.5, yellow: 1, green: 2, manual: 3, bug: -1 };

export function levelOfEmoji(cell: string): StatusLevel | null {
  if (/✅/u.test(cell)) return "green";
  if (/🟡/u.test(cell)) return "yellow";
  if (/⬜/u.test(cell)) return "empty";
  if (/⏳/u.test(cell)) return "waiting";
  return null;
}

const shorten = (s: string, n = 90) => {
  const t = s.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** Baris "| A10 | slide | butir | 🟡 | …" di Feature Gap Matrix. */
export function gapMatrixEntries(markdown: string): StatusEntry[] {
  const out: StatusEntry[] = [];
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const m = /^\|\s*([A-Z]\d{1,3})\s*\|/.exec(line);
    if (!m) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    // The status column is the first cell holding only status marks: column 4 in
    // areas A–E (id | slide | butir | status), column 3 in area F (no slide column).
    // A note may follow ("✅ *(naik dari 🟡, 1 Des)*"); like the matrix's own totals,
    // the item counts by its FIRST mark.
    const at = cells.findIndex((c, i) => i > 0 && i <= 4 && /^[✅🟡⬜⏳]/u.test(c));
    const first = at > 0 ? /^[✅🟡⬜⏳]/u.exec(cells[at])?.[0] ?? "" : "";
    const level = first ? levelOfEmoji(first) : null;
    if (!level) continue;
    out.push({ key: `gap:${m[1]}`, source: "gap", label: `${m[1]} ${shorten(cells[at - 1] ?? "", 80)}`, level });
  }
  return out;
}

export function collectStatuses(input: {
  board: ReadinessBoard;
  outputs?: CurriculumDoc[];
  roadmap?: RoadmapReport | null;
}): Record<string, StatusEntry> {
  const entries: Record<string, StatusEntry> = {};
  const add = (e: StatusEntry) => {
    let key = e.key;
    for (let n = 2; entries[key]; n++) key = `${e.key}#${n}`; // same title twice
    entries[key] = { ...e, key };
  };
  const boardLevel = { todo: "yellow", done: "green", manual: "manual", bug: "bug" } as const;
  for (const col of input.board.columns) {
    for (const card of col.cards) {
      add({ key: `board:${card.title}`, source: "board", label: shorten(card.title), level: boardLevel[col.key] });
    }
  }
  const gap = input.outputs?.find((d) => d.slug === "FEATURE_GAP_MATRIX");
  if (gap) gapMatrixEntries(gap.markdown).forEach(add);
  for (const month of input.roadmap?.months ?? []) {
    for (const week of month.weeks) {
      const level = week.status ? levelOfEmoji(week.status) : null;
      if (level && week.kind === "topic") {
        add({ key: `roadmap:${week.code}`, source: "roadmap", label: `${week.code} ${shorten(week.title, 70)}`, level });
      }
    }
  }
  return entries;
}

export type ChangeKind = "toGreen" | "toYellow" | "newBug" | "bugGone" | "down" | "removed" | "other";
export type StatusChange = {
  key: string;
  source: StatusSource;
  label: string;
  from: StatusLevel | null;
  to: StatusLevel | null;
  kind: ChangeKind;
};

export const CHANGE_GROUPS: Array<{ kind: ChangeKind; title: string; tone: "good" | "info" | "warn" }> = [
  { kind: "toGreen", title: "Menjadi hijau", tone: "good" },
  { kind: "toYellow", title: "Kosong/baru menjadi kuning", tone: "info" },
  { kind: "bugGone", title: "Bug tidak lagi tercatat", tone: "good" },
  { kind: "newBug", title: "Bug baru", tone: "warn" },
  { kind: "down", title: "Mundur (perlu dicek)", tone: "warn" },
  { kind: "removed", title: "Hilang dari dokumen", tone: "warn" },
  { kind: "other", title: "Perubahan lain", tone: "info" },
];

function kindOf(from: StatusLevel | null, to: StatusLevel | null): ChangeKind {
  if (to === null) return from === "bug" ? "bugGone" : "removed";
  if (to === "bug") return "newBug";
  if (from === "bug") return "bugGone";
  const a = from === null ? -0.1 : RANK[from];
  const b = RANK[to];
  if (b < a) return "down";
  if ((to === "green" || to === "manual") && b > a) return "toGreen";
  if (to === "yellow" && b > a) return "toYellow";
  return "other";
}

/** Perubahan dari titik audit ke sekarang (yang statusnya sama tidak ikut). */
export function diffStatuses(prev: Record<string, StatusEntry>, next: Record<string, StatusEntry>): StatusChange[] {
  const out: StatusChange[] = [];
  for (const [key, cur] of Object.entries(next)) {
    const old = prev[key];
    if (old && old.level === cur.level) continue;
    out.push({ key, source: cur.source, label: cur.label, from: old?.level ?? null, to: cur.level, kind: kindOf(old?.level ?? null, cur.level) });
  }
  for (const [key, old] of Object.entries(prev)) {
    if (!next[key]) out.push({ key, source: old.source, label: old.label, from: old.level, to: null, kind: kindOf(old.level, null) });
  }
  const order = CHANGE_GROUPS.map((g) => g.kind);
  return out.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind) || x.source.localeCompare(y.source) || x.label.localeCompare(y.label));
}

export function describeLevel(level: StatusLevel | null): string {
  return level === null ? "Belum ada" : LEVEL_LABEL[level];
}

export function buildSnapshot(
  entries: Record<string, StatusEntry>,
  now = new Date(),
  origin: StatusSnapshot["origin"] = "user",
): StatusSnapshot {
  return { v: 1, savedAt: now.toISOString(), entries, origin };
}

/**
 * Titik audit yang dipakai: yang tersimpan di perangkat, kecuali bila itu dibuat
 * otomatis dan berkas titik audit awal (seed) lebih tua. Titik audit yang ditandai
 * pengguna tidak pernah ditimpa.
 */
export function chooseBaseline(saved: StatusSnapshot | null, seed: StatusSnapshot | null): { baseline: StatusSnapshot | null; use: "saved" | "seed" | "none" } {
  if (saved && (saved.origin === "user" || !seed || Date.parse(seed.savedAt) >= Date.parse(saved.savedAt))) {
    return { baseline: saved, use: "saved" };
  }
  if (seed) return { baseline: { ...seed, origin: "seed" }, use: "seed" };
  return { baseline: null, use: "none" };
}

export function parseSnapshot(raw: string | null): StatusSnapshot | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as StatusSnapshot;
    if (s?.v !== 1 || typeof s.savedAt !== "string" || !s.entries || typeof s.entries !== "object") return null;
    return s;
  } catch {
    return null;
  }
}

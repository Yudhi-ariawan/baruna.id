// Filter papan /kesiapanrilis: bulan, rentang tanggal, dan kata kunci. Tanggal kartu
// dibaca dari tag judulnya (readiness-board.ts, dateOfTag). Tanpa impor @/ (diuji
// langsung dengan Node).
import type { BoardCard, BoardColumn } from "./readiness-board";

export type BoardFilter = {
  /** "all", "undated", atau "YYYY-MM". */
  month: string;
  /** YYYY-MM-DD, inklusif; kosong = tanpa batas. */
  from: string;
  to: string;
  q: string;
};

export const EMPTY_FILTER: BoardFilter = { month: "all", from: "", to: "", q: "" };
/** Kartu per kolom sebelum tombol "Tampilkan lagi". */
export const CARDS_PER_PAGE = 5;

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return `${MONTH_NAMES[m - 1] ?? "?"} ${y}`;
}

/** Bulan yang ada di papan (terbaru dulu) dengan jumlah kartunya; "undated" bila ada kartu tanpa tanggal. */
export function boardMonths(columns: BoardColumn[]): Array<{ key: string; label: string; count: number }> {
  const counts = new Map<string, number>();
  let undated = 0;
  for (const c of columns) {
    for (const card of c.cards) {
      if (card.date) counts.set(card.date.slice(0, 7), (counts.get(card.date.slice(0, 7)) ?? 0) + 1);
      else undated++;
    }
  }
  const months = [...counts.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, count]) => ({ key, label: monthLabel(key), count }));
  return undated ? [...months, { key: "undated", label: "Tanpa tanggal", count: undated }] : months;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function isFilterActive(f: BoardFilter): boolean {
  return f.month !== "all" || Boolean(f.from) || Boolean(f.to) || Boolean(f.q.trim());
}

export function matchesFilter(card: BoardCard, f: BoardFilter): boolean {
  if (f.month === "undated" && card.date) return false;
  if (f.month !== "all" && f.month !== "undated" && !card.date?.startsWith(f.month)) return false;
  if ((f.from || f.to) && !card.date) return false;
  if (f.from && card.date && card.date < f.from) return false;
  if (f.to && card.date && card.date > f.to) return false;
  const words = norm(f.q).split(/\s+/).filter(Boolean);
  if (words.length) {
    const hay = norm(`${card.title} ${card.meta ?? ""} ${card.body}`);
    if (!words.every((w) => hay.includes(w))) return false;
  }
  return true;
}

export function filterColumns(columns: BoardColumn[], f: BoardFilter): BoardColumn[] {
  if (!isFilterActive(f)) return columns;
  return columns.map((c) => ({ ...c, cards: c.cards.filter((card) => matchesFilter(card, f)) }));
}

// Unit test: filter papan /kesiapanrilis (src/lib/release/readiness-filter.ts) memakai
// dokumen KESIAPAN_RILIS.md yang asli. Run: npm run test:readiness-filter
import { readFileSync } from "node:fs";
import { parseReadiness } from "../src/lib/release/readiness-board.ts";
import { EMPTY_FILTER, boardMonths, filterColumns, isFilterActive, matchesFilter, monthLabel } from "../src/lib/release/readiness-filter.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const count = (cols) => cols.reduce((n, c) => n + c.cards.length, 0);

const board = parseReadiness(readFileSync(new URL("../dokumen/KESIAPAN_RILIS.md", import.meta.url), "utf8"));
const total = count(board.columns);
const months = boardMonths(board.columns);
console.log(`Papan asli: ${total} kartu; bulan: ${months.map((m) => `${m.label} (${m.count})`).join(", ")}`);

check(monthLabel("2026-12") === "Des 2026" && monthLabel("2026-10") === "Okt 2026", "nama bulan Indonesia");
check(months.length > 1 && months[0].key >= months[1].key, "bulan terbaru di depan");
check(months.reduce((n, m) => n + m.count, 0) === total, "jumlah per bulan (termasuk tanpa tanggal) = semua kartu");
check(filterColumns(board.columns, EMPTY_FILTER) === board.columns && !isFilterActive(EMPTY_FILTER), "tanpa filter: papan tidak berubah");

const des = filterColumns(board.columns, { ...EMPTY_FILTER, month: "2026-12" });
check(count(des) === months.find((m) => m.key === "2026-12")?.count && des.every((c) => c.cards.every((k) => k.date?.startsWith("2026-12"))), "filter Des 2026: hanya kartu Desember");
check(des[1].cards.some((k) => k.title.startsWith("Video pembelajaran interaktif")), "kartu video interaktif (2 Des) ada di Desember");

const range = filterColumns(board.columns, { ...EMPTY_FILTER, from: "2026-11-20", to: "2026-11-30" });
check(range.every((c) => c.cards.every((k) => k.date >= "2026-11-20" && k.date <= "2026-11-30")), "rentang 20–30 Nov: semua kartu di dalam rentang, kartu tanpa tanggal tersembunyi");

const card = { id: "x", title: "Video pembelajaran interaktif", meta: "2 Des, CATATAN 2cw", body: "kuis sela", date: "2026-12-02" };
check(matchesFilter(card, { ...EMPTY_FILTER, q: "VIDEO kuis" }), "kata kunci: semua kata, tanpa beda huruf besar");
check(matchesFilter(card, { ...EMPTY_FILTER, q: "2cw" }) && !matchesFilter(card, { ...EMPTY_FILTER, q: "notifikasi" }), "kata kunci juga mencari tag; kata lain tidak cocok");
check(!matchesFilter({ ...card, date: null }, { ...EMPTY_FILTER, month: "2026-12" }) && matchesFilter({ ...card, date: null }, { ...EMPTY_FILTER, month: "undated" }), "kartu tanpa tanggal hanya di pilihan Tanpa tanggal");
check(!matchesFilter(card, { ...EMPTY_FILTER, from: "2026-12-03" }) && matchesFilter(card, { ...EMPTY_FILTER, to: "2026-12-02" }), "batas rentang inklusif");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

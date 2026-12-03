// Unit test: audit perubahan status /kesiapanrilis (src/lib/release/status-audit.ts).
// Memakai dokumen asli: KESIAPAN_RILIS.md versi commit lama vs sekarang.
// Run: npm run test:status-audit [commit-lama]   (bawaan c54e070 = akhir 1 Des 2026)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseReadiness } from "../src/lib/release/readiness-board.ts";
import {
  CHANGE_GROUPS,
  buildSnapshot,
  collectStatuses,
  describeLevel,
  diffStatuses,
  gapMatrixEntries,
  levelOfEmoji,
  parseSnapshot,
} from "../src/lib/release/status-audit.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

console.log("Status dari emoji dan Gap Matrix");
check(levelOfEmoji("✅") === "green" && levelOfEmoji("🟡 ⏳") === "yellow" && levelOfEmoji("⬜") === "empty" && levelOfEmoji("⏳") === "waiting", "✅ hijau, 🟡 kuning (walau ada ⏳), ⬜ kosong, ⏳ menunggu");
const gapOld = "| A10 | 8 | Pencarian | ⬜ | x |\n| A11 | 8 | Laporan | 🟡 | x |\n| A12 | 8 | Data | 🟡 | x |";
const gapNew = "| A10 | 8 | Pencarian | 🟡 | x |\n| A11 | 8 | Laporan | ✅ | x |\n| A13 | 8 | Baru | ✅ | x |";
check(gapMatrixEntries(gapNew).length === 3 && gapMatrixEntries(gapNew)[1].level === "green", "baris Gap Matrix terbaca (id, butir, status)");
const doc = (md) => ({ board: { title: "", summary: "", details: [], columns: [] }, outputs: [{ month: 1, slug: "FEATURE_GAP_MATRIX", title: "", markdown: md }], roadmap: null });
const d = diffStatuses(collectStatuses(doc(gapOld)), collectStatuses(doc(gapNew)));
const by = (id) => d.find((c) => c.key === `gap:${id}`);
check(by("A10")?.kind === "toYellow" && by("A10").from === "empty", "kosong → kuning");
check(by("A11")?.kind === "toGreen" && by("A11").from === "yellow", "kuning → hijau");
check(by("A13")?.kind === "toGreen" && by("A13").from === null, "butir baru langsung hijau");
check(by("A12")?.kind === "removed", "butir yang hilang dilaporkan");
check(diffStatuses(collectStatuses(doc(gapNew)), collectStatuses(doc(gapOld))).find((c) => c.key === "gap:A11")?.kind === "down", "hijau → kuning dilaporkan sebagai mundur");
check(diffStatuses(collectStatuses(doc(gapNew)), collectStatuses(doc(gapNew))).length === 0, "tanpa perubahan = tanpa notifikasi");

console.log("Titik audit tersimpan");
const snap = buildSnapshot(collectStatuses(doc(gapOld)), new Date("2026-12-02T08:00:00Z"));
check(parseSnapshot(JSON.stringify(snap))?.entries["gap:A10"].level === "empty", "titik audit bisa disimpan dan dibaca lagi");
check(parseSnapshot("{rusak") === null && parseSnapshot(JSON.stringify({ v: 2 })) === null, "data rusak / versi lain diabaikan");

console.log("Dokumen asli: KESIAPAN_RILIS lama vs sekarang");
const oldRef = process.argv[2] || "c54e070";
let oldMd = null;
try {
  oldMd = execFileSync("git", ["show", `${oldRef}:dokumen/KESIAPAN_RILIS.md`], { encoding: "utf8", maxBuffer: 20e6 });
} catch {
  console.log(`  (lewati: commit ${oldRef} tidak tersedia)`);
}
if (oldMd) {
  const now = parseReadiness(readFileSync(new URL("../dokumen/KESIAPAN_RILIS.md", import.meta.url), "utf8"));
  const before = parseReadiness(oldMd);
  const changes = diffStatuses(collectStatuses({ board: before }), collectStatuses({ board: now }));
  check(changes.some((c) => c.label.startsWith("Video pembelajaran interaktif") && c.from === null && c.to === "green"), "kartu baru 'Video pembelajaran interaktif' terdeteksi (kosong → hijau)");
  check(!changes.some((c) => c.label.startsWith("Formulir pendaftaran memeriksa isian")), "kartu yang statusnya tidak berubah tidak ikut");
  console.log(`\n  Pratinjau notifikasi (${oldRef} → sekarang): ${changes.length} perubahan`);
  for (const g of CHANGE_GROUPS) {
    const items = changes.filter((c) => c.kind === g.kind);
    if (!items.length) continue;
    console.log(`  ${g.title} (${items.length})`);
    items.forEach((c) => console.log(`    - ${c.label}: ${describeLevel(c.from)} → ${describeLevel(c.to)}`));
  }
}

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

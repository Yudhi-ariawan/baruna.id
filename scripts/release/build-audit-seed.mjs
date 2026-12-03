// Membuat titik audit awal /kesiapanrilis dari isi dokumen pada commit tertentu, agar
// notifikasi perubahan status langsung membandingkan dengan keadaan itu (bukan dengan
// keadaan saat halaman pertama dibuka). Hasil berisi butir Gap Matrix (pribadi), jadi
// ditulis ke dokumen/output/audit/ yang hanya ikut repo pribadi (.git-pribadi).
//
// Run: node scripts/release/build-audit-seed.mjs <ref-repo-bersama> <ref-repo-pribadi> <ISO-waktu> "<label>"
// Contoh (akhir 1 Des 2026):
//   node scripts/release/build-audit-seed.mjs c54e070 88ae5d8 2026-12-01T23:59:00+07:00 "Akhir 1 Des 2026"
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createJiti } from "jiti";

const [sharedRef = "c54e070", privateRef = "88ae5d8", savedAt = "2026-12-01T23:59:00+07:00", label = "Akhir 1 Des 2026"] = process.argv.slice(2);
const jiti = createJiti(import.meta.url);
const { parseReadiness } = await jiti.import("../../src/lib/release/readiness-board.ts");
const { buildRoadmapReport } = await jiti.import("../../src/lib/release/roadmap-weeks.ts");
const { collectStatuses } = await jiti.import("../../src/lib/release/status-audit.ts");

const show = (ref, path, privateRepo) => {
  const args = privateRepo ? ["--git-dir=.git-pribadi", "show", `${ref}:${path}`] : ["show", `${ref}:${path}`];
  try {
    return execFileSync("git", args, { encoding: "utf8", maxBuffer: 50e6 });
  } catch {
    return null;
  }
};

const readiness = show(sharedRef, "dokumen/KESIAPAN_RILIS.md", false);
if (!readiness) throw new Error(`KESIAPAN_RILIS.md tidak ada di ${sharedRef}`);
const gap = show(privateRef, "dokumen/output/bulan-1/FEATURE_GAP_MATRIX.md", true);
const roadmapMd = show(privateRef, "dokumen/roadmap/RENCANA_HARIAN_KURIKULUM.md", true);
const curriculumMd = show(privateRef, "dokumen/roadmap/KURIKULUM_MATERI.md", true) ?? "";

const board = parseReadiness(readiness);
const entries = collectStatuses({
  board,
  outputs: gap ? [{ month: 1, slug: "FEATURE_GAP_MATRIX", title: "Feature Gap Matrix", markdown: gap }] : [],
  roadmap: roadmapMd ? buildRoadmapReport(roadmapMd, board, curriculumMd) : null,
});
const snapshot = {
  v: 1,
  savedAt: new Date(savedAt).toISOString(),
  origin: "seed",
  label,
  sources: { shared: sharedRef, private: privateRef },
  entries,
};
mkdirSync("dokumen/output/audit", { recursive: true });
writeFileSync("dokumen/output/audit/TITIK_AUDIT_AWAL.json", JSON.stringify(snapshot, null, 2) + "\n");
const count = (s) => Object.values(entries).filter((e) => e.source === s).length;
console.log(`Titik audit "${label}" ditulis: ${Object.keys(entries).length} status (papan ${count("board")}, Gap Matrix ${count("gap")}, kurikulum ${count("roadmap")})`);

// CSV nilai kuis per modul (Konsol → Pemantauan Progres). Tanpa impor server; diuji
// dengan Node (test:quiz-scores-csv). Waktu ditulis dalam WIB.
// Relative .ts import so Node can load this file directly in the unit test.
import { csvTable } from "../reports/management-report.ts";
import type { QuizScoreExport } from "./quiz-scores.functions";

const WIB = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});

/** "09/12/2026 14.05" (WIB), kosong bila tidak ada. */
export function wibDateTime(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : WIB.format(new Date(t)).replace(",", "");
}

const blank = (v: number | null) => (v === null ? "" : v);

export function quizScoresCsv(data: QuizScoreExport): string {
  const head = [
    "No", "Nama", "Email", "Instansi", "Status", "Jumlah percobaan",
    "Nilai percobaan pertama", "Benar (pertama)", "Jumlah soal", "Nilai terbaik", "Nilai terakhir",
    "Waktu kirim pertama (WIB)", "Waktu kirim terakhir (WIB)", "Lama pengerjaan pertama (menit)",
  ];
  const lines: Array<Array<string | number>> = [
    ["Nilai Kuis Akhir Modul - BARUNA"],
    ["Modul", data.courseTitle],
    ["Nilai lulus", data.passMark === null ? "" : `${data.passMark}%`],
    ["Diunduh (WIB)", wibDateTime(data.generatedAt)],
    [],
    head,
    ...data.rows.map((r, i) => [
      i + 1, r.name, r.email, r.organization ?? "",
      r.attempts === 0
        ? r.inProgress ? "Sedang mengerjakan / belum dikirim" : "Belum mengerjakan"
        : r.passed ? "Lulus" : "Belum lulus",
      r.attempts, blank(r.firstScore), blank(r.firstCorrect), blank(r.total), blank(r.bestScore), blank(r.lastScore),
      wibDateTime(r.firstSubmittedAt), wibDateTime(r.lastSubmittedAt), blank(r.firstDurationMinutes),
    ]),
  ];
  return csvTable(lines);
}

/** Nama berkas aman: "nilai-kuis-<judul>-<tanggal>.csv". */
export function quizScoresFileName(title: string, generatedAt: string): string {
  const slug = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "modul";
  return `nilai-kuis-${slug}-${generatedAt.slice(0, 10)}.csv`;
}

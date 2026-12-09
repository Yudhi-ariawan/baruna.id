// Unit test: src/lib/admin/quiz-scores-csv.ts (unduh nilai kuis per modul, Konsol).
// Run: npm run test:quiz-scores-csv
import { quizScoresCsv, quizScoresFileName, wibDateTime } from "../src/lib/admin/quiz-scores-csv.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const row = (over) => ({
  name: "Ani", email: "ani@kkp.go.id", organization: "KKP", attempts: 1, firstScore: 80, firstCorrect: 40, total: 50,
  bestScore: 80, lastScore: 80, passed: true, firstSubmittedAt: "2026-12-09T07:05:00Z", lastSubmittedAt: "2026-12-09T07:05:00Z",
  firstDurationMinutes: 42.5, inProgress: false, ...over,
});
const none = { attempts: 0, firstScore: null, firstCorrect: null, total: null, bestScore: null, lastScore: null, passed: false, firstSubmittedAt: null, lastSubmittedAt: null, firstDurationMinutes: null };
const csv = quizScoresCsv({
  courseTitle: "English Placement Test", passMark: 70, generatedAt: "2026-12-09T08:00:00Z",
  rows: [
    row({}),
    row({ name: "Budi, S.Pi", email: "budi@x.id", organization: null, attempts: 0, firstScore: null, firstCorrect: null, total: null, bestScore: null, lastScore: null, passed: false, firstSubmittedAt: null, lastSubmittedAt: null, firstDurationMinutes: null }),
    row({ name: "=HYPERLINK(\"x\")", passed: false, firstScore: 40 }),
    row({ name: "Citra", email: "citra@x.id", ...none, inProgress: true }),
  ],
});
const lines = csv.replace(/^﻿/, "").split("\r\n");

check(csv.startsWith("﻿"), "diawali BOM UTF-8 (Excel membaca huruf Indonesia dengan benar)");
check(lines[1] === "Modul,English Placement Test" && lines[2] === "Nilai lulus,70%", "kepala: judul modul dan nilai lulus");
check(lines[5].startsWith("No,Nama,Email,Instansi,Status,Jumlah percobaan,Nilai percobaan pertama"), "baris judul kolom");
check(lines[6] === "1,Ani,ani@kkp.go.id,KKP,Lulus,1,80,40,50,80,80,09/12/2026 14.05,09/12/2026 14.05,42.5", "baris peserta lulus, waktu dalam WIB (07.05 UTC -> 14.05)");
check(lines[7] === '2,"Budi, S.Pi",budi@x.id,,Belum mengerjakan,0,,,,,,,,', "belum mengerjakan: kolom nilai kosong, nama berkoma dikutip");
check(lines[8].startsWith(`3,"'=HYPERLINK(""x"")"`) && lines[8].includes("Belum lulus"), "isi berawalan = tidak dijalankan sebagai rumus");
check(lines[9] === "4,Citra,citra@x.id,KKP,Sedang mengerjakan / belum dikirim,0,,,,,,,,", "sudah Mulai tapi belum dikirim dibedakan dari belum mengerjakan");
check(wibDateTime(null) === "" && wibDateTime("bukan tanggal") === "", "waktu kosong/rusak -> kosong");
check(quizScoresFileName("English Placement Test (Des)", "2026-12-09T08:00:00Z") === "nilai-kuis-english-placement-test-des-2026-12-09.csv", "nama berkas aman");

console.log(`\n${passed} lulus, ${failed} gagal`);
if (failed) process.exit(1);

// Unit test: src/lib/learning/lms-feedback.ts (saran uji coba LMS, CATATAN 2dw).
// Run: npm run test:lms-feedback
import {
  FEEDBACK_AREAS, FEEDBACK_DEVICES, averageRating, emptyFeedback, feedbackCsv, feedbackErrorText, feedbackErrors,
  isFeedbackMigrationMissing, nearestRatingLabel, ratingDistribution, ratingLabel,
} from "../src/lib/learning/lms-feedback.ts";
import { readFileSync } from "node:fs";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const e0 = feedbackErrors(emptyFeedback());
check(Boolean(e0.rating) && !e0.suggestion && !e0.problem, "kosong: hanya penilaian yang wajib untuk mengirim; saran dan kendala boleh kosong");
check(Object.keys(feedbackErrors({ ...emptyFeedback(), rating: 4 })).length === 0, "hanya penilaian (tanpa saran) cukup untuk dikirim");
check(Object.keys(feedbackErrors({ ...emptyFeedback(), rating: 4, suggestion: "ok" })).length === 0, "saran pendek pun diterima");
check(Boolean(feedbackErrors({ ...emptyFeedback(), rating: 9, suggestion: "cukup panjang" }).rating), "penilaian di luar 1-5 ditolak");
check(Boolean(feedbackErrors({ ...emptyFeedback(), rating: 3, suggestion: "x".repeat(2001) }).suggestion), "saran lebih dari 2000 karakter ditolak");

// Same choice lists as the database CHECK (migration 20261211010000).
const sql = readFileSync(new URL("../supabase/migrations/20261211010000_lms_feedback.sql", import.meta.url), "utf8");
check(FEEDBACK_AREAS.every((a) => sql.includes(`'${a.value}'`)) && FEEDBACK_DEVICES.every((d) => sql.includes(`'${d.value}'`)), "pilihan bagian dan perangkat sama dengan aturan database");

check(/3 saran dalam 24 jam/.test(feedbackErrorText("lms_feedback_limit")), "pesan batas 3 saran per 24 jam");
check(/sudah ditutup/.test(feedbackErrorText("lms_feedback_closed")), "pesan popup sudah dimatikan");
check(/20261211010000/.test(feedbackErrorText("Could not find the function public.lms_feedback_list")) && isFeedbackMigrationMissing("schema cache"), "pesan migrasi belum dijalankan");
check(/tidak berwenang/.test(feedbackErrorText("forbidden")), "pesan bukan pembaca saran");

check(ratingLabel(5) === "5 - Sangat baik" && ratingLabel(1) === "1 - Sangat kurang", "label penilaian");
check(nearestRatingLabel(4.3) === "Baik" && nearestRatingLabel(2.6) === "Cukup" && nearestRatingLabel(5) === "Sangat baik" && nearestRatingLabel(null) === "", "kategori rata-rata: dibulatkan ke skala 1-5 terdekat");
const dist = ratingDistribution([{ rating: 5 }, { rating: 4 }, { rating: 4 }, { rating: 1 }]);
check(dist.map((d) => d.n).join(",") === "1,2,0,0,1" && dist[0].value === 5 && dist[4].label === "Sangat kurang", "sebaran penilaian per skala (5 ke 1)");
check(averageRating([{ rating: 5 }, { rating: 4 }, { rating: 4 }]) === 4.3 && averageRating([]) === null, "rata-rata satu desimal");

const csv = feedbackCsv([{
  id: "1", createdAt: "2026-12-11T03:05:00Z", rating: 2, problemArea: "video", problem: "=HYPERLINK(\"http://x\")",
  suggestion: "Tambah, \"kualitas\" video", device: "laptop", moduleId: null, moduleTitle: "English Test", name: "Sari", email: "sari@example.test",
}], "2026-12-11T04:00:00Z");
check(csv.startsWith("﻿") && csv.includes("\r\n"), "CSV untuk Excel (BOM UTF-8, CRLF)");
check(csv.includes("Sari,sari@example.test,English Test,2 - Kurang,Video pembelajaran"), "CSV memuat nama, email, modul, penilaian, bagian");
check(csv.includes("'=HYPERLINK") && !/,=HYPERLINK/.test(csv), "isian peserta yang berbentuk rumus Excel dinetralkan");
check(csv.includes('"Tambah, ""kualitas"" video"'), "koma dan tanda kutip di saran aman");
check(csv.includes("11/12/2026 10.05"), "waktu dalam WIB");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

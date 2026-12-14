// Unit test: src/lib/governance/operator-dashboard.ts (Dashboard Operator, kurikulum 3.4
// hari 4, CATATAN 2ea). Run: npm run test:operator-dashboard
import {
  buildFollowUps, buildQueues, mayNeedFollowUp, missingAttendance, operatorCsvLines, QUEUE_ORDER,
} from "../src/lib/governance/operator-dashboard.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const NOW = Date.parse("2026-12-14T09:00:00+07:00");
const ago = (days, h = 0) => new Date(NOW - days * 86_400_000 - h * 3_600_000).toISOString();

console.log("== antrean");
const q = buildQueues([
  { key: "payments", since: [ago(0, 3), ago(3), ago(5)] },
  { key: "enrolmentRevisions", since: [ago(3), ago(8)] },
  { key: "trainingNeeds", since: [] },
], NOW);
const by = Object.fromEntries(q.map((x) => [x.key, x]));
check(q.length === QUEUE_ORDER.length && q.map((x) => x.key).join() === QUEUE_ORDER.join(), "semua antrean tampil dalam urutan tetap, termasuk yang kosong");
check(by.payments.count === 3 && by.payments.late === 2 && by.payments.oldestDays === 5, "bukti bayar: 3 menunggu, 2 lewat 2 hari, terlama 5 hari");
check(by.enrolmentRevisions.late === 1, "perbaikan pendaftaran dianggap terlambat setelah 7 hari (bukan 2)");
check(by.trainingNeeds.count === 0 && by.trainingNeeds.oldestDays === null, "antrean kosong: 0 dan tanpa umur");
check(by.payments.owner === "Operator" && by.enrolments.owner === "Approver/Admin" && by.enrolmentRevisions.owner === "Peserta", "setiap antrean menyebut siapa yang bertindak");

console.log("== kehadiran");
const att = missingAttendance([
  { id: "s1", offeringCode: "A", offeringTitle: "Prog A", title: "Sesi 1", startsAt: ago(2), recorded: 3, enrolled: 5 },
  { id: "s2", offeringCode: "A", offeringTitle: "Prog A", title: "Sesi 2", startsAt: ago(1), recorded: 5, enrolled: 5 },
  { id: "s3", offeringCode: "A", offeringTitle: "Prog A", title: "Sesi besok", startsAt: new Date(NOW + 86_400_000).toISOString(), recorded: 0, enrolled: 5 },
  { id: "s4", offeringCode: "B", offeringTitle: "Prog B", title: "Sesi lama", startsAt: ago(40), recorded: 0, enrolled: 4 },
  { id: "s5", offeringCode: "C", offeringTitle: "Prog C", title: "Tanpa peserta", startsAt: ago(3), recorded: 0, enrolled: 0 },
], NOW);
check(att.length === 1 && att[0].id === "s1" && att[0].missing === 2 && att[0].daysAgo === 2,
  "hanya sesi yang sudah lewat, dalam 30 hari, punya peserta, dan belum lengkap (s1: 2 belum dicatat)");

console.log("== tindak lanjut peserta");
const base = { userId: "u", offeringCode: "A", offeringTitle: "Prog A", closesOn: null, completionStatus: "in_progress", reviewStatus: null, reviewNote: null, reviewDecidedAt: null };
const f = buildFollowUps([
  { ...base, enrolmentId: "e1", enrolledAt: ago(5), lastActivityAt: null },                     // not started 5 days
  { ...base, enrolmentId: "e2", enrolledAt: ago(2), lastActivityAt: null },                     // too early (2 < 3)
  { ...base, enrolmentId: "e3", enrolledAt: ago(30), lastActivityAt: ago(10) },                 // inactive 10 days
  { ...base, enrolmentId: "e4", enrolledAt: ago(30), lastActivityAt: ago(6) },                  // active enough (6 < 7)
  { ...base, enrolmentId: "e5", enrolledAt: ago(30), lastActivityAt: ago(20), completionStatus: "completed" }, // finished
  { ...base, enrolmentId: "e6", enrolledAt: ago(30), lastActivityAt: ago(20), reviewStatus: "pending_review" }, // waiting approval
  { ...base, enrolmentId: "e7", enrolledAt: ago(30), lastActivityAt: ago(20), closesOn: "2026-12-01" },       // class closed
  { ...base, enrolmentId: "e8", enrolledAt: ago(30), lastActivityAt: ago(1), reviewStatus: "remedial", reviewNote: "Kehadiran kurang", reviewDecidedAt: ago(4), closesOn: "2026-12-01" },
], NOW);
const ids = f.map((x) => `${x.enrolmentId}:${x.reason}`).join(",");
check(ids === "e8:remedial,e1:not_started,e3:inactive", `remedial dulu, lalu belum mulai, lalu tidak aktif (${ids})`);
check(f[0].days === 4 && f[0].note === "Kehadiran kurang", "remedial tetap tampil walau kelas ditutup, dengan catatan dan umur keputusan");
check(f.find((x) => x.enrolmentId === "e1").days === 5 && f.find((x) => x.enrolmentId === "e3").days === 10, "jumlah hari sejak terdaftar / aktivitas terakhir");
// 2eb: the server reads learning activity only for enrolments that can still need a follow-up.
const may = (o) => mayNeedFollowUp({ ...base, enrolmentId: "x", enrolledAt: ago(30), ...o }, NOW);
check(may({}) && !may({ completionStatus: "completed" }) && !may({ reviewStatus: "pending_review" }) && !may({ closesOn: "2026-12-01" }),
  "aktivitas hanya dibaca untuk peserta yang masih belajar (bukan selesai, menunggu persetujuan, atau kelas ditutup)");
check(may({ completionStatus: "completed", reviewStatus: "remedial", closesOn: "2026-12-01" }), "remedial tetap dibaca walau pendaftaran selesai dan kelas ditutup");

console.log("== CSV");
const lines = operatorCsvLines({ queues: q, attendance: att, followUps: f.map((x) => ({ ...x, name: "Sari", email: "sari@example.test" })) }, "14/12/2026 09.00");
check(lines[0][0] === "Dashboard Operator BARUNA" && lines.some((l) => l[0] === "Bukti bayar menunggu verifikasi" && l[2] === 3 && l[3] === 2), "CSV memuat antrean dengan jumlah dan terlambat");
check(lines.some((l) => l[2] === "Sesi 1" && l[6] === 2), "CSV memuat sesi yang belum dicatat");
check(lines.some((l) => l[0] === "Sari" && l[4] === "Diminta remedial" && l[7] === "Kehadiran kurang"), "CSV memuat peserta yang perlu ditindaklanjuti");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

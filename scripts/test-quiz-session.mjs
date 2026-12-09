// Unit test: src/lib/learning/quiz-session.ts (sesi kuis akhir: batas waktu, sisa waktu,
// jawaban yang dinilai). Run: npm run test:quiz-session
import {
  answersForGrading,
  answersToArray,
  attemptsLeft,
  formatWib,
  isoToWibInput,
  normalizeQuizSchedule,
  normalizeQuizStatus,
  scheduleState,
  wibInputToIso,
  parseQuizMaxAttempts,
  parseShowReview,
  quizMaxAttemptsError,
  clockSkewMs,
  formatCountdown,
  normalizeQuizSession,
  parseQuizTimeLimit,
  quizTimeLimitError,
  remainingSeconds,
} from "../src/lib/learning/quiz-session.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("Batas waktu dari trainer (sama dengan aturan database 1-300)");
check(parseQuizTimeLimit(60) === 60, "60 -> 60");
check(parseQuizTimeLimit("45") === 45, '"45" -> 45');
check(parseQuizTimeLimit(0) === null, "0 -> tanpa batas");
check(parseQuizTimeLimit(301) === null, "301 -> tanpa batas (di luar 1-300)");
check(parseQuizTimeLimit(12.5) === null, "12.5 -> tanpa batas (bukan bilangan bulat)");
check(parseQuizTimeLimit("-5") === null && parseQuizTimeLimit(null) === null && parseQuizTimeLimit("abc") === null, "negatif, null, teks -> tanpa batas");
check(quizTimeLimitError(0, true) === undefined && quizTimeLimitError(300, true) === undefined, "isian 0 dan 300 sah");
check(Boolean(quizTimeLimitError(301, true)) && Boolean(quizTimeLimitError(2.5, false)) && Boolean(quizTimeLimitError(-1, true)), "isian 301, 2.5, -1 ditolak");

console.log("Sisa waktu memakai jam server");
const deadline = "2026-12-09T10:30:00.000Z";
const serverNow = "2026-12-09T10:00:00.000Z";
// Laptop peserta 3 menit lebih cepat dari server.
const received = Date.parse(serverNow) + 180_000;
const skew = clockSkewMs(serverNow, received);
check(skew === 180_000, "selisih jam laptop terukur (3 menit)");
check(remainingSeconds(deadline, skew, received) === 1800, "sisa 30 menit walau jam laptop salah 3 menit");
check(remainingSeconds(deadline, skew, received + 1_799_500) === 1, "0,5 detik sebelum habis -> 1 (dibulatkan ke atas)");
check(remainingSeconds(deadline, skew, received + 1_900_000) === 0, "lewat tenggat -> 0, tidak negatif");
check(remainingSeconds(null, 0, Date.now()) === null, "tanpa batas -> null");
check(formatCountdown(1800) === "30:00" && formatCountdown(65) === "01:05" && formatCountdown(3725) === "1:02:05", "format mm:ss dan j:mm:ss");

console.log("Membaca sesi dari database");
const s = normalizeQuizSession({
  id: "s1", questionCount: 3, timeLimitMinutes: 30, startedAt: serverNow, deadlineAt: deadline, serverNow,
  answers: { 0: 2, 2: 1, 7: 0, x: 1, 1: -1 }, currentIndex: 9,
});
check(s !== null && eq(s.answers, { 0: 2, 2: 1 }), "jawaban di luar jumlah soal / rusak dibuang");
check(s?.currentIndex === 2, "posisi soal dibatasi ke soal terakhir");
check(normalizeQuizSession(null) === null && normalizeQuizSession({ id: "x" }) === null, "data kosong/rusak -> null");
check(eq(answersToArray({ 0: 2, 2: 1 }, 4), [2, null, 1, null]), "jawaban -> larik per soal");

console.log("Jawaban yang dinilai server");
const stored = { 0: 1, 1: 1, 2: 1 };
check(eq(answersForGrading([0, 0, 0], stored, 3, { timeUp: false, late: false }), [0, 0, 0]), "tepat waktu: kiriman browser");
check(eq(answersForGrading([0, null, null], stored, 3, { timeUp: true, late: false }), [0, 1, 1]), "waktu habis: soal kosong diisi dari yang tersimpan");
check(eq(answersForGrading([3, 3, 3], stored, 3, { timeUp: true, late: true }), [1, 1, 1]), "terlambat >60 dtk: kiriman browser diabaikan");
check(eq(answersForGrading([0], {}, 3, { timeUp: true, late: false }), [0, null, null]), "waktu habis tanpa simpanan: kosong tetap kosong (dinilai salah)");

console.log("Batas percobaan dan pembahasan (sama dengan aturan database 1-10)");
check(parseQuizMaxAttempts(1) === 1 && parseQuizMaxAttempts("3") === 3 && parseQuizMaxAttempts(10) === 10, "1, \"3\", 10 sah");
check(parseQuizMaxAttempts(0) === null && parseQuizMaxAttempts(11) === null && parseQuizMaxAttempts(1.5) === null && parseQuizMaxAttempts(null) === null, "0, 11, 1.5, null -> tanpa batas");
check(quizMaxAttemptsError(0, true) === undefined && Boolean(quizMaxAttemptsError(11, true)) && Boolean(quizMaxAttemptsError(-1, false)), "isian trainer 0 sah, 11 dan -1 ditolak");
check(parseShowReview(undefined) === true && parseShowReview(true) === true && parseShowReview(false) === false && parseShowReview("false") === false, "pembahasan: bawaan tampil, false menyembunyikan");
const st = normalizeQuizStatus({ attemptsUsed: 1, maxAttempts: 1, passed: false, session: null });
check(st.attemptsUsed === 1 && st.maxAttempts === 1 && st.session === null && attemptsLeft(st) === 0, "status: 1 dari 1 terpakai -> sisa 0");
check(attemptsLeft(normalizeQuizStatus({ attemptsUsed: 4 })) === null, "tanpa batas -> sisa null");
check(normalizeQuizStatus(null).attemptsUsed === 0, "status kosong -> 0 percobaan");

console.log("Jadwal buka-tutup (WIB)");
check(wibInputToIso("2026-12-10T09:00") === "2026-12-10T02:00:00.000Z", "isian 10 Des 09.00 WIB -> 02.00 UTC");
check(isoToWibInput("2026-12-10T02:00:00.000Z") === "2026-12-10T09:00", "02.00 UTC -> isian 09.00 WIB (bolak-balik)");
check(wibInputToIso("10/12/2026 09:00") === null && isoToWibInput(null) === "", "isian rusak / kosong ditolak");
check(formatWib("2026-12-10T02:00:00Z").endsWith("09.00 WIB"), `label WIB: "${formatWib("2026-12-10T02:00:00Z")}"`);
const sch = { opensAt: "2026-12-10T02:00:00Z", closesAt: "2026-12-10T03:30:00Z" };
check(scheduleState(sch, Date.parse("2026-12-10T01:59:59Z")) === "before", "sedetik sebelum jam buka -> belum dibuka");
check(scheduleState(sch, Date.parse("2026-12-10T02:00:00Z")) === "open", "tepat jam buka -> dibuka");
check(scheduleState(sch, Date.parse("2026-12-10T03:30:00Z")) === "closed", "tepat jam tutup -> ditutup");
check(scheduleState(null, Date.now()) === "none" && scheduleState({ opensAt: null, closesAt: sch.closesAt }, Date.parse("2026-12-09T00:00:00Z")) === "open", "tanpa jadwal / hanya jam tutup");
check(normalizeQuizSchedule({ opensAt: null, closesAt: null }) === null && normalizeQuizSchedule({ opensAt: "x", closesAt: sch.closesAt })?.opensAt === null, "jadwal kosong -> null, tanggal rusak dibuang");
check(normalizeQuizStatus({ schedule: sch, serverNow: "2026-12-10T01:00:00Z" }).schedule?.closesAt === sch.closesAt, "status membawa jadwal");

console.log(`\n${passed} lulus, ${failed} gagal`);
if (failed) process.exit(1);

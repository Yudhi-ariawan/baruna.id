// Live test: sesi kuis akhir modul (migrasi 20261209010000) lewat aplikasi yang berjalan
// (npm run dev, atau CONSOLE_TEST_URL). Membuat modul tayang sementara (5 soal, batas
// 30 menit) dan peserta sementara yang pendaftarannya disetujui, lalu menghapus semuanya.
// Lewatnya waktu disimulasikan dengan memundurkan deadline_at lewat service role.
// Run: npm run test:quiz-session-live
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const users = [];
let moduleId = null, passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const LEARN = "/src/lib/learning/learning.functions.ts";
const SESSION = "/src/lib/learning/quiz-session.functions.ts";
const SCORES = "/src/lib/admin/quiz-scores.functions.ts";
const SCHEDULE = "/src/lib/admin/quiz-schedule.functions.ts";
const FINALIZE = "/src/lib/admin/quiz-finalize.functions.ts";
const fnId = (file, exp) => Buffer.from(JSON.stringify({ file: `${file}?tss-serverfn-split`, export: `${exp}_createServerFn_handler` })).toString("base64url");
const decode = (t) => {
  try {
    const v = fromCrossJSON(JSON.parse(t), { refs: new Map(), plugins: [] });
    return v?.result !== undefined ? { data: v.result } : { error: String(v?.error?.message ?? t.slice(0, 200)) };
  } catch {
    const m = t.match(/"message":\{"t":1,"s":"((?:[^"\\]|\\.)*)"\}/);
    return { error: m ? JSON.parse(`"${m[1]}"`) : t.slice(0, 200) };
  }
};
async function get(p, file, exp, data) {
  const payload = JSON.stringify(await toJSONAsync({ data }));
  const res = await fetch(`${APP}/_serverFn/${fnId(file, exp)}?payload=${encodeURIComponent(payload)}`,
    { headers: { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` } });
  return decode(await res.text());
}
async function post(p, file, exp, data) {
  const res = await fetch(`${APP}/_serverFn/${fnId(file, exp)}`, {
    method: "POST",
    headers: { "x-tsr-serverFn": "true", accept: "application/json", "content-type": "application/json", authorization: `Bearer ${p.token}` },
    body: JSON.stringify(await toJSONAsync({ data })),
  });
  return decode(await res.text());
}
async function persona(label, role) {
  const email = `tdd-quizsess-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  users.push(u.user.id);
  if (role) {
    const { data: r } = await svc.from("rbac_roles").select("id").eq("code", role).single();
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: r.id, is_primary: false, status: "active", reason: "tdd_quiz_session_test" });
    if (e) throw new Error(`rbac_user_roles: ${e.message}`);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  const db = createClient(URL_, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${s.session.access_token}` } } });
  return { id: u.user.id, email, token: s.session.access_token, db };
}

const QUIZ = [
  { id: 1, question: "Front part of a ship?", options: ["Stern", "Bow", "Hull", "Deck"], correctAnswer: 1 },
  { id: 2, question: "Back part of a ship?", options: ["Bow", "Mast", "Stern", "Keel"], correctAnswer: 2 },
  { id: 3, question: "Left side of a ship?", options: ["Port", "Starboard", "Aft", "Bridge"], correctAnswer: 0 },
  { id: 4, question: "Another word for ship?", options: ["Net", "Wave", "Island", "Vessel"], correctAnswer: 3 },
  { id: 5, question: "A mangrove is a ...?", options: ["Fish", "Coastal tree", "Engine", "Tool"], correctAnswer: 1 },
];
const KEY_TEXT = Object.fromEntries(QUIZ.map((q) => [q.id, q.options[q.correctAnswer]]));
const openRows = async (uid) =>
  (await svc.from("module_quiz_sessions").select("id").eq("user_id", uid).eq("module_id", moduleId).eq("status", "open")).data ?? [];
const shiftDeadline = async (uid, seconds) => {
  const at = new Date(Date.now() + seconds * 1000).toISOString();
  const r = await svc.from("module_quiz_sessions").update({ deadline_at: at }).eq("user_id", uid).eq("module_id", moduleId).eq("status", "open");
  if (r.error) throw new Error(`shift: ${r.error.message}`);
};

await fetch(APP + LEARN); // dev mode registers the server functions once the module is loaded
await fetch(APP + SESSION);
try {
  const author = await persona("author");
  const a = await persona("a");
  const b = await persona("b");
  const outsider = await persona("x");
  const { data: mod, error } = await svc.from("module_registry").insert({
    source_type: "external_submission", created_by: author.id, original_contributor_id: author.id,
    title: `TDD Sesi Kuis ${stamp}`, summary: "uji", estimated_learning_hours: 1, language: "English",
    verification_status: "governance_verified", visibility: "public", current_status: "published",
    publication_date: new Date().toISOString(),
    assessment_approach: { method: "Kuis", passing_score: 70, time_limit_minutes: 30 },
    metadata: { quiz_questions: QUIZ },
  }).select("id").single();
  if (error) throw new Error(`module_registry: ${error.message}`);
  moduleId = mod.id;
  for (const p of [a, b]) {
    const r = await svc.from("course_enrollment_applications").insert({ user_id: p.id, course_id: moduleId, course_title: "TDD Sesi Kuis", status: "approved", applicant_email: p.email, applicant_name: `TDD ${p.email.split("-")[2]}` });
    if (r.error) throw new Error(`course_enrollment_applications: ${r.error.message}`);
  }
  const content = await get(a, LEARN, "getEnrolledModuleContent", { moduleId });
  if (content.error) throw new Error(content.error);
  const qa = content.data.quizQuestions;
  const perfect = qa.map((q) => q.options.indexOf(KEY_TEXT[q.id]));
  check(content.data.quizTimeLimitMinutes === 30, "ruang belajar menerima batas waktu 30 menit");

  console.log("Mulai dan lanjutkan");
  const g0 = await post(a, SESSION, "getModuleQuizStatus", { moduleId });
  check(!g0.error && g0.data.session === null && g0.data.attemptsUsed === 0 && g0.data.maxAttempts === null,
    "belum mulai: tidak ada sesi (waktu belum berjalan), 0 percobaan, tanpa batas");
  const noSession = await post(a, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfect, orderVersion: "u1" });
  check(Boolean(noSession.error), `kuis berbatas waktu tanpa sesi ditolak ("${noSession.error?.slice(0, 60)}…")`);
  const starts = await Promise.all([1, 2, 3].map(() => post(a, SESSION, "startModuleQuizSession", { moduleId })));
  const ids = new Set(starts.map((s) => s.data?.id));
  check(starts.every((s) => !s.error) && ids.size === 1, "tiga klik Mulai bersamaan -> satu sesi yang sama");
  check((await openRows(a.id)).length === 1, "database: tepat satu sesi terbuka");
  const s1 = starts[0].data;
  const mins = (Date.parse(s1.deadlineAt) - Date.parse(s1.startedAt)) / 60000;
  check(s1.questionCount === 5 && Math.abs(mins - 30) < 0.01, `sesi 5 soal, tenggat = mulai + ${mins} menit`);

  await post(a, SESSION, "saveModuleQuizAnswer", { moduleId, index: 0, choice: perfect[0], currentIndex: 0 });
  await post(a, SESSION, "saveModuleQuizAnswer", { moduleId, index: 2, choice: perfect[2], currentIndex: 3 });
  const sv = await post(a, SESSION, "saveModuleQuizAnswer", { moduleId, index: null, choice: null, currentIndex: 4 });
  check(sv.data?.saved === true, "jawaban dan posisi soal tersimpan");
  const resumedStatus = await post(a, SESSION, "getModuleQuizStatus", { moduleId });
  const resumed = { data: resumedStatus.data?.session };
  check(resumed.data?.id === s1.id && resumed.data.answers["0"] === perfect[0] && resumed.data.answers["2"] === perfect[2] && resumed.data.currentIndex === 4,
    "muat ulang: sesi, jawaban, dan soal terakhir kembali (tidak mulai dari awal)");
  const again = await post(a, SESSION, "startModuleQuizSession", { moduleId });
  check(again.data?.id === s1.id && again.data.deadlineAt === s1.deadlineAt, "Mulai lagi setelah refresh: tenggat tidak berulang");
  const bad = await post(a, SESSION, "saveModuleQuizAnswer", { moduleId, index: 9, choice: 0, currentIndex: 0 });
  check(Boolean(bad.error), "jawaban untuk soal yang tidak ada ditolak");

  console.log("Kirim");
  const partial = await post(a, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: [perfect[0], null, perfect[2], null, null], orderVersion: "u1", session: true });
  check(Boolean(partial.error) && /Jawab semua/.test(partial.error), "belum semua dijawab (waktu masih ada) ditolak");
  check((await openRows(a.id)).length === 1, "sesi dibuka kembali setelah penolakan (jawaban tidak hilang)");
  const [d1, d2] = await Promise.all([
    post(a, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfect, orderVersion: "u1", session: true }),
    post(a, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfect, orderVersion: "u1", session: true }),
  ]);
  const ok = [d1, d2].filter((d) => !d.error);
  check(ok.length === 1 && ok[0].data.score === 100, "kirim ganda bersamaan: tepat satu dinilai (100)");
  const { count: attemptsA } = await svc.from("module_quiz_attempts").select("id", { count: "exact", head: true }).eq("user_id", a.id).eq("module_code", moduleId);
  check(attemptsA === 1, `database: ${attemptsA} percobaan tercatat untuk peserta A`);
  check((await openRows(a.id)).length === 0, "sesi A tertutup setelah dinilai");

  console.log("Waktu habis");
  // B sees its own order (questions shuffled per participant).
  const contentB = await get(b, LEARN, "getEnrolledModuleContent", { moduleId });
  if (contentB.error) throw new Error(contentB.error);
  const perfectB = contentB.data.quizQuestions.map((q) => q.options.indexOf(KEY_TEXT[q.id]));
  await post(b, SESSION, "startModuleQuizSession", { moduleId });
  await post(b, SESSION, "saveModuleQuizAnswer", { moduleId, index: 0, choice: perfectB[0], currentIndex: 0 });
  await post(b, SESSION, "saveModuleQuizAnswer", { moduleId, index: 1, choice: perfectB[1], currentIndex: 1 });
  await post(b, SESSION, "saveModuleQuizAnswer", { moduleId, index: 2, choice: perfectB[2], currentIndex: 2 });
  await shiftDeadline(b.id, -10);
  const lateSave = await post(b, SESSION, "saveModuleQuizAnswer", { moduleId, index: 3, choice: perfectB[3], currentIndex: 3 });
  check(lateSave.data?.saved === false && lateSave.data.reason === "time_up", "jawaban sesudah tenggat ditolak (time_up)");
  const tu = await post(b, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: [perfectB[0], perfectB[1], perfectB[2], null, null], orderVersion: "u1", session: true });
  check(!tu.error && tu.data.score === 60, `kirim otomatis saat waktu habis: soal kosong dinilai salah (nilai ${tu.data?.score})`);

  await post(b, SESSION, "startModuleQuizSession", { moduleId });
  await post(b, SESSION, "saveModuleQuizAnswer", { moduleId, index: 0, choice: perfectB[0], currentIndex: 0 });
  await shiftDeadline(b.id, -120);
  const late = await post(b, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfectB, orderVersion: "u1", session: true });
  check(!late.error && late.data.score === 20, `terlambat 2 menit: dinilai dari jawaban tersimpan saja, bukan kiriman browser (nilai ${late.data?.score})`);

  console.log("Hak akses dan RLS");
  const deny = await post(outsider, SESSION, "startModuleQuizSession", { moduleId });
  check(Boolean(deny.error) && (await openRows(outsider.id)).length === 0, "bukan peserta modul: tidak bisa memulai");
  await post(b, SESSION, "startModuleQuizSession", { moduleId });
  const mine = await a.db.from("module_quiz_sessions").select("user_id").eq("module_id", moduleId);
  check(!mine.error && mine.data.every((r) => r.user_id === a.id), "peserta A hanya membaca sesinya sendiri");
  const write = await a.db.from("module_quiz_sessions").update({ deadline_at: new Date(Date.now() + 864e5).toISOString() }).eq("user_id", a.id).select("id");
  check(Boolean(write.error) || (write.data ?? []).length === 0, "peserta tidak bisa mengubah tenggat sendiri");

  console.log("Modul tanpa batas waktu");
  await svc.from("module_registry").update({ assessment_approach: { method: "Kuis", passing_score: 70 } }).eq("id", moduleId);
  const nb = await post(b, SESSION, "startModuleQuizSession", { moduleId });
  check(!nb.error && nb.data.deadlineAt === null && nb.data.timeLimitMinutes === null, "batas waktu dihapus trainer: sesi lama ditinggalkan, sesi baru tanpa tenggat");
  const legacy = await post(b, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: QUIZ.map((q) => q.correctAnswer) });
  check(!legacy.error && legacy.data.score === 100, "tab lama (tanpa sesi, tanpa versi urutan) tetap dinilai bila tanpa batas waktu");

  console.log("Batas percobaan dan pembahasan (migrasi 20261209020000)");
  const c = await persona("c");
  const d = await persona("d");
  for (const p of [c, d]) {
    const r = await svc.from("course_enrollment_applications").insert({ user_id: p.id, course_id: moduleId, course_title: "TDD Sesi Kuis", status: "approved", applicant_email: p.email, applicant_name: `TDD ${p.email.split("-")[2]}` });
    if (r.error) throw new Error(`course_enrollment_applications: ${r.error.message}`);
  }
  await svc.from("module_registry").update({ assessment_approach: { method: "Kuis", passing_score: 70, max_attempts: 1, show_review: false } }).eq("id", moduleId);
  const orderOf = async (p) => (await get(p, LEARN, "getEnrolledModuleContent", { moduleId })).data.quizQuestions.map((q) => q.options.indexOf(KEY_TEXT[q.id]));
  const perfectC = await orderOf(c), perfectD = await orderOf(d);
  const st0 = await post(c, SESSION, "getModuleQuizStatus", { moduleId });
  check(st0.data?.maxAttempts === 1 && st0.data.attemptsUsed === 0, "peserta melihat batas 1 percobaan, 0 terpakai");
  await post(c, SESSION, "startModuleQuizSession", { moduleId });
  const wrong = perfectC.map((x) => (x + 1) % 4);
  const gc = await post(c, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: wrong, orderVersion: "u1", session: true });
  check(!gc.error && gc.data.score === 0 && gc.data.record.attemptsLeft === 0, "percobaan pertama gagal: sisa kesempatan 0");
  const st1 = await post(c, SESSION, "getModuleQuizStatus", { moduleId });
  check(st1.data?.attemptsUsed === 1 && st1.data.session === null, "status: 1 dari 1 terpakai, tidak ada sesi untuk dilanjutkan");
  check(st1.data?.scores?.last === 0 && st1.data.scores.best === 0 && st0.data?.scores === null,
    "nilai sendiri tetap terbaca setelah muat ulang (kesempatan habis), kosong sebelum mengerjakan");
  const again2 = await post(c, SESSION, "startModuleQuizSession", { moduleId });
  check(Boolean(again2.error) && /habis/.test(again2.error) && (await openRows(c.id)).length === 0, `kesempatan habis: tidak bisa memulai lagi ("${again2.error}")`);
  const sneak = await post(c, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfectC, orderVersion: "u1" });
  check(Boolean(sneak.error) && /habis/.test(sneak.error), "tab lama tanpa sesi juga ditolak (batas dijaga database)");
  await post(d, SESSION, "startModuleQuizSession", { moduleId });
  const gd = await post(d, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfectD, orderVersion: "u1", session: true });
  check(!gd.error && gd.data.passed && gd.data.results === null, "lulus, tetapi pembahasan disembunyikan trainer (kunci tidak dikirim)");

  console.log("Unduh nilai (CSV) dari Konsol");
  const admin = await persona("admin", "admin");
  await fetch(APP + SCORES);
  const ex = await post(admin, SCORES, "exportModuleQuizScores", { courseId: moduleId });
  if (ex.error) throw new Error(`export: ${ex.error}`);
  const rowsBy = Object.fromEntries(ex.data.rows.map((r) => [r.email.split("-")[2], r]));
  check(ex.data.rows.length === 4, `4 peserta disetujui masuk daftar (${ex.data.rows.length})`);
  check(rowsBy.a?.firstScore === 100 && rowsBy.a.attempts === 1 && rowsBy.a.passed, "peserta A: 1 percobaan, nilai pertama 100, lulus");
  check(rowsBy.b?.attempts >= 3 && rowsBy.b.firstScore === 60 && rowsBy.b.bestScore === 100, `peserta B: ${rowsBy.b?.attempts} percobaan, pertama 60, terbaik 100`);
  check(rowsBy.c?.firstScore === 0 && !rowsBy.c.passed, "peserta C: nilai 0, belum lulus");
  check(typeof rowsBy.a?.firstDurationMinutes === "number", `lama pengerjaan dari sesi kuis terisi (${rowsBy.a?.firstDurationMinutes} menit)`);
  const denied = await post(a, SCORES, "exportModuleQuizScores", { courseId: moduleId });
  check(Boolean(denied.error) && /Akses ditolak/.test(denied.error), "peserta biasa tidak bisa mengunduh nilai");

  console.log("Jadwal buka-tutup (migrasi 20261209030000)");
  await fetch(APP + SCHEDULE);
  await svc.from("module_registry").update({ assessment_approach: { method: "Kuis", passing_score: 70, time_limit_minutes: 30 } }).eq("id", moduleId);
  const e = await persona("e");
  const f = await persona("f");
  for (const p of [e, f]) {
    const r = await svc.from("course_enrollment_applications").insert({ user_id: p.id, course_id: moduleId, course_title: "TDD Sesi Kuis", status: "approved", applicant_email: p.email, applicant_name: `TDD ${p.email.split("-")[2]}` });
    if (r.error) throw new Error(`course_enrollment_applications: ${r.error.message}`);
  }
  const iso = (sec) => new Date(Date.now() + sec * 1000).toISOString();
  const setSch = (who, opensAt, closesAt) => post(who, SCHEDULE, "setModuleQuizSchedule", { courseId: moduleId, opensAt, closesAt });
  const notStaff = await setSch(e, iso(3600), null);
  check(Boolean(notStaff.error) && /Akses ditolak/.test(notStaff.error), "peserta tidak bisa mengatur jadwal");
  const badOrder = await setSch(admin, iso(3600), iso(60));
  check(Boolean(badOrder.error), "jam tutup sebelum jam buka ditolak");
  const sch1 = await setSch(admin, iso(3600), iso(7200));
  check(!sch1.error && Boolean(sch1.data?.opensAt), "admin menyimpan jadwal (buka 1 jam lagi)");
  const stE = await post(e, SESSION, "getModuleQuizStatus", { moduleId });
  check(stE.data?.schedule?.opensAt && Date.parse(stE.data.schedule.opensAt) === Date.parse(sch1.data.opensAt) && typeof stE.data.serverNow === "string",
    "peserta melihat jadwal dan jam server");
  const early = await post(e, SESSION, "startModuleQuizSession", { moduleId });
  check(Boolean(early.error) && /belum dibuka/.test(early.error), `sebelum jam buka: tidak bisa mulai ("${early.error}")`);

  const closeAt = iso(600);
  await setSch(admin, iso(-60), closeAt);
  const se = await post(e, SESSION, "startModuleQuizSession", { moduleId });
  check(!se.error && Math.abs(Date.parse(se.data.deadlineAt) - Date.parse(closeAt)) < 1000,
    "mulai 10 menit sebelum tutup (batas 30 menit): tenggat = jam tutup");
  const contentE = await get(e, LEARN, "getEnrolledModuleContent", { moduleId });
  const perfectE = contentE.data.quizQuestions.map((q) => q.options.indexOf(KEY_TEXT[q.id]));
  await post(e, SESSION, "saveModuleQuizAnswer", { moduleId, index: 0, choice: perfectE[0], currentIndex: 0 });
  await setSch(admin, iso(-60), iso(-10)); // admin menutup lebih awal
  const afterClose = await post(e, SESSION, "saveModuleQuizAnswer", { moduleId, index: 1, choice: perfectE[1], currentIndex: 1 });
  check(afterClose.data?.saved === false && afterClose.data.reason === "time_up", "jam tutup dimajukan admin: sesi berjalan ikut berakhir");
  const ge = await post(e, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: [perfectE[0], null, null, null, null], orderVersion: "u1", session: true });
  check(!ge.error && ge.data.score === 20, `kirim otomatis di jam tutup diterima (nilai ${ge.data?.score})`);
  const lateStart = await post(f, SESSION, "startModuleQuizSession", { moduleId });
  check(Boolean(lateStart.error) && /ditutup/.test(lateStart.error), `sesudah jam tutup: tidak bisa mulai ("${lateStart.error}")`);
  const contentF = await get(f, LEARN, "getEnrolledModuleContent", { moduleId });
  const perfectF = contentF.data.quizQuestions.map((q) => q.options.indexOf(KEY_TEXT[q.id]));
  await svc.from("module_registry").update({ assessment_approach: { method: "Kuis", passing_score: 70 } }).eq("id", moduleId);
  const sneakF = await post(f, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfectF, orderVersion: "u1" });
  check(Boolean(sneakF.error), "modul berjadwal tanpa batas waktu: tab lama tanpa sesi tetap ditolak");
  const cleared = await setSch(admin, null, null);
  const stF = await post(f, SESSION, "getModuleQuizStatus", { moduleId });
  check(!cleared.error && cleared.data === null && stF.data?.schedule === null, "jadwal dihapus: kuis bisa dimulai kapan saja lagi");

  console.log("Sesi tertinggal dinilai admin (CATATAN 2dp)");
  await fetch(APP + FINALIZE);
  await svc.from("module_registry").update({ assessment_approach: { method: "Kuis", passing_score: 70, time_limit_minutes: 30 } }).eq("id", moduleId);
  const g = await persona("g");
  const h = await persona("h");
  for (const p of [g, h]) {
    const r = await svc.from("course_enrollment_applications").insert({ user_id: p.id, course_id: moduleId, course_title: "TDD Sesi Kuis", status: "approved", applicant_email: p.email, applicant_name: `TDD ${p.email.split("-")[2]}` });
    if (r.error) throw new Error(`course_enrollment_applications: ${r.error.message}`);
  }
  const perfectG = await orderOf(g), perfectH = await orderOf(h);
  await post(g, SESSION, "startModuleQuizSession", { moduleId });
  await post(g, SESSION, "saveModuleQuizAnswer", { moduleId, index: 0, choice: perfectG[0], currentIndex: 0 });
  await post(g, SESSION, "saveModuleQuizAnswer", { moduleId, index: 1, choice: perfectG[1], currentIndex: 1 });
  const exG = await post(admin, SCORES, "exportModuleQuizScores", { courseId: moduleId });
  const rowG = exG.data?.rows.find((r) => r.email === g.email);
  check(rowG?.inProgress === true && rowG.attempts === 0, "CSV: peserta yang sudah Mulai tapi belum kirim ditandai sedang mengerjakan");
  const fin0 = await post(admin, FINALIZE, "finalizeExpiredQuizSessions", { moduleId });
  check(!fin0.error && fin0.data.graded === 0 && fin0.data.stillRunning >= 1 && (await openRows(g.id)).length === 1,
    "sesi yang masih berjalan tidak disentuh");
  const finDeny = await post(g, FINALIZE, "finalizeExpiredQuizSessions", { moduleId });
  check(Boolean(finDeny.error) && /Akses ditolak/.test(finDeny.error), "peserta tidak bisa menilai sesi");
  await shiftDeadline(g.id, -180); // laptop G mati, tidak kembali
  const fin1 = await post(admin, FINALIZE, "finalizeExpiredQuizSessions", { moduleId });
  const { data: attG } = await svc.from("module_quiz_attempts").select("score").eq("user_id", g.id).eq("module_code", moduleId);
  check(!fin1.error && fin1.data.graded === 1 && (attG ?? []).length === 1 && attG[0].score === 40 && (await openRows(g.id)).length === 0,
    `lewat tenggat: dinilai dari jawaban tersimpan, kosong = salah (nilai ${attG?.[0]?.score})`);
  const fin2 = await post(admin, FINALIZE, "finalizeExpiredQuizSessions", { moduleId });
  check(!fin2.error && fin2.data.graded === 0, "tombol ditekan lagi: tidak menilai dua kali");
  await post(h, SESSION, "startModuleQuizSession", { moduleId });
  await post(h, SESSION, "saveModuleQuizAnswer", { moduleId, index: 0, choice: perfectH[0], currentIndex: 0 });
  await shiftDeadline(h.id, -180);
  await Promise.all([
    post(h, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfectH, orderVersion: "u1", session: true }),
    post(admin, FINALIZE, "finalizeExpiredQuizSessions", { moduleId }),
  ]);
  const { count: attH } = await svc.from("module_quiz_attempts").select("id", { count: "exact", head: true }).eq("user_id", h.id).eq("module_code", moduleId);
  check(attH === 1, `peserta kembali dan admin menilai bersamaan: tepat satu percobaan tercatat (${attH})`);

  console.log("Tambah waktu saat gangguan (migrasi 20261209040000)");
  const i_ = await persona("i");
  const j_ = await persona("j");
  for (const p of [i_, j_]) {
    const r = await svc.from("course_enrollment_applications").insert({ user_id: p.id, course_id: moduleId, course_title: "TDD Sesi Kuis", status: "approved", applicant_email: p.email, applicant_name: `TDD ${p.email.split("-")[2]}` });
    if (r.error) throw new Error(`course_enrollment_applications: ${r.error.message}`);
  }
  const close1 = iso(600);
  await setSch(admin, iso(-60), close1);
  const si = await post(i_, SESSION, "startModuleQuizSession", { moduleId });
  const rawI = (await svc.from("module_quiz_sessions").select("started_at, deadline_at").eq("id", si.data?.id).single()).data;
  check(!si.error && Math.abs(Date.parse(si.data.deadlineAt) - Date.parse(close1)) < 1000
    && Math.abs(Date.parse(rawI.deadline_at) - Date.parse(rawI.started_at) - 30 * 60000) < 1000,
    "tenggat tampil = jam tutup, tetapi sesi hanya menyimpan batas pribadi 30 menit (jam tutup tidak dikunci)");
  const close2 = iso(1200);
  const sch2 = await setSch(admin, iso(-60), close2);
  const stI = await post(i_, SESSION, "getModuleQuizStatus", { moduleId });
  check(Math.abs(Date.parse(stI.data?.session?.deadlineAt) - Date.parse(close2)) < 1000,
    "jam tutup dimundurkan 10 menit: peserta yang sudah mulai ikut mendapat waktu");
  const extDeny = await post(i_, SCHEDULE, "extendModuleQuizTime", { courseId: moduleId, minutes: 15, expectedClosesAt: sch2.data.closesAt });
  check(Boolean(extDeny.error) && /Akses ditolak/.test(extDeny.error), "peserta tidak bisa menambah waktu");
  const stale = await post(admin, SCHEDULE, "extendModuleQuizTime", { courseId: moduleId, minutes: 15, expectedClosesAt: close1 });
  check(Boolean(stale.error) && /baru saja diubah/.test(stale.error), "layar admin yang basi (klik ganda / admin lain) ditolak");

  const sj = await post(j_, SESSION, "startModuleQuizSession", { moduleId });
  const perfectJ = await orderOf(j_);
  await post(j_, SESSION, "saveModuleQuizAnswer", { moduleId, index: 0, choice: perfectJ[0], currentIndex: 0 });
  await svc.from("module_quiz_sessions").update({ deadline_at: new Date(Date.now() - 10_000).toISOString() }).eq("id", sj.data.id);
  const jUp = await post(j_, SESSION, "saveModuleQuizAnswer", { moduleId, index: 1, choice: perfectJ[1], currentIndex: 1 });
  check(jUp.data?.saved === false && jUp.data.reason === "time_up", "peserta J kehabisan waktu (sebelum ditambah)");

  const ext = await post(admin, SCHEDULE, "extendModuleQuizTime", { courseId: moduleId, minutes: 15, expectedClosesAt: sch2.data.closesAt });
  check(!ext.error && ext.data.openSessions === 2 && Math.abs(Date.parse(ext.data.schedule.closesAt) - (Date.parse(close2) + 15 * 60000)) < 1000,
    `tambah 15 menit: 2 sesi berjalan, jam tutup mundur 15 menit (${ext.error ?? "ok"})`);
  const stI2 = await post(i_, SESSION, "getModuleQuizStatus", { moduleId });
  check(Math.abs(Date.parse(stI2.data?.session?.deadlineAt) - (Date.parse(close2) + 15 * 60000)) < 1000, "peserta I melihat tenggat baru (+15 menit)");
  const jBack = await post(j_, SESSION, "saveModuleQuizAnswer", { moduleId, index: 1, choice: perfectJ[1], currentIndex: 1 });
  const stJ = await post(j_, SESSION, "getModuleQuizStatus", { moduleId });
  check(jBack.data?.saved === true && typeof jBack.data.deadlineAt === "string" && stJ.data?.session?.answers["0"] === perfectJ[0],
    "peserta J yang kehabisan waktu bisa lanjut, jawaban sebelumnya tetap ada, dan simpan membawa tenggat baru");

  const perfectI = await orderOf(i_);
  const gi = await post(i_, LEARN, "gradePublishedModuleQuiz", { moduleId, answers: perfectI, orderVersion: "u1", session: true });
  const before = (await svc.from("module_quiz_sessions").select("deadline_at").eq("id", si.data.id).single()).data.deadline_at;
  const ext2 = await post(admin, SCHEDULE, "extendModuleQuizTime", { courseId: moduleId, minutes: 5, expectedClosesAt: ext.data.schedule.closesAt });
  const after = (await svc.from("module_quiz_sessions").select("deadline_at").eq("id", si.data.id).single()).data.deadline_at;
  check(!gi.error && gi.data.score === 100 && !ext2.error && ext2.data.openSessions === 1 && before === after,
    "sesi yang sudah dikirim tidak ikut diubah; hanya yang masih mengerjakan");
  await setSch(admin, null, null);
} catch (err) {
  failed++;
  console.error("  FAIL (error)", err.message);
} finally {
  if (moduleId) {
    await svc.from("module_quiz_sessions").delete().eq("module_id", moduleId);
    await svc.from("module_quiz_schedules").delete().eq("module_id", moduleId);
    await svc.from("course_enrollment_applications").delete().eq("course_id", moduleId);
    await svc.from("module_registry").delete().eq("id", moduleId);
  }
  if (users.length) await svc.from("rbac_user_roles").delete().in("user_id", users);
  for (const id of users) {
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) await svc.auth.admin.deleteUser(id);
  }
  console.log(`  (bersih: modul uji dan ${users.length} akun uji dihapus)`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

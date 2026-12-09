/**
 * Simulasi tes kuis serentak (persiapan tes bahasa Inggris internal, CATATAN 2dq).
 * N peserta (bawaan 30) lewat aplikasi yang berjalan, seperti di ruang belajar:
 *   buka halaman modul (HTML + JS/CSS) -> materi & soal -> status -> Mulai ->
 *   per soal: pilih jawaban + pindah soal (2 simpan) -> Kirim.
 * Sebagian peserta (bawaan 3) "laptop mati" di tengah kuis; setelah tenggat lewat,
 * admin menekan "Nilai sesi tertinggal" lalu mengunduh nilai (CSV).
 * Modul sementara: 10 soal, batas 30 menit, 1 percobaan, pembahasan disembunyikan.
 * Semua data uji (modul, akun, sesi, nilai) dihapus di akhir.
 *
 * Memakai kuota project Supabase di .env, jadi hanya berjalan dengan --yes.
 * Target build produksi:  npm run build; PORT=3100 node .output/server/index.mjs
 * Run: node --env-file=.env scripts/load-test-quiz.mjs --yes --app=http://localhost:3100 [--users=30] [--abandon=3] [--think=1500] [--login-spread=60]
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const opt = (name, def) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=") ?? def;
const USERS = Number(opt("users", 30)), ABANDON = Number(opt("abandon", 3)), THINK = Number(opt("think", 1500));
const LOGIN_SPREAD = Number(opt("login-spread", 60));
const APP = String(opt("app", process.env.CONSOLE_TEST_URL || "http://localhost:3100")).replace(/\/$/, "");
if (!process.argv.includes("--yes")) {
  console.error(`Simulasi memakai kuota project Supabase di .env. Jalankan dengan --yes (peserta=${USERS}, app=${APP}).`);
  process.exit(1);
}
const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const users = [];
let moduleId = null;

// ---------- server function ids: hashed in a production build, base64 JSON in dev
const FILES = {
  LEARN: "src/lib/learning/learning.functions.ts",
  SESSION: "src/lib/learning/quiz-session.functions.ts",
  SCORES: "src/lib/admin/quiz-scores.functions.ts",
  FINALIZE: "src/lib/admin/quiz-finalize.functions.ts",
};
const prodIds = new Map();
const ssr = path.resolve(".output/server/_ssr");
if (existsSync(ssr)) {
  for (const f of readdirSync(ssr).filter((n) => n.endsWith(".mjs"))) {
    const text = readFileSync(path.join(ssr, f), "utf8");
    for (const m of text.matchAll(/id: "([0-9a-f]{64})",\s*name: "(\w+)",\s*filename: "([^"]+)"/g)) prodIds.set(`${m[3]}#${m[2]}`, m[1]);
  }
}
let mode = "dev";
const fnId = (file, exp) =>
  mode === "prod"
    ? prodIds.get(`${file}#${exp}`)
    : Buffer.from(JSON.stringify({ file: `/${file}?tss-serverfn-split`, export: `${exp}_createServerFn_handler` })).toString("base64url");

// ---------- measuring
const stats = {};
let appBytes = 0;
const record = (name, ms, ok, err) => {
  const s = (stats[name] ??= { n: 0, err: 0, ms: [], msgs: {} });
  s.n++; s.ms.push(ms);
  if (!ok) { s.err++; const k = String(err).slice(0, 80); s.msgs[k] = (s.msgs[k] ?? 0) + 1; }
};
const decode = (t) => {
  try {
    const v = fromCrossJSON(JSON.parse(t), { refs: new Map(), plugins: [] });
    return v?.result !== undefined ? { data: v.result } : { error: String(v?.error?.message ?? t.slice(0, 200)) };
  } catch {
    const m = t.match(/"message":\{"t":1,"s":"((?:[^"\\]|\\.)*)"\}/);
    return { error: m ? JSON.parse(`"${m[1]}"`) : t.slice(0, 200) };
  }
};
async function call(label, p, method, file, exp, data) {
  const id = fnId(file, exp);
  if (!id) throw new Error(`id fungsi server ${exp} tidak ditemukan di build`);
  const t0 = performance.now();
  try {
    const headers = { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` };
    const payload = JSON.stringify(await toJSONAsync({ data }));
    const res = method === "GET"
      ? await fetch(`${APP}/_serverFn/${id}?payload=${encodeURIComponent(payload)}`, { headers })
      : await fetch(`${APP}/_serverFn/${id}`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: payload });
    const text = await res.text();
    appBytes += text.length;
    const out = decode(text);
    record(label, performance.now() - t0, !out.error, out.error);
    return out;
  } catch (e) {
    record(label, performance.now() - t0, false, `${e.message} ${e.cause?.code ?? ""}`);
    return { error: e.message };
  }
}
/** The learning page itself plus its scripts and styles (what each laptop downloads from the server). */
async function openPage(p) {
  const t0 = performance.now();
  try {
    const res = await fetch(`${APP}/academy/learn/${moduleId}`, { headers: { cookie: "" } });
    const html = await res.text();
    let bytes = html.length;
    const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]))];
    // A browser opens at most 6 connections to one server (HTTP/1.1), so do the same.
    const queue = [...assets];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let a = queue.shift(); a; a = queue.shift()) bytes += (await (await fetch(APP + a)).arrayBuffer()).byteLength;
    }));
    appBytes += bytes;
    record("buka halaman (HTML+JS+CSS)", performance.now() - t0, res.ok, res.status);
    return bytes;
  } catch (e) {
    record("buka halaman (HTML+JS+CSS)", performance.now() - t0, false, `${e.message} ${e.cause?.code ?? ""}`);
    return 0;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const think = () => sleep(THINK * (0.5 + Math.random()));

// ---------- the 10 questions of the English test (keys: 1B 2C 3A 4D 5B 6A 7C 8D 9B 10A)
const Q = [
  ["The fishermen ___ to sea every morning before sunrise.", ["goes", "go", "going", "gone"], 1],
  ["Yesterday, the research team ___ samples of seawater from the bay.", ["collect", "collects", "collected", "collecting"], 2],
  ["Choose the correct sentence.", ["There are many fish in the coral reef.", "There is many fish in the coral reef.", "There are much fish in the coral reef.", "There is a many fish in the coral reef."], 0],
  ["The boat could not leave the harbor ___ the strong wind.", ["because", "although", "so", "because of"], 3],
  ["The word \"abundant\" has the closest meaning to ___.", ["rare", "plentiful", "empty", "dangerous"], 1],
  ["If the water temperature keeps rising, the coral ___ white.", ["will turn", "turned", "would turned", "turning"], 0],
  ["Mangroves protect the coastline ___ erosion.", ["at", "on", "from", "with"], 2],
  ["She has worked at the Ministry of Marine Affairs and Fisheries ___ 2019.", ["for", "at", "during", "since"], 3],
  ["Seagrass text: what is the main idea?", ["Seagrass is dangerous for young fish.", "Seagrass beds are important for marine life and the climate.", "Seagrass only grows in cold water.", "Young fish eat all the seagrass."], 1],
  ["Seagrass text: \"They\" refers to ___.", ["seagrass beds", "young fish", "large amounts of carbon", "climate change"], 0],
];
const QUIZ = Q.map(([question, options, correctAnswer], i) => ({ id: i + 1, question, options, correctAnswer }));
const KEY_TEXT = Object.fromEntries(QUIZ.map((q) => [q.id, q.options[q.correctAnswer]]));

async function persona(label, role) {
  const email = `tdd-quizload-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD Load ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  users.push(u.user.id);
  if (role) {
    const { data: r } = await svc.from("rbac_roles").select("id").eq("code", role).single();
    await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: r.id, is_primary: false, status: "active", reason: "tdd_quiz_load_test" });
  }
  return { id: u.user.id, email, label };
}
/**
 * Supabase Auth limits sign-ins per IP, also as a burst (many in the same second),
 * and the whole office shares one IP. People arrive within a minute or two, so logins
 * are spread over LOGIN_SPREAD seconds; a refused login is retried like a person
 * pressing "Masuk" again after a few seconds, and every refusal is counted.
 */
let loginRefused = 0;
async function signIn(p, spreadMs) {
  await sleep(Math.random() * spreadMs);
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  for (let attempt = 0; ; attempt++) {
    const t0 = performance.now();
    const { data: s, error } = await c.auth.signInWithPassword({ email: p.email, password: PASSWORD });
    const limited = error && (error.status === 429 || /rate limit/i.test(error.message));
    if (limited && attempt < 8) { loginRefused++; await sleep(5000 + Math.random() * 5000); continue; }
    record("login (Supabase Auth)", performance.now() - t0, !error, error?.message);
    if (error) throw new Error(`login ${p.label}: ${error.message}`);
    p.token = s.session.access_token;
    return;
  }
}

/** One participant at the test: open the page, start, answer 10 questions, submit (or leave). */
async function participant(p, abandon) {
  await sleep(Math.random() * 5000); // everybody clicks within ~5 s of the start
  await openPage(p);
  const content = await call("materi & soal", p, "GET", FILES.LEARN, "getEnrolledModuleContent", { moduleId });
  if (content.error) return { p, ok: false };
  const order = content.data.quizQuestions;
  // ~80% correct, like real people
  const picks = order.map((q) => (Math.random() < 0.8 ? q.options.indexOf(KEY_TEXT[q.id]) : (q.options.indexOf(KEY_TEXT[q.id]) + 1) % q.options.length));
  await call("status kuis", p, "POST", FILES.SESSION, "getModuleQuizStatus", { moduleId });
  const st = await call("mulai kuis", p, "POST", FILES.SESSION, "startModuleQuizSession", { moduleId });
  if (st.error) return { p, ok: false };
  const stopAt = abandon ? 4 : picks.length;
  for (let i = 0; i < stopAt; i++) {
    await think();
    await call("simpan jawaban", p, "POST", FILES.SESSION, "saveModuleQuizAnswer", { moduleId, index: i, choice: picks[i], currentIndex: i });
    if (i < picks.length - 1) await call("simpan jawaban", p, "POST", FILES.SESSION, "saveModuleQuizAnswer", { moduleId, index: null, choice: null, currentIndex: i + 1 });
  }
  if (abandon) return { p, ok: true, abandoned: true }; // laptop mati
  await think();
  const g = await call("kirim & nilai", p, "POST", FILES.LEARN, "gradePublishedModuleQuiz", { moduleId, answers: picks, orderVersion: "u1", session: true });
  return { p, ok: !g.error, score: g.data?.score };
}

const t00 = Date.now();
let failedChecks = 0;
try {
  const home = await fetch(APP).catch(() => null);
  if (!home?.ok) throw new Error(`Aplikasi tidak bisa dibuka di ${APP}`);
  mode = prodIds.size && !(await fetch(`${APP}/@vite/client`).then((r) => r.ok).catch(() => false)) ? "prod" : "dev";
  if (mode === "dev") for (const f of Object.values(FILES)) await fetch(`${APP}/${f}`);
  console.log(`Simulasi ${USERS} peserta (${ABANDON} laptop mati) ke ${APP} [build ${mode === "prod" ? "produksi" : "dev"}]`);

  console.log("Menyiapkan modul uji dan akun...");
  const author = await persona("author");
  const admin = await persona("admin", "admin");
  const { data: mod, error } = await svc.from("module_registry").insert({
    source_type: "external_submission", created_by: author.id, original_contributor_id: author.id,
    title: `TDD Simulasi Tes Inggris ${stamp}`, summary: "uji beban", estimated_learning_hours: 1, language: "English",
    verification_status: "governance_verified", visibility: "public", current_status: "published",
    publication_date: new Date().toISOString(),
    assessment_approach: { method: "Kuis", passing_score: 70, time_limit_minutes: 30, max_attempts: 1, show_review: false },
    metadata: { quiz_questions: QUIZ },
  }).select("id").single();
  if (error) throw new Error(`module_registry: ${error.message}`);
  moduleId = mod.id;
  const people = [];
  for (let i = 0; i < USERS; i++) people.push(await persona(`p${String(i + 1).padStart(2, "0")}`));
  const apps = people.map((p) => ({ user_id: p.id, course_id: moduleId, course_title: "TDD Simulasi", status: "approved", applicant_email: p.email, applicant_name: `Peserta ${p.label}` }));
  const ins = await svc.from("course_enrollment_applications").insert(apps);
  if (ins.error) throw new Error(`course_enrollment_applications: ${ins.error.message}`);

  console.log(`Login ${USERS + 1} akun tersebar dalam ${LOGIN_SPREAD} detik (satu IP, seperti satu kantor)...`);
  const tl = Date.now();
  await Promise.all([admin, ...people].map((p) => signIn(p, LOGIN_SPREAD * 1000)));
  console.log(`  semua masuk dalam ${((Date.now() - tl) / 1000).toFixed(0)} detik; ditolak batas Supabase lalu diulang: ${loginRefused} kali`);

  console.log("Tes dimulai: semua peserta menekan Mulai dalam ~5 detik...");
  const t0 = Date.now();
  const results = await Promise.all(people.map((p, i) => participant(p, i < ABANDON)));
  const testSecs = (Date.now() - t0) / 1000;

  console.log("Tenggat sesi yang ditinggal dimundurkan (simulasi waktu habis), admin menilai lalu unduh CSV...");
  const left = results.filter((r) => r.abandoned).map((r) => r.p.id);
  if (left.length) {
    await svc.from("module_quiz_sessions").update({ deadline_at: new Date(Date.now() - 180_000).toISOString() })
      .in("user_id", left).eq("module_id", moduleId).eq("status", "open");
  }
  const fin = await call("admin: nilai sesi tertinggal", admin, "POST", FILES.FINALIZE, "finalizeExpiredQuizSessions", { moduleId });
  const ex = await call("admin: unduh nilai (CSV)", admin, "POST", FILES.SCORES, "exportModuleQuizScores", { courseId: moduleId });

  // ---------- report
  const pct = (a, q) => { const x = [...a].sort((m, n) => m - n); return x[Math.min(x.length - 1, Math.floor(x.length * q))] ?? 0; };
  let total = 0, errs = 0;
  console.log("\nLangkah                         jumlah  gagal  rata2   p95    maks (ms)");
  for (const [name, s] of Object.entries(stats)) {
    total += s.n; errs += s.err;
    const avg = s.ms.reduce((a, b) => a + b, 0) / s.ms.length;
    console.log(`${name.padEnd(31)} ${String(s.n).padStart(6)} ${String(s.err).padStart(6)} ${avg.toFixed(0).padStart(6)} ${pct(s.ms, 0.95).toFixed(0).padStart(6)} ${Math.max(...s.ms).toFixed(0).padStart(7)}${s.err ? "  " + JSON.stringify(s.msgs) : ""}`);
  }
  const submitted = results.filter((r) => !r.abandoned && r.ok);
  const scores = submitted.map((r) => r.score);
  const { count: attempts } = await svc.from("module_quiz_attempts").select("id", { count: "exact", head: true }).eq("module_code", moduleId);
  const rows = ex.data?.rows ?? [];
  console.log(`\nDurasi tes ${testSecs.toFixed(0)} detik, ${total} permintaan, gagal ${errs}.`);
  console.log(`Terkirim oleh peserta: ${submitted.length}/${USERS - ABANDON}; nilai rata-rata ${scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(0) : "-"}%`);
  console.log(`Sesi tertinggal dinilai admin: ${fin.data?.graded ?? "gagal"} dari ${left.length}${fin.data?.failed?.length ? " (" + fin.data.failed.join("; ") + ")" : ""}`);
  console.log(`Database: ${attempts} percobaan tercatat untuk ${USERS} peserta; CSV ${rows.length} baris, ${rows.filter((r) => r.attempts === 1).length} punya nilai`);
  console.log(`Data dari server aplikasi ke peserta: ${(appBytes / 1024 / 1024).toFixed(1)} MB total (≈ ${(appBytes / USERS / 1024).toFixed(0)} KB per peserta; lewat Wi-Fi/LAN, bukan kuota Supabase)`);
  const check = (c, l) => { if (!c) failedChecks++; console.log(c ? "  ok  " : "  FAIL", l); };
  console.log("");
  check(errs === 0, "tidak ada permintaan yang gagal");
  check(attempts === USERS, `setiap peserta tepat satu nilai (${attempts}/${USERS})`);
  check(rows.length === USERS && rows.every((r) => r.attempts === 1), "CSV memuat semua peserta dengan nilai");
} catch (err) {
  failedChecks++;
  console.error("  FAIL (error)", err.message);
} finally {
  console.log("\nMembersihkan data uji...");
  if (moduleId) {
    await svc.from("module_quiz_sessions").delete().eq("module_id", moduleId);
    await svc.from("module_quiz_attempts").delete().eq("module_code", moduleId);
    await svc.from("self_paced_enrollments").delete().eq("code", moduleId);
    await svc.from("course_enrollment_applications").delete().eq("course_id", moduleId);
    await svc.from("module_registry").delete().eq("id", moduleId);
  }
  if (users.length) await svc.from("rbac_user_roles").delete().in("user_id", users);
  for (const id of users) {
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) await svc.auth.admin.deleteUser(id);
  }
  console.log(`Selesai (${((Date.now() - t00) / 1000).toFixed(0)} detik): modul uji dan ${users.length} akun uji dihapus.`);
}
process.exit(failedChecks ? 1 : 0);

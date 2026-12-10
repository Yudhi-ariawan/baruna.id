/**
 * Simulasi tes bahasa Inggris dengan video interaktif (kuis sela) serentak, CATATAN 2du.
 * N peserta (bawaan 30) lewat aplikasi yang berjalan, seperti di ruang belajar (termasuk
 * perilaku browser: simpan jawaban kuis dicoba 3 kali, titik kuis menunggu sinkron):
 *   buka halaman -> sesi video -> lapor posisi tiap 10 detik (seperti pemutar) ->
 *   berhenti di titik kuis -> soal -> jawab -> ... -> video selesai -> kuis akhir.
 * Modul sementara = salinan modul tes asli (video, titik kuis, soal, kunci, aturan),
 * jadi lamanya sama dengan video aslinya (waktu tonton dihitung server dari waktu nyata).
 * Kejadian yang dibuat:
 *   - sebagian peserta salah di titik kuis 1 (aturan "mundur": menonton ulang),
 *   - sebagian me-refresh halaman di tengah video,
 *   - sebagian laptopnya tertutup 60 detik di tengah video lalu dibuka lagi,
 *   - sebagian laptop mati di tengah kuis akhir (admin menilai sesi tertinggal).
 * Semua data uji (modul, akun, progres video, sesi, nilai) dihapus di akhir.
 *
 * Memakai kuota project Supabase di .env, jadi hanya berjalan dengan --yes.
 * Target build produksi:  npm run build; node --env-file=.env .output/server/index.mjs
 * Run: node --env-file=.env scripts/load-test-video.mjs --yes --app=http://localhost:3000
 *      [--source=<id modul>] [--users=30] [--wrong=6] [--refresh=3] [--sleepers=2] [--abandon=3]
 *      [--think=1500] [--login-spread=60]
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const opt = (name, def) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=") ?? def;
const USERS = Number(opt("users", 30)), WRONG = Number(opt("wrong", 6)), REFRESH = Number(opt("refresh", 3));
const SLEEPERS = Number(opt("sleepers", 2)), ABANDON = Number(opt("abandon", 3)), THINK = Number(opt("think", 1500));
const LOGIN_SPREAD = Number(opt("login-spread", 60));
const SOURCE = String(opt("source", "cdbdcb5c-8dc9-48a3-bf61-f13204fb3374"));
const APP = String(opt("app", process.env.CONSOLE_TEST_URL || "http://localhost:3000")).replace(/\/$/, "");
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
  VIDEO: "src/lib/learning/interactive-video.functions.ts",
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
// Per-minute latency of every call, to see when the connection to Supabase slows down.
const minute = { n: 0, ms: 0, max: 0, err: 0 };
async function rawCall(p, method, file, exp, data) {
  const id = fnId(file, exp);
  if (!id) throw new Error(`id fungsi server ${exp} tidak ditemukan di build`);
  const t0 = performance.now();
  let out;
  try {
    const headers = { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` };
    const payload = JSON.stringify(await toJSONAsync({ data }));
    const res = method === "GET"
      ? await fetch(`${APP}/_serverFn/${id}?payload=${encodeURIComponent(payload)}`, { headers })
      : await fetch(`${APP}/_serverFn/${id}`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: payload });
    const text = await res.text();
    appBytes += text.length;
    out = decode(text);
  } catch (e) {
    out = { error: `${e.message} ${e.cause?.code ?? ""}` };
  }
  const ms = performance.now() - t0;
  minute.n++; minute.ms += ms; minute.max = Math.max(minute.max, ms); if (out.error) minute.err++;
  return { out, ms };
}
async function call(label, p, method, file, exp, data) {
  const { out, ms } = await rawCall(p, method, file, exp, data);
  record(label, ms, !out.error, out.error);
  return out;
}
/** Like useModuleQuizSession's save: up to 3 tries, 1.5 s then 3 s apart. Only the outcome counts. */
let browserRetries = 0;
async function callLikeBrowserRetry(label, p, method, file, exp, data) {
  const t0 = performance.now();
  for (let attempt = 0; ; attempt++) {
    const { out } = await rawCall(p, method, file, exp, data);
    if (!out.error || attempt >= 2) { record(label, performance.now() - t0, !out.error, out.error); return out; }
    browserRetries++;
    await sleep(1500 * (attempt + 1));
  }
}
/** The learning page itself plus its scripts and styles (what each laptop downloads from the server). */
async function openPage() {
  const t0 = performance.now();
  try {
    const res = await fetch(`${APP}/academy/learn/${moduleId}`, { headers: { cookie: "" } });
    const html = await res.text();
    let bytes = html.length;
    const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]))];
    const queue = [...assets]; // a browser opens at most 6 connections to one server
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let a = queue.shift(); a; a = queue.shift()) bytes += (await (await fetch(APP + a)).arrayBuffer()).byteLength;
    }));
    appBytes += bytes;
    record("buka halaman (HTML+JS+CSS)", performance.now() - t0, res.ok, res.status);
  } catch (e) {
    record("buka halaman (HTML+JS+CSS)", performance.now() - t0, false, `${e.message} ${e.cause?.code ?? ""}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const think = () => sleep(THINK * (0.5 + Math.random()));

// ---------- copy of the real test module (questions + keys), so the run matches the real day
async function buildModuleFromSource(authorId) {
  const { data: src, error } = await svc.from("module_registry").select("title, assessment_approach, metadata").eq("id", SOURCE).single();
  if (error) throw new Error(`modul sumber ${SOURCE}: ${error.message}`);
  const meta = { ...(src.metadata ?? {}) };
  if (!meta.video_interactive?.video_path || !Array.isArray(meta.video_checkpoints) || !meta.video_checkpoints.length) {
    throw new Error("modul sumber tidak memakai video interaktif dengan titik kuis");
  }
  const { data: vk } = await svc.from("module_video_answer_keys").select("checkpoints").eq("module_id", SOURCE).single();
  const { data: qk } = await svc.from("module_quiz_answer_keys").select("questions").eq("module_id", SOURCE).single();
  const vKey = (cpId, qi) => vk?.checkpoints?.find((k) => k.id === cpId && Number(k.q ?? 0) === qi)?.correctAnswer;
  const checkpoints = meta.video_checkpoints.map((cp) => ({
    ...cp,
    questions: cp.questions.map((q, qi) => {
      const correctAnswer = vKey(cp.id, qi);
      if (correctAnswer === undefined) throw new Error(`kunci kuis sela ${cp.id} soal ${qi + 1} tidak ditemukan`);
      return { ...q, correctAnswer };
    }),
  }));
  const quiz = (meta.quiz_questions ?? []).map((q, i) => {
    const k = qk?.questions?.find((x) => String(x.id) === String(q.id)) ?? qk?.questions?.[i];
    if (k?.correctAnswer === undefined) throw new Error(`kunci kuis akhir soal ${i + 1} tidak ditemukan`);
    return { ...q, correctAnswer: k.correctAnswer };
  });
  for (const k of ["module_code", "short_course_id", "module_registry_id", "cover_image_url"]) delete meta[k];
  const { quiz_questions: _dropKeyless, ...assessment } = src.assessment_approach ?? {};
  const { data: mod, error: insErr } = await svc.from("module_registry").insert({
    source_type: "external_submission", created_by: authorId, original_contributor_id: authorId,
    title: `TDD Simulasi Video ${stamp}`, summary: "uji beban video interaktif", estimated_learning_hours: 1, language: "English",
    verification_status: "governance_verified", visibility: "public", current_status: "published",
    publication_date: new Date().toISOString(),
    assessment_approach: assessment,
    metadata: { ...meta, video_checkpoints: checkpoints, quiz_questions: quiz },
  }).select("id").single();
  if (insErr) throw new Error(`module_registry: ${insErr.message}`);
  // Correct option TEXT per question: the server shuffles questions and options per participant.
  const cpKey = new Map(checkpoints.map((cp) => [cp.id, new Map(cp.questions.map((q) => [q.question, q.options[q.correctAnswer]]))]));
  const quizKey = Object.fromEntries(quiz.map((q) => [q.id, q.options[q.correctAnswer]]));
  return {
    id: mod.id, title: src.title, cpKey, quizKey,
    duration: Number(meta.video_interactive.duration_seconds), onWrong: meta.video_interactive.on_wrong ?? "rewind",
    gates: checkpoints.map((c) => `${Math.floor(c.at / 60)}:${String(c.at % 60).padStart(2, "0")} (${c.questions.length} soal)`),
  };
}

async function persona(label, role) {
  const email = `tdd-videoload-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD Video ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  users.push(u.user.id);
  if (role) {
    const { data: r } = await svc.from("rbac_roles").select("id").eq("code", role).single();
    await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: r.id, is_primary: false, status: "active", reason: "tdd_video_load_test" });
  }
  return { id: u.user.id, email, label };
}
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

// ---------- the video, like InteractiveVideoPlayer: a beat every 10 s while playing, one at each gate
const BEAT_SECONDS = 10;
const events = { pulledBack: 0, synced: 0, wrongAnswers: 0, rewatchSeconds: 0, refreshed: 0, slept: 0 };
const V = (label) => `video: ${label}`;

async function watchVideo(p, M, role) {
  let s = await call(V("buka sesi"), p, "POST", FILES.VIDEO, "getInteractiveVideoSession", { moduleId });
  if (s.error || !s.data?.enabled) return { ok: false, why: s.error ?? "video tidak aktif" };
  let st = s.data;
  const key = st.videoKey, duration = Number(st.duration);
  let pos = Number(st.resumeAt ?? st.furthest ?? 0);
  let wrongLeft = role.wrong ? 1 : 0, refreshAt = role.refresh ? 90 : Infinity, sleepAt = role.sleeper ? 120 : Infinity;
  const beat = async (position) => {
    const r = await call(V("lapor posisi"), p, "POST", FILES.VIDEO, "reportInteractiveVideoProgress", { moduleId, videoKey: key, position });
    if (r.data) st = r.data;
    return r;
  };
  const reopen = async () => {
    await openPage();
    await call("materi & soal", p, "GET", FILES.LEARN, "getEnrolledModuleContent", { moduleId });
    const r = await call(V("buka sesi"), p, "POST", FILES.VIDEO, "getInteractiveVideoSession", { moduleId });
    if (r.data) { st = r.data; pos = Number(st.resumeAt ?? st.furthest ?? pos); }
  };
  for (let guard = 0; guard < 200; guard++) {
    const gate = (st.checkpoints ?? []).filter((c) => !c.passed).sort((a, b) => a.at - b.at)[0];
    const target = gate ? Number(gate.at) : duration;
    while (pos < target) {
      const step = Math.min(BEAT_SECONDS, target - pos);
      await sleep(step * 1000);
      pos = Math.min(target, pos + step);
      if (pos >= refreshAt) { refreshAt = Infinity; events.refreshed++; await beat(pos); await reopen(); continue; }
      if (pos >= sleepAt) {
        sleepAt = Infinity; events.slept++;
        await beat(pos); // the player pauses (page hidden) and reports where it stopped
        await sleep(60_000); // laptop lid closed
        await reopen();
        continue;
      }
      if (pos < target) await beat(pos);
    }
    if (!gate) {
      await beat(duration); // "ended"
      return { ok: Boolean(st.completed), why: st.completed ? null : `belum selesai (server ${st.furthest}/${duration})` };
    }
    await beat(gate.at); // openGate: the server must credit the gate before it hands out the question
    let q = await call(V("ambil soal kuis sela"), p, "POST", FILES.VIDEO, "getInteractiveVideoQuestion", { moduleId, videoKey: key, checkpointId: gate.id });
    const notReached = (e) => /belum mencatat|not reached|checkpoint_not_reached/i.test(e ?? "");
    if (q.error && notReached(q.error)) {
      // Like the player: a gap of a few seconds is waited out (the server credits real time).
      const gap = Number(gate.at) - Number(st.furthest ?? 0);
      if (gap > 0 && gap <= 20) {
        events.synced++;
        await sleep((gap + 1.5) * 1000);
        await beat(gate.at);
        q = await call(V("ambil soal kuis sela"), p, "POST", FILES.VIDEO, "getInteractiveVideoQuestion", { moduleId, videoKey: key, checkpointId: gate.id });
      }
    }
    if (q.error) {
      if (notReached(q.error)) { events.pulledBack++; pos = Number(st.furthest ?? 0); continue; }
      return { ok: false, why: q.error };
    }
    if (q.data.passed) { await beat(pos); continue; }
    await sleep(q.data.questions.length * THINK * (0.5 + Math.random())); // reading and choosing
    const keyMap = M.cpKey.get(gate.id);
    const firstGateId = (st.checkpoints ?? []).slice().sort((a, b) => a.at - b.at)[0]?.id;
    const wrongNow = wrongLeft > 0 && gate.id === firstGateId;
    const choices = q.data.questions.map((qq, i) => {
      const right = qq.options.indexOf(keyMap.get(qq.question));
      return wrongNow && i === 0 ? (right + 1) % qq.options.length : right;
    });
    const a = await call(V("kirim jawaban kuis sela"), p, "POST", FILES.VIDEO, "answerInteractiveVideoCheckpoint",
      { moduleId, videoKey: key, checkpointId: gate.id, attempt: q.data.attempt, choices });
    if (a.error) return { ok: false, why: a.error };
    st = a.data.state;
    if (!a.data.correct) {
      wrongLeft--; events.wrongAnswers++;
      if (a.data.rewindTo !== null && a.data.rewindTo !== undefined) { events.rewatchSeconds += pos - Number(a.data.rewindTo); pos = Number(a.data.rewindTo); }
      await think(); // reading "1 dari 5 jawaban belum tepat", pressing the button
      continue;
    }
    await sleep(900); // "Benar! Video dilanjutkan."
  }
  return { ok: false, why: "terlalu banyak putaran" };
}

/** One participant: open the page, watch the whole video with its checkpoints, then the final quiz. */
async function participant(p, M, role) {
  await sleep(Math.random() * 5000); // everybody presses Play within ~5 s
  await openPage();
  const content = await call("materi & soal", p, "GET", FILES.LEARN, "getEnrolledModuleContent", { moduleId });
  if (content.error) return { p, ok: false, why: content.error };
  const v = await watchVideo(p, M, role);
  if (!v.ok) return { p, ok: false, why: v.why };
  const fresh = await call("materi & soal", p, "GET", FILES.LEARN, "getEnrolledModuleContent", { moduleId });
  const order = fresh.data?.quizQuestions ?? content.data.quizQuestions;
  const picks = order.map((q) => {
    const right = q.options.indexOf(M.quizKey[q.id]);
    return Math.random() < 0.8 ? right : (right + 1) % q.options.length;
  });
  await call("kuis: status", p, "POST", FILES.SESSION, "getModuleQuizStatus", { moduleId });
  const s = await call("kuis: mulai", p, "POST", FILES.SESSION, "startModuleQuizSession", { moduleId });
  if (s.error) return { p, ok: false, why: s.error, videoDone: true };
  const stopAt = role.abandon ? 4 : picks.length;
  for (let i = 0; i < stopAt; i++) {
    await think();
    await callLikeBrowserRetry("kuis: simpan jawaban", p, "POST", FILES.SESSION, "saveModuleQuizAnswer", { moduleId, index: i, choice: picks[i], currentIndex: i });
    if (i < picks.length - 1) await callLikeBrowserRetry("kuis: simpan jawaban", p, "POST", FILES.SESSION, "saveModuleQuizAnswer", { moduleId, index: null, choice: null, currentIndex: i + 1 });
  }
  if (role.abandon) return { p, ok: true, videoDone: true, abandoned: true };
  await think();
  const g = await call("kuis: kirim & nilai", p, "POST", FILES.LEARN, "gradePublishedModuleQuiz", { moduleId, answers: picks, orderVersion: "u1", session: true });
  return { p, ok: !g.error, why: g.error, videoDone: true, score: g.data?.score };
}

const t00 = Date.now();
let failedChecks = 0;
try {
  const home = await fetch(APP).catch(() => null);
  if (!home?.ok) throw new Error(`Aplikasi tidak bisa dibuka di ${APP}`);
  mode = prodIds.size && !(await fetch(`${APP}/@vite/client`).then((r) => r.ok).catch(() => false)) ? "prod" : "dev";
  if (mode === "dev") for (const f of Object.values(FILES)) await fetch(`${APP}/${f}`);

  console.log("Menyiapkan modul uji (salinan modul tes) dan akun...");
  const author = await persona("author");
  const admin = await persona("admin", "admin");
  const M = await buildModuleFromSource(author.id);
  moduleId = M.id;
  console.log(`Simulasi ${USERS} peserta ke ${APP} [build ${mode === "prod" ? "produksi" : "dev"}]`);
  console.log(`  salinan "${M.title}": video ${Math.floor(M.duration / 60)}:${String(M.duration % 60).padStart(2, "0")}, titik kuis ${M.gates.join(", ")}, aturan salah: ${M.onWrong}`);
  console.log(`  ${WRONG} salah di titik kuis 1, ${REFRESH} refresh halaman, ${SLEEPERS} laptop tertutup 60 detik, ${ABANDON} laptop mati saat kuis akhir`);
  const people = [];
  for (let i = 0; i < USERS; i++) people.push(await persona(`p${String(i + 1).padStart(2, "0")}`));
  const apps = people.map((p) => ({ user_id: p.id, course_id: moduleId, course_title: "TDD Simulasi Video", status: "approved", applicant_email: p.email, applicant_name: `Peserta ${p.label}` }));
  const ins = await svc.from("course_enrollment_applications").insert(apps);
  if (ins.error) throw new Error(`course_enrollment_applications: ${ins.error.message}`);

  console.log(`Login ${USERS + 1} akun tersebar dalam ${LOGIN_SPREAD} detik (satu IP, seperti satu kantor)...`);
  const tl = Date.now();
  await Promise.all([admin, ...people].map((p) => signIn(p, LOGIN_SPREAD * 1000)));
  console.log(`  semua masuk dalam ${((Date.now() - tl) / 1000).toFixed(0)} detik; ditolak batas Supabase lalu diulang: ${loginRefused} kali`);

  // Roles do not overlap: wrong answers first, then refresh, sleepers, and quiz abandoners last.
  const roleOf = (i) => ({
    wrong: i < WRONG,
    refresh: i >= WRONG && i < WRONG + REFRESH,
    sleeper: i >= WRONG + REFRESH && i < WRONG + REFRESH + SLEEPERS,
    abandon: i >= USERS - ABANDON,
  });
  console.log("Tes dimulai: semua peserta menekan Play dalam ~5 detik (berjalan selama video, mohon tunggu)...");
  const t0 = Date.now();
  const ticker = setInterval(() => {
    const beats = stats[V("lapor posisi")];
    const avg = minute.n ? (minute.ms / minute.n).toFixed(0) : "-";
    console.log(`  ... ${((Date.now() - t0) / 1000).toFixed(0)} detik, ${beats?.n ?? 0} laporan posisi (${beats?.err ?? 0} gagal); menit ini ${minute.n} permintaan, rata2 ${avg} ms, maks ${minute.max.toFixed(0)} ms, gagal ${minute.err}`);
    Object.assign(minute, { n: 0, ms: 0, max: 0, err: 0 });
  }, 60_000);
  const results = await Promise.all(people.map((p, i) => participant(p, M, roleOf(i))));
  clearInterval(ticker);
  const testSecs = (Date.now() - t0) / 1000;

  console.log("Tenggat sesi kuis yang ditinggal dimundurkan (simulasi waktu habis), admin menilai lalu unduh CSV...");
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
  console.log("\nLangkah                          jumlah  gagal  rata2   p95    maks (ms)");
  for (const [name, s] of Object.entries(stats)) {
    total += s.n; errs += s.err;
    const avg = s.ms.reduce((a, b) => a + b, 0) / s.ms.length;
    console.log(`${name.padEnd(32)} ${String(s.n).padStart(6)} ${String(s.err).padStart(6)} ${avg.toFixed(0).padStart(6)} ${pct(s.ms, 0.95).toFixed(0).padStart(6)} ${Math.max(...s.ms).toFixed(0).padStart(7)}${s.err ? "  " + JSON.stringify(s.msgs) : ""}`);
  }
  const failed = results.filter((r) => !r.ok);
  for (const r of failed) console.log(`  peserta ${r.p.label} gagal: ${r.why}`);
  const scores = results.filter((r) => !r.abandoned && r.ok).map((r) => r.score);
  const { data: prog } = await svc.from("module_video_progress").select("user_id, completed_at, furthest_seconds").eq("module_id", moduleId);
  const { count: passedGates } = await svc.from("module_video_checkpoint_state").select("user_id", { count: "exact", head: true }).eq("module_id", moduleId).not("passed_at", "is", null);
  const { count: attempts } = await svc.from("module_quiz_attempts").select("id", { count: "exact", head: true }).eq("module_code", moduleId);
  const rows = ex.data?.rows ?? [];
  const gateCount = M.gates.length;
  const beats = stats[V("lapor posisi")];
  console.log(`\nDurasi tes ${(testSecs / 60).toFixed(1)} menit, ${total} permintaan, gagal ${errs}.`);
  console.log(`Laporan posisi video: ${beats?.n ?? 0} (≈ ${((beats?.n ?? 0) / Math.max(1, testSecs)).toFixed(1)} per detik untuk ${USERS} penonton)`);
  console.log(`Kejadian: ${events.wrongAnswers} jawaban kuis sela salah (menonton ulang total ${events.rewatchSeconds} detik), ${events.refreshed} refresh, ${events.slept} laptop tertutup, ${events.synced} kali menunggu sinkron di titik kuis, ${events.pulledBack} kali ditarik mundur karena server belum mencatat titik kuis; simpan jawaban diulang browser ${browserRetries} kali`);
  console.log(`Video selesai tercatat server: ${prog?.filter((r) => r.completed_at).length ?? 0}/${USERS}; titik kuis lulus: ${passedGates}/${USERS * gateCount}`);
  console.log(`Kuis akhir terkirim peserta: ${scores.length}/${USERS - ABANDON}; nilai rata-rata ${scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(0) : "-"}%`);
  console.log(`Sesi tertinggal dinilai admin: ${fin.data?.graded ?? "gagal"} dari ${left.length}${fin.data?.failed?.length ? " (" + fin.data.failed.join("; ") + ")" : ""}`);
  console.log(`Database: ${attempts} nilai tercatat untuk ${USERS} peserta; CSV ${rows.length} baris, ${rows.filter((r) => r.attempts === 1).length} punya nilai`);
  console.log(`Data dari server aplikasi ke peserta: ${(appBytes / 1024 / 1024).toFixed(1)} MB total (≈ ${(appBytes / USERS / 1024).toFixed(0)} KB per peserta; video sendiri dari YouTube, bukan dari laptop server atau Supabase)`);
  const check = (c, l) => { if (!c) failedChecks++; console.log(c ? "  ok  " : "  FAIL", l); };
  console.log("");
  check(errs === 0, "tidak ada permintaan yang gagal");
  check(events.pulledBack === 0, "tidak ada peserta yang ditarik mundur karena posisi tontonnya belum tercatat");
  check(failed.length === 0, "semua peserta menyelesaikan video dan kuis akhir");
  check(prog?.filter((r) => r.completed_at).length === USERS, `video selesai tercatat untuk semua peserta (${prog?.filter((r) => r.completed_at).length}/${USERS})`);
  check(passedGates === USERS * gateCount, `semua titik kuis lulus tercatat (${passedGates}/${USERS * gateCount})`);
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
    await svc.from("module_video_progress").delete().eq("module_id", moduleId);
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

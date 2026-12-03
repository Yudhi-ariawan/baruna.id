// Live test: kuis akhir modul diacak per peserta, lewat aplikasi yang berjalan
// (npm run dev, atau CONSOLE_TEST_URL). Membuat modul tayang sementara dengan 5 soal
// dan dua peserta sementara yang pendaftarannya disetujui, lalu menghapus semuanya.
// Run: npm run test:quiz-shuffle-live
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const users = [];
let moduleId = null, passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const FILE = "/src/lib/learning/learning.functions.ts";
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
async function get(p, exp, data) {
  const payload = JSON.stringify(await toJSONAsync({ data }));
  const res = await fetch(`${APP}/_serverFn/${fnId(FILE, exp)}?payload=${encodeURIComponent(payload)}`,
    { headers: { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` } });
  return decode(await res.text());
}
async function post(p, exp, data) {
  const res = await fetch(`${APP}/_serverFn/${fnId(FILE, exp)}`, {
    method: "POST",
    headers: { "x-tsr-serverFn": "true", accept: "application/json", "content-type": "application/json", authorization: `Bearer ${p.token}` },
    body: JSON.stringify(await toJSONAsync({ data })),
  });
  return decode(await res.text());
}
async function persona(label) {
  const email = `tdd-quizmix-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  users.push(u.user.id);
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, token: s.session.access_token };
}

// 5 soal; kunci asli: 1 B, 2 C, 3 A, 4 D, 5 B.
const QUIZ = [
  { id: 1, question: "Front part of a ship?", options: ["Stern", "Bow", "Hull", "Deck"], correctAnswer: 1 },
  { id: 2, question: "Back part of a ship?", options: ["Bow", "Mast", "Stern", "Keel"], correctAnswer: 2 },
  { id: 3, question: "Left side of a ship?", options: ["Port", "Starboard", "Aft", "Bridge"], correctAnswer: 0 },
  { id: 4, question: "Another word for ship?", options: ["Net", "Wave", "Island", "Vessel"], correctAnswer: 3 },
  { id: 5, question: "A mangrove is a ...?", options: ["Fish", "Coastal tree", "Engine", "Tool"], correctAnswer: 1 },
];
const KEY_TEXT = Object.fromEntries(QUIZ.map((q) => [q.id, q.options[q.correctAnswer]]));

await fetch(APP + FILE); // dev mode registers the server functions once the module is loaded
try {
  const author = await persona("author");
  const a = await persona("a");
  const b = await persona("b");
  const { data: mod, error } = await svc.from("module_registry").insert({
    source_type: "external_submission", created_by: author.id, original_contributor_id: author.id,
    title: `TDD Kuis Acak ${stamp}`, summary: "uji", estimated_learning_hours: 1, language: "English",
    verification_status: "governance_verified", visibility: "public", current_status: "published",
    publication_date: new Date().toISOString(),
    assessment_approach: { method: "Kuis", passing_score: 70 },
    metadata: { quiz_questions: QUIZ },
  }).select("id").single();
  if (error) throw new Error(`module_registry: ${error.message}`);
  moduleId = mod.id;
  for (const p of [a, b]) {
    const r = await svc.from("course_enrollment_applications").insert({ user_id: p.id, course_id: moduleId, course_title: "TDD Kuis Acak", status: "approved" });
    if (r.error) throw new Error(`course_enrollment_applications: ${r.error.message}`);
  }

  console.log("Soal yang diterima peserta");
  const ca = await get(a, "getEnrolledModuleContent", { moduleId });
  const cb = await get(b, "getEnrolledModuleContent", { moduleId });
  if (ca.error || cb.error) throw new Error(ca.error || cb.error);
  const qa = ca.data.quizQuestions, qb = cb.data.quizQuestions;
  check(qa.length === 5 && qb.length === 5 && ca.data.quizOrderVersion === "u1", "kedua peserta menerima 5 soal dengan versi urutan u1");
  check(qa.every((q) => !("correctAnswer" in q)), "kunci jawaban tidak ikut terkirim");
  const sig = (qs) => qs.map((q) => `${q.id}:${q.options.join("/")}`).join("|");
  check(sig(qa) !== sig(qb), "urutan soal/pilihan peserta A berbeda dengan peserta B");
  check(sig(qa) !== sig(QUIZ.map((q) => ({ id: q.id, options: q.options }))), "urutan peserta A berbeda dengan urutan tulisan trainer");
  const ca2 = await get(a, "getEnrolledModuleContent", { moduleId });
  check(sig(ca2.data.quizQuestions) === sig(qa), "peserta A membuka lagi: urutan sama");
  console.log(`    A: ${qa.map((q) => q.id).join(",")} · B: ${qb.map((q) => q.id).join(",")}`);

  console.log("Penilaian");
  const perfectFor = (qs) => qs.map((q) => q.options.indexOf(KEY_TEXT[q.id]));
  const g1 = await post(a, "gradePublishedModuleQuiz", { moduleId, answers: perfectFor(qa), orderVersion: "u1" });
  if (g1.error) throw new Error(g1.error);
  check(g1.data.score === 100 && g1.data.passed === true, `A menjawab benar menurut tampilannya: nilai ${g1.data.score}, lulus`);
  check(g1.data.results.every((r, i) => qa[i].options[r.correctAnswer] === KEY_TEXT[qa[i].id]), "kunci yang dikembalikan setelah lulus menunjuk pilihan benar di tampilan A");
  check(g1.data.record?.recorded === true, "kelulusan A tercatat di server");
  const g2 = await post(b, "gradePublishedModuleQuiz", { moduleId, answers: perfectFor(qa), orderVersion: "u1" });
  check(!g2.error && g2.data.passed === false && g2.data.results === null, `B menyalin jawaban A: nilai ${g2.data?.score}, tidak lulus, kunci tidak dibuka`);
  const g3 = await post(b, "gradePublishedModuleQuiz", { moduleId, answers: QUIZ.map((q) => q.correctAnswer) });
  check(!g3.error && g3.data.score === 100, "tab lama (tanpa versi urutan) tetap dinilai dengan urutan asli");
} catch (err) {
  failed++;
  console.error("  FAIL (error)", err.message);
} finally {
  if (moduleId) {
    await svc.from("course_enrollment_applications").delete().eq("course_id", moduleId);
    await svc.from("module_registry").delete().eq("id", moduleId);
  }
  for (const id of users) {
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) await svc.auth.admin.deleteUser(id);
  }
  console.log(`  (bersih: modul uji dan ${users.length} akun uji dihapus)`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

// Live test (CATATAN_PERBAIKAN 2cp): learning reminders in the bell, read through the
// running app (npm run dev, or CONSOLE_TEST_URL). Builds a temporary course (4 modules,
// class closing in 5 days) and three temporary learners, and deletes everything after.
// Run: npm run test:learning-reminders-live
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const COURSE = `tdd-remind-${stamp}`, OFF = `of-tdd-remind-${stamp}`;
const created = [];
let courseId = null, offeringId = null, passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const DAY = 86_400_000;
const ago = (d) => new Date(Date.now() - d * DAY).toISOString();
// Must match REMINDER_RULES.since in src/lib/notifications/learning-reminders.ts. Progress
// meant to predate the feature is placed relative to this date, not to "today", so the
// check does not start failing as the calendar moves on (it did on 14 Dec).
const REMINDERS_SINCE = Date.parse("2026-12-01T00:00:00+07:00");
const beforeSince = Math.max(9, Math.ceil((Date.now() - REMINDERS_SINCE) / DAY) + 1);
const jakartaDate = (ms) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);

const NOTIFS = "/src/lib/notifications/notifications.functions.ts";
const fnId = (file, exp) => Buffer.from(JSON.stringify({ file: `${file}?tss-serverfn-split`, export: `${exp}_createServerFn_handler` })).toString("base64url");
async function bell(p) {
  const payload = JSON.stringify(await toJSONAsync({ data: undefined }));
  const t = await (await fetch(`${APP}/_serverFn/${fnId(NOTIFS, "listMyNotifications")}?payload=${encodeURIComponent(payload)}`,
    { headers: { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` } })).text();
  const v = fromCrossJSON(JSON.parse(t), { refs: new Map(), plugins: [] });
  if (v?.result === undefined) throw new Error(`bell: ${t.slice(0, 160)}`);
  return v.result.filter((n) => String(n.id).startsWith("rem-"));
}
async function persona(label) {
  const email = `tdd-remind-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, token: s.session.access_token };
}
async function enrol(p, enrolledDaysAgo) {
  const r = await svc.from("enrolments").insert({ user_id: p.id, course_offering_id: offeringId, enrolment_status: "enrolled", enrolment_date: ago(enrolledDaysAgo) }).select("id").single();
  if (r.error) throw new Error(`enrolments: ${r.error.message}`);
  return r.data.id;
}
async function progressAt(enrolmentId, moduleCode, daysAgo) {
  const at = ago(daysAgo);
  const r = await svc.from("progress_records").insert({ enrolment_id: enrolmentId, learning_activity_id: `module:${moduleCode}`, status: "completed", progress_value: 100, completed_at: at, created_at: at, updated_at: at }).select("updated_at").single();
  if (r.error) throw new Error(`progress_records: ${r.error.message}`);
  return r.data.updated_at;
}

await fetch(APP + NOTIFS); // dev mode registers the server functions once the module is loaded
try {
  const tpl = (await svc.from("learning_templates").select("id").eq("code", "knowledge_course").single()).data.id;
  courseId = (await svc.from("master_courses").insert({ course_code: COURSE, title: "TDD Pengingat Belajar", language: "en", learning_template_id: tpl, status: "active", version: 1 }).select("id").single()).data.id;
  await svc.from("master_modules").insert([1, 2, 3, 4].map((i) => ({ master_course_id: courseId, module_code: `TR-0${i}`, title: `Modul ${i}`, sequence: i, learning_hours: 1 })));
  const mode = (await svc.from("delivery_modes").select("id").eq("code", "blended_cohort").single()).data.id;
  const o = await svc.from("course_offerings").insert({ master_course_id: courseId, offering_code: OFF, offering_title: "Angkatan Pengingat", year: 2026, delivery_mode_id: mode,
    access_mode: "application-required", status: "published", learning_engine_version: "shared_v1", shared_learn_path: `/academy/course/${OFF}`, learning_model: "cohort_based",
    delivery_format: "blended", enrolment_access_rule: "approval_required", classification_source: "operator", cohort_financial_model: "fee_based",
    cohort_financial_model_source: "operator", cohort_payment_responsibility: "government_or_public_funding", cohort_payment_responsibility_source: "operator",
    completion_evaluation_required: false, required_documents: [], closing_date: jakartaDate(Date.now() + 5 * DAY) }).select("id").single();
  if (o.error) throw new Error(o.error.message);
  offeringId = o.data.id;
  await svc.from("learning_feature_flags").insert({ course_offering_id: offeringId, engine_version: "shared_v1", enabled: true });

  console.log("\n== belum mulai (terdaftar 10 hari, belum membuka modul apa pun)");
  const a = await persona("a");
  await enrol(a, 10);
  let n = await bell(a);
  const start = n.find((x) => x.id.startsWith("rem-start-"));
  check(Boolean(start) && start.targetUrl === `/academy/course/${OFF}`, `"Anda belum mulai belajar" dengan tautan ke course (${start?.title ?? "TIDAK ADA"})`);
  const dl = n.find((x) => x.id.startsWith("rem-deadline-"));
  check(Boolean(dl) && dl.body.includes("Masih 4 dari 4 modul"), `kelas ditutup 5 hari lagi: diingatkan dengan sisa modul (${dl?.title ?? "TIDAK ADA"})`);
  check(!n.some((x) => x.id.startsWith("rem-idle-")), "belum mulai: bukan pengingat tidak aktif");

  console.log(`\n== tidak aktif (2 modul selesai ${beforeSince} hari lalu, sebelum pengingat aktif)`);
  const b = await persona("b");
  const eb = await enrol(b, beforeSince + 3);
  const u1 = await progressAt(eb, "TR-01", beforeSince + 1);
  await progressAt(eb, "TR-02", beforeSince);
  check(Math.abs(new Date(u1).getTime() - Date.now() + (beforeSince + 1) * DAY) < 60_000, "waktu progres uji tersimpan apa adanya");
  n = await bell(b);
  const idle = n.find((x) => x.id.startsWith("rem-idle-"));
  check(Boolean(idle) && idle.body.includes("2 dari 4 modul"), `"Sudah 7 hari Anda tidak belajar" dengan progresnya (${idle?.body ?? "TIDAK ADA"})`);
  check(!n.some((x) => x.id.startsWith("rem-start-")), "sudah mulai: tanpa pengingat belum mulai");
  check(!n.some((x) => x.id.startsWith("rem-milestone-")), "tonggak sebelum fitur aktif tidak diumumkan");

  console.log("\n== tonggak capaian lewat jalur resmi (learning_progress_mark)");
  const c = await persona("c");
  const ec = await enrol(c, 2);
  for (const code of ["TR-01", "TR-02"]) {
    const r = await c.c.rpc("learning_progress_mark", { _enrolment_id: ec, _activity_id: `module:${code}`, _status: "completed", _progress: null });
    if (r.error) throw new Error(`learning_progress_mark: ${r.error.message}`);
  }
  n = await bell(c);
  check(n.some((x) => x.id.endsWith("-50") && x.title.startsWith("Setengah jalan")), `"Setengah jalan" setelah 2 dari 4 modul (${n.map((x) => x.id.split("-").slice(0, 2).join("-")).join(",") || "kosong"})`);
  check(!n.some((x) => /rem-(start|idle)-/.test(x.id)), "baru belajar: tanpa pengingat belum mulai/tidak aktif");
  for (const code of ["TR-03", "TR-04"]) await c.c.rpc("learning_progress_mark", { _enrolment_id: ec, _activity_id: `module:${code}`, _status: "completed", _progress: null });
  n = await bell(c);
  check(n.some((x) => x.id.endsWith("-100") && x.title.startsWith("Semua modul selesai")), "\"Semua modul selesai\" setelah 4 dari 4");

  console.log("\n== pemisahan data");
  const other = await bell(a);
  check(!other.some((x) => /-100$|-50$/.test(x.id)) && other.every((x) => x.id.includes(OFF)), "peserta A tidak menerima pengingat peserta lain");
} catch (e) {
  failed++;
  console.log("  FAIL", e.message);
} finally {
  if (offeringId) {
    const { data: ens } = await svc.from("enrolments").select("id").eq("course_offering_id", offeringId);
    const eids = (ens ?? []).map((x) => x.id);
    if (eids.length) {
      await svc.from("progress_records").delete().in("enrolment_id", eids);
      await svc.from("course_completions").delete().in("enrolment_id", eids);
    }
    await svc.from("enrolments").delete().eq("course_offering_id", offeringId);
    await svc.from("learning_feature_flags").delete().eq("course_offering_id", offeringId);
    await svc.from("course_offerings").delete().eq("id", offeringId);
  }
  if (courseId) {
    await svc.from("master_modules").delete().eq("master_course_id", courseId);
    await svc.from("master_courses").delete().eq("id", courseId);
  }
  if (created.length) await svc.from("admin_audit_log").delete().in("target_user_id", created);
  let left = 0;
  for (const id of created) if ((await svc.auth.admin.deleteUser(id)).error) left++;
  const rest = (await svc.from("master_courses").select("id", { count: "exact", head: true }).eq("course_code", COURSE)).count;
  console.log(left || rest ? `Tersisa: ${left} akun, ${rest} course uji.` : "Data uji tersisa: 0");
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

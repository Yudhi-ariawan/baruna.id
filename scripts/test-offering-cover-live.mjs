/**
 * Live test (migration 20261207060000): gambar sampul per Course Offering, through the
 * running app (npm run dev, or CONSOLE_TEST_URL) for the upload and the catalog.
 * Creates a course (with its own cover) and an offering through Program Academy drafts;
 * removes everything at the end. Run: npm run test:offering-cover-live
 */
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const stamp = Date.now();
const PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const COURSE_CODE = `tdd-cover-${stamp}`;
const OFF_CODE = `of-tdd-cover-${stamp}`;
const BUCKET = "knowledge-module-covers";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const created = [];
const paths = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const errOf = (r) => r.error?.message ?? "";

const COVER = "/src/lib/academy/program-cover.functions.ts";
const CATALOG = "/src/lib/academy/catalog.functions.ts";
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
async function uploadCover(p, draftId) {
  const res = await fetch(`${APP}/_serverFn/${fnId(COVER, "uploadProgramCover")}`, {
    method: "POST",
    headers: { "x-tsr-serverFn": "true", accept: "application/json", "content-type": "application/json", authorization: `Bearer ${p.token}` },
    body: JSON.stringify(await toJSONAsync({ data: { draftId, dataBase64: PNG } })),
  });
  const r = decode(await res.text());
  if (r.data?.path) paths.push(r.data.path);
  return r;
}
async function catalog() {
  const payload = JSON.stringify(await toJSONAsync({ data: undefined }));
  const res = await fetch(`${APP}/_serverFn/${fnId(CATALOG, "listCatalogOfferings")}?payload=${encodeURIComponent(payload)}`, {
    headers: { "x-tsr-serverFn": "true", accept: "application/json" },
  });
  return decode(await res.text()).data ?? [];
}

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-cover-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_offering_cover" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, token: s.session.access_token };
}
const draftRow = async (id) => (await svc.from("academy_program_drafts").select("*").eq("id", id).maybeSingle()).data;
const save = async (u, id, payload) => u.c.rpc("program_draft_save", { _draft_id: id, _payload: payload, _expected_updated_at: (await draftRow(id))?.updated_at });
const submit = (u, id) => u.c.rpc("program_draft_submit", { _draft_id: id });
const decide = async (u, id) => u.c.rpc("program_draft_decide", { _draft_id: id, _decision: "approve", _note: null, _expected_updated_at: (await draftRow(id))?.updated_at });

for (let i = 0; i < 3; i++) for (const f of [COVER, CATALOG]) await fetch(APP + f).catch(() => {});
let offId = null;
try {
  const operator = await persona("operator", "operator");
  const approver = await persona("approver", "approver");

  console.log("1. Master Course dengan sampul sendiri");
  const { data: cd } = await operator.c.rpc("program_draft_open", { _kind: "master_course", _target_id: null });
  const courseCover = await uploadCover(operator, cd);
  check(!courseCover.error && /^academy-courses\/[0-9a-f]{32}\.png$/.test(courseCover.data?.path ?? ""), `sampul Master Course diunggah (${courseCover.error ?? "ok"})`);
  await save(operator, cd, { course_code: COURSE_CODE, title: `TDD Cover ${stamp}`, description: "Uji sampul", language: "id", learning_template_code: "knowledge_course",
    cover_path: courseCover.data?.path, modules: [{ module_code: "TDD-V1", title: "Modul satu", learning_hours: 1 }] });
  await submit(operator, cd);
  check(!errOf(await decide(approver, cd)), "course disetujui");
  const course = (await svc.from("master_courses").select("id, cover_path").eq("course_code", COURSE_CODE).single()).data;

  console.log("2. Course Offering dengan sampul angkatan");
  const { data: od } = await operator.c.rpc("program_draft_open", { _kind: "course_offering", _target_id: null });
  const base = { master_course_id: course.id, offering_code: OFF_CODE, offering_title: `TDD Cover Offering ${stamp}`, year: 2026, delivery_mode_code: "blended_cohort",
    learning_model: "cohort_based", delivery_format: "blended", enrolment_access_rule: "registered", cohort_payment_responsibility: "government_or_public_funding",
    completion_evaluation_required: false, completion_min_attendance_pct: 75 };
  const offCover = await uploadCover(operator, od);
  check(!offCover.error && offCover.data?.path && offCover.data.path !== course.cover_path, `sampul diunggah untuk draf Course Offering (${offCover.error ?? "ok"})`);
  await save(operator, od, { ...base, cover_path: "academy-courses/00000000000000000000000000000000.png" });
  check(/program_cover_invalid/.test(errOf(await submit(operator, od))), "jalur sampul yang tidak pernah diunggah ditolak");
  await save(operator, od, { ...base, cover_path: "../luar.png" });
  check(/program_cover_invalid/.test(errOf(await submit(operator, od))), "jalur sampul berformat salah ditolak");
  await save(operator, od, { ...base, cover_path: offCover.data.path });
  check(!errOf(await submit(operator, od)) && !errOf(await decide(approver, od)), "offering dengan sampul sendiri dikirim dan disetujui");
  const off = (await svc.from("course_offerings").select("id, cover_path").eq("offering_code", OFF_CODE).single()).data;
  offId = off.id;
  check(off.cover_path === offCover.data.path, "sampul tersimpan di Course Offering");
  const ver = (await svc.from("course_offering_versions").select("snapshot").eq("course_offering_id", off.id).order("version", { ascending: false }).limit(1).single()).data;
  check(ver?.snapshot?.cover_path === offCover.data.path, "riwayat versi mencatat sampul");

  console.log("3. Katalog: sampul angkatan dulu, lalu sampul course");
  let card = (await catalog()).find((o) => o.offeringCode === OFF_CODE);
  check(card?.coverUrl?.includes(offCover.data.path), "kartu katalog memakai sampul angkatan");
  const { data: o2 } = await operator.c.rpc("program_draft_open", { _kind: "course_offering", _target_id: off.id });
  const p2 = (await draftRow(o2))?.payload;
  check(p2?.cover_path === offCover.data.path, "draf ubah dari offering tayang membawa sampulnya");
  await save(operator, o2, { ...p2, cover_path: null });
  check(!errOf(await submit(operator, o2)) && !errOf(await decide(approver, o2)), "sampul angkatan dihapus lewat draf dan disetujui");
  card = (await catalog()).find((o) => o.offeringCode === OFF_CODE);
  check(card?.coverUrl?.includes(course.cover_path) && (await svc.from("course_offerings").select("cover_path").eq("id", off.id).single()).data.cover_path === null,
    "tanpa sampul angkatan: kartu kembali memakai sampul Master Course");
  check(Boolean(errOf(await svc.from("course_offerings").update({ cover_path: "bukan/jalur.png" }).eq("id", off.id))), "batasan tabel menolak jalur sampul yang salah");
} catch (e) {
  failed++;
  console.error("  FAIL (error)", e?.message ?? e);
} finally {
  if (paths.length) await svc.storage.from(BUCKET).remove(paths);
  if (offId) {
    await svc.from("learning_feature_flags").delete().eq("course_offering_id", offId);
    await svc.from("course_offerings").delete().eq("id", offId);
  }
  await svc.from("academy_program_drafts").delete().in("created_by", created);
  await svc.from("master_modules").delete().in("master_course_id", ((await svc.from("master_courses").select("id").eq("course_code", COURSE_CODE)).data ?? []).map((x) => x.id));
  await svc.from("master_courses").delete().eq("course_code", COURSE_CODE);
  await svc.from("governance_audit_log").delete().in("actor_id", created);
  await svc.from("rbac_user_roles").delete().in("user_id", created);
  for (const id of created) {
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) console.log("  (hapus akun gagal:", error.message, ")");
  }
  console.log(`  (bersih: ${created.length} akun uji dan ${paths.length} gambar uji dihapus)`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

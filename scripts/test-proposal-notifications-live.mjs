// Live test (CATATAN_PERBAIKAN 2ec): notification gaps G2–G4 in the bell, read through
// the running DEV server (npm run dev, or CONSOLE_TEST_URL; a production build hashes
// server function ids). Drafts and requests go through the real RPCs; every decision is a
// rejection or a revision request, so nothing is published or applied. Temporary
// accounts and everything they made are deleted at the end.
// Run: npm run test:proposal-notifications-live
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const created = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const errOf = (r) => r.error?.message ?? "";

const NOTIFS = "/src/lib/notifications/notifications.functions.ts";
const fnId = (file, exp) => Buffer.from(JSON.stringify({ file: `${file}?tss-serverfn-split`, export: `${exp}_createServerFn_handler` })).toString("base64url");
async function bell(p) {
  const payload = JSON.stringify(await toJSONAsync({ data: undefined }));
  const t = await (await fetch(`${APP}/_serverFn/${fnId(NOTIFS, "listMyNotifications")}?payload=${encodeURIComponent(payload)}`,
    { headers: { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` } })).text();
  const v = fromCrossJSON(JSON.parse(t), { refs: new Map(), plugins: [] });
  if (v?.result === undefined) throw new Error(`bell: ${t.slice(0, 160)}`);
  return v.result;
}
const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-proposal-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_proposal_notifications" });
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, token: s.session.access_token };
}
const at = async (table, id) => (await svc.from(table).select("updated_at").eq("id", id).maybeSingle()).data?.updated_at;

await fetch(APP + NOTIFS); // dev mode registers the server functions once the module is loaded
try {
  const operator = await persona("operator", "operator");
  const approver = await persona("approver", "approver");
  const peserta = await persona("peserta");

  console.log("\n== G2: draf Master Course diminta perbaikan, dikirim ulang, lalu ditolak");
  const { data: d1, error: e1 } = await operator.c.rpc("program_draft_open", { _kind: "master_course", _target_id: null });
  if (e1) throw new Error(`program_draft_open: ${e1.message}`);
  const course = { course_code: `tdd-prop-${stamp}`, title: `Uji Notifikasi Program ${stamp}`, description: "Uji otomatis", language: "id",
    learning_template_code: "knowledge_course", modules: [{ module_code: "TDD-01", title: "Modul satu", learning_hours: 1 }] };
  const saveP = async () => operator.c.rpc("program_draft_save", { _draft_id: d1, _payload: course, _expected_updated_at: await at("academy_program_drafts", d1) });
  const decideP = async (decision, note) => approver.c.rpc("program_draft_decide", { _draft_id: d1, _decision: decision, _note: note, _expected_updated_at: await at("academy_program_drafts", d1) });
  await saveP();
  check(!errOf(await operator.c.rpc("program_draft_submit", { _draft_id: d1 })), "operator mengirim draf");
  check(!errOf(await decideP("request_revision", "Lengkapi deskripsi course.")), "approver meminta perbaikan");
  let n = await bell(operator);
  let rev = n.find((x) => x.id.startsWith("program-draft-decision-") && x.type === "revision_requested");
  check(Boolean(rev) && rev.title.includes(course.title) && rev.body.includes("Lengkapi deskripsi course.") && rev.targetUrl === `/governance/programs/${d1}`,
    `operator menerima "perlu diperbaiki" dengan catatan dan tautan draf (${rev?.title ?? "TIDAK ADA"})`);
  check(rev?.isRead === false, "notifikasi baru belum dibaca");
  await saveP();
  check(!errOf(await operator.c.rpc("program_draft_submit", { _draft_id: d1 })), "operator mengirim ulang");
  n = await bell(operator);
  check(n.some((x) => x.id === rev?.id), "setelah dikirim ulang, notifikasi perbaikan tetap ada di riwayat");
  check(!errOf(await decideP("reject", "Sudah ada course serupa.")), "approver menolak");
  n = await bell(operator);
  const progs = n.filter((x) => x.id.startsWith("program-draft-decision-"));
  check(progs.length === 2 && progs[0].type === "rejected" && progs[0].body === "Sudah ada course serupa." && progs[0].isLatestForSubject === true,
    `dua keputusan, yang terbaru "ditolak" di atas (${progs.map((x) => x.type).join(",")})`);
  check(!(await bell(approver)).some((x) => x.id.startsWith("program-draft-decision-")), "penyetuju tidak menerima notifikasi untuk draf orang lain");

  console.log("\n== G3: draf halaman CMS ditolak");
  const { data: c1, error: ce } = await operator.c.rpc("cms_draft_open", { _kind: "page", _target_id: null, _domain: "about" });
  if (ce) throw new Error(`cms_draft_open: ${ce.message}`);
  const page = { domain: "about", slug: `tdd-prop-${stamp}`, title_id: "Uji Notifikasi Halaman", title_en: "", summary_id: "", summary_en: "",
    blocks: [{ type: "text", heading_id: "Isi", body_id: "Teks uji notifikasi." }] };
  const sv = await operator.c.rpc("cms_draft_save", { _draft_id: c1, _payload: page, _expected_updated_at: await at("cms_drafts", c1) });
  check(!errOf(sv) && !errOf(await operator.c.rpc("cms_draft_submit", { _draft_id: c1 })), `operator menyimpan dan mengirim halaman (${errOf(sv) || "ok"})`);
  check(!errOf(await approver.c.rpc("cms_draft_decide", { _draft_id: c1, _decision: "reject", _note: "Isi belum resmi.", _expected_updated_at: await at("cms_drafts", c1) })), "approver menolak halaman");
  n = await bell(operator);
  const cms = n.find((x) => x.id.startsWith("cms-draft-decision-"));
  check(cms?.type === "rejected" && cms.title === 'Draf halaman situs ditolak: "Uji Notifikasi Halaman"' && cms.targetUrl === `/governance/cms/${c1}`,
    `operator menerima keputusan halaman CMS (${cms?.title ?? "TIDAK ADA"})`);

  console.log("\n== G3: usulan Data Master ditolak");
  const ms = await operator.c.rpc("master_change_submit", { _kind: "language_save", _payload: { code: "zz", name: "Uji" }, _summary: `Tambah bahasa uji ${stamp}` });
  const reqId = (await svc.from("master_data_change_requests").select("id").eq("requested_by", operator.id).eq("status", "pending").maybeSingle()).data?.id;
  check(!errOf(ms) && reqId, `operator mengusulkan perubahan Data Master (${errOf(ms) || "ok"})`);
  check(!errOf(await approver.c.rpc("master_change_decide", { _id: reqId, _decision: "reject", _note: "Kode bahasa tidak baku." })), "approver menolak usulan");
  n = await bell(operator);
  const md = n.find((x) => x.id === `master-data-decision-${reqId}-rejected`);
  check(md?.title === `Usulan Data Master ditolak: "Tambah bahasa uji ${stamp}"` && md.body === "Kode bahasa tidak baku.", `operator menerima keputusan Data Master (${md?.title ?? "TIDAK ADA"})`);

  console.log("\n== G4: tanda terima pendaftaran (log yang ditulis course_enrollment_apply)");
  const off = (await svc.from("course_offerings").select("offering_code, offering_title").eq("status", "published").limit(1).maybeSingle()).data;
  const logReq = async () => {
    const r = await svc.from("admin_audit_log").insert({ event_type: "course_enrollment_requested", actor_id: peserta.id, target_user_id: peserta.id,
      entity_type: "course_enrollment", entity_id: off.offering_code, after_data: { status: "pending", course_id: off.offering_code, course_title: off.offering_title } });
    if (r.error) throw new Error(`admin_audit_log: ${r.error.message}`);
  };
  await logReq();
  n = await bell(peserta);
  let rc = n.filter((x) => x.title.startsWith("Pendaftaran diterima") || x.title.startsWith("Perbaikan pendaftaran diterima"));
  check(rc.length === 1 && rc[0].title === `Pendaftaran diterima: "${off.offering_title}"` && rc[0].type === "info" && rc[0].targetUrl.includes(off.offering_code),
    `peserta menerima tanda terima dengan tautan ke course (${rc[0]?.title ?? "TIDAK ADA"})`);
  await new Promise((r) => setTimeout(r, 50));
  await logReq();
  n = await bell(peserta);
  rc = n.filter((x) => x.title.includes("diterima:"));
  check(rc.length === 2 && rc[0].title.startsWith("Perbaikan pendaftaran diterima"), "kiriman kedua tercatat sebagai perbaikan, yang pertama tetap ada");
  check(!(await bell(operator)).some((x) => x.title.includes("Pendaftaran diterima")), "tanda terima hanya untuk pendaftarnya");
} catch (e) {
  failed++;
  console.log("  FAIL (error)", e.message);
} finally {
  if (created.length) {
    await svc.from("academy_program_drafts").delete().in("created_by", created);
    await svc.from("cms_drafts").delete().in("created_by", created);
    await svc.from("master_data_change_requests").delete().in("requested_by", created);
    await svc.from("governance_audit_log").delete().in("actor_id", created);
    await svc.from("admin_audit_log").delete().in("actor_id", created);
    await svc.from("notification_reads").delete().in("user_id", created);
    await svc.from("rbac_user_roles").delete().in("user_id", created);
    let left = 0;
    for (const id of created) if ((await svc.auth.admin.deleteUser(id)).error) left++;
    const drafts = (await svc.from("academy_program_drafts").select("id", { count: "exact", head: true }).in("created_by", created)).count ?? 0;
    console.log(`\nData uji tersisa: ${left + drafts}`);
  }
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

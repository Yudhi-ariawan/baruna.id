/**
 * Live test (migrations 20261207050000 + 20261207070000): pembayaran dan sertifikat, rekonsiliasi
 * (3.3 hari 4), and the hardening of the audit (a cancelled certificate bill can be issued again,
 * bounded staff work list).
 * Creates a course and two self-paced offerings through the Program Academy drafts
 * ("Gratis belajar" and "Berbayar", accepted by the admin form now), temporary accounts,
 * enrolments, progress, bills and proof files; removes everything at the end.
 * Run: npm run test:payment-certificate-live
 */
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const stamp = Date.now();
const PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const COURSE_CODE = `tdd-paycert-${stamp}`;
const FTL = `of-tdd-paycert-ftl-${stamp}`;
const PAID = `of-tdd-paycert-paid-${stamp}`;
const BUCKET = "payment-proofs";
const created = [];
const uploaded = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const errOf = (r) => r.error?.message ?? "";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-paycert-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_payment_certificate" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c };
}
const draftRow = async (id) => (await svc.from("academy_program_drafts").select("*").eq("id", id).maybeSingle()).data;
const save = async (u, id, payload) => u.c.rpc("program_draft_save", { _draft_id: id, _payload: payload, _expected_updated_at: (await draftRow(id))?.updated_at });
const approveDraft = async (author, approver, id) => {
  const s = errOf(await author.c.rpc("program_draft_submit", { _draft_id: id }));
  if (s) return s;
  return errOf(await approver.c.rpc("program_draft_decide", { _draft_id: id, _decision: "approve", _note: null, _expected_updated_at: (await draftRow(id))?.updated_at }));
};
async function selfPaced(operator, approver, courseId, code, model) {
  const { data: id } = await operator.c.rpc("program_draft_open", { _kind: "course_offering", _target_id: null });
  await save(operator, id, { master_course_id: courseId, offering_code: code, offering_title: `TDD ${model} ${stamp}`, year: 2026,
    delivery_mode_code: "open_self_paced", learning_model: "self_paced", delivery_format: "fully_online", enrolment_access_rule: "open",
    self_paced_access_model: model, completion_evaluation_required: false, completion_min_attendance_pct: 0 });
  const err = await approveDraft(operator, approver, id);
  const row = (await svc.from("course_offerings").select("id").eq("offering_code", code).maybeSingle()).data;
  return { err, id: row?.id ?? null };
}
const bill = async (id) => (await svc.from("payment_transactions").select("*").eq("id", id).maybeSingle()).data;
async function payAndVerify(payer, verifier, b) {
  const path = `proofs/${b.id}/${Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32)}.pdf`;
  const up = await svc.storage.from(BUCKET).upload(path, new Blob(["%PDF-1.4\n% uji\n%%EOF"], { type: "application/pdf" }), { contentType: "application/pdf" });
  if (up.error) throw new Error(`upload: ${up.error.message}`);
  uploaded.push(path);
  const s = await payer.c.rpc("payment_proof_submit", { _id: b.id, _path: path, _file_name: "bukti.pdf", _reference: "TRX-UJI", _expected_updated_at: (await bill(b.id)).updated_at });
  if (s.error) throw new Error(`submit: ${s.error.message}`);
  return verifier.c.rpc("payment_verify", { _id: b.id, _decision: "verify", _note: null, _expected_updated_at: (await bill(b.id)).updated_at });
}
const finish = async (p, eid) => {
  for (const m of ["TDD-C1", "TDD-C2"]) {
    const r = await p.c.rpc("learning_progress_mark", { _enrolment_id: eid, _activity_id: `module:${m}`, _status: "completed", _progress: null });
    if (r.error) return r.error.message;
  }
  return "";
};
const completion = async (eid) => (await svc.from("course_completions").select("*").eq("enrolment_id", eid).maybeSingle()).data;
const approveCompletion = async (approver, eid) => {
  const c = await completion(eid);
  return approver.c.rpc("completion_decide", { _id: c?.id, _decision: "approve", _note: null, _expected_updated_at: c?.updated_at });
};
const certOf = async (eid) => (await svc.from("certificates").select("id, certificate_number").eq("enrolment_id", eid).maybeSingle()).data;

const offIds = [];
try {
  const operator = await persona("operator", "operator");
  const approver = await persona("approver", "approver");
  const p = await persona("peserta");

  const { data: cd } = await operator.c.rpc("program_draft_open", { _kind: "master_course", _target_id: null });
  await save(operator, cd, { course_code: COURSE_CODE, title: `TDD PayCert ${stamp}`, description: "Uji sertifikat berbayar", language: "id",
    learning_template_code: "knowledge_course", modules: [{ module_code: "TDD-C1", title: "Modul satu", learning_hours: 1 }, { module_code: "TDD-C2", title: "Modul dua", learning_hours: 1 }] });
  const ce = await approveDraft(operator, approver, cd);
  if (ce) throw new Error(`course: ${ce}`);
  const courseId = (await svc.from("master_courses").select("id").eq("course_code", COURSE_CODE).maybeSingle()).data.id;

  console.log("1. Formulir admin menerima kursus mandiri berbayar");
  const ftl = await selfPaced(operator, approver, courseId, FTL, "free_to_learn");
  check(!ftl.err && ftl.id, `"Gratis belajar" bisa dibuat dan disetujui (${ftl.err || "ok"})`);
  const paid = await selfPaced(operator, approver, courseId, PAID, "paid");
  check(!paid.err && paid.id, `"Berbayar" bisa dibuat dan disetujui (${paid.err || "ok"})`);
  offIds.push(ftl.id, paid.id);

  console.log("2. Gratis belajar: lulus dulu, sertifikat setelah biaya sertifikat lunas");
  const e1 = (await p.c.rpc("learning_enrol", { _offering_code: FTL })).data?.id;
  check(Boolean(e1) && !(await finish(p, e1)), "belajar terbuka tanpa bayar, semua modul selesai");
  let r = await approveCompletion(approver, e1);
  let c1 = await completion(e1);
  check(!r.error && c1?.status === "approved" && c1.certificate_held_reason === "certificate_payment_required" && !(await certOf(e1)),
    `kelulusan disetujui, sertifikat menunggu pembayaran (${errOf(r) || c1?.certificate_held_reason})`);
  const certBills = (await svc.from("payment_transactions").select("*").eq("course_offering_id", ftl.id)).data ?? [];
  check(certBills.length === 1 && certBills[0].payment_for === "certificate" && certBills[0].payer_type === "participant"
    && certBills[0].learner_id === p.id && certBills[0].status === "pending", "tagihan biaya sertifikat terbit otomatis untuk peserta");
  let iss = await operator.c.rpc("payment_bills_issue", { _offering_id: ftl.id });
  check(!iss.error && iss.data?.created === 0, `tombol tagihan tidak menggandakan tagihan sertifikat yang masih terbuka (${errOf(iss) || iss.data?.created})`);

  console.log("2b. Audit 7 Des: tagihan sertifikat dibatalkan tidak lagi jalan buntu");
  const cancel = await approver.c.rpc("payment_bill_cancel", { _id: certBills[0].id, _note: "Salah terbit, diganti", _expected_updated_at: certBills[0].updated_at });
  check(!cancel.error, `tagihan biaya sertifikat dibatalkan (${errOf(cancel) || "ok"})`);
  let ov = (await operator.c.rpc("payment_bills_overview", { _offering_id: ftl.id })).data;
  check(ov?.unbilled === 1, `ringkasan: 1 peserta lulus tanpa tagihan sertifikat (${ov?.unbilled})`);
  const work = (await svc.rpc("_payment_staff_work", { _uid: operator.id })).data;
  check(work?.unbilled?.some((o) => o.offeringId === ftl.id && Number(o.count) === 1), "daftar kerja dan notifikasi staf menyebut tagihan sertifikat yang perlu diterbitkan");
  iss = await operator.c.rpc("payment_bills_issue", { _offering_id: ftl.id });
  check(!iss.error && iss.data?.created === 1, `tagihan sertifikat diterbitkan ulang dari tombol tagihan (${errOf(iss) || iss.data?.created})`);
  const reissued = (await svc.from("payment_transactions").select("*").eq("course_offering_id", ftl.id).eq("status", "pending").single()).data;
  check(reissued?.payment_for === "certificate" && reissued.reference !== certBills[0].reference, "tagihan baru bernomor lain, tujuan biaya sertifikat");
  ov = (await operator.c.rpc("payment_bills_overview", { _offering_id: ftl.id })).data;
  check(ov?.unbilled === 0, "setelah terbit ulang: tidak ada lagi yang perlu ditagih");
  r = await payAndVerify(p, approver, reissued);
  c1 = await completion(e1);
  const cert1 = await certOf(e1);
  check(!r.error && r.data?.certificatesReleased === 1 && cert1?.certificate_number && c1.certificate_id === cert1.id && c1.certificate_held_reason === null,
    `biaya sertifikat lunas: sertifikat terbit otomatis (${errOf(r) || cert1?.certificate_number})`);
  const audit = (await svc.from("governance_audit_log").select("event_type").eq("subject_id", p.id)).data?.map((x) => x.event_type) ?? [];
  check(audit.includes("completion_certificate_released") && audit.includes("payment_certificate_bill_issued"), "audit: tagihan sertifikat dan penerbitan sertifikat tercatat");

  console.log("3. Berbayar: bayar dulu, belajar, lalu sertifikat langsung terbit");
  const e2 = (await p.c.rpc("learning_enrol", { _offering_code: PAID })).data?.id;
  check(/payment_verification_required/.test(await finish(p, e2)), "belum dibayar: belajar tertahan");
  check((await operator.c.rpc("payment_bills_issue", { _offering_id: paid.id })).data?.created === 1, "1 tagihan pendaftaran diterbitkan");
  const pb = (await svc.from("payment_transactions").select("*").eq("course_offering_id", paid.id).single()).data;
  r = await payAndVerify(p, approver, pb);
  check(!r.error && r.data?.certificatesReleased === 0, "tagihan lunas (belum ada sertifikat yang perlu dilepas)");
  const w2 = (await svc.rpc("_payment_staff_work", { _uid: approver.id })).data;
  check(typeof w2?.awaitingTotal === "number" && (w2.awaiting?.length ?? 0) <= 50 && w2.awaiting.length <= w2.awaitingTotal,
    `daftar bukti menunggu dibatasi 50 dengan jumlah total (${w2?.awaiting?.length}/${w2?.awaitingTotal})`);
  check(!(await finish(p, e2)), "setelah lunas: semua modul selesai");
  r = await approveCompletion(approver, e2);
  const c2 = await completion(e2);
  const cert2 = await certOf(e2);
  check(!r.error && c2?.certificate_held_reason === null && cert2?.certificate_number && c2.certificate_id === cert2.id,
    `lulus disetujui: sertifikat langsung terbit karena sudah lunas (${errOf(r) || cert2?.certificate_number})`);

  console.log("4. Rekonsiliasi");
  const rep = (u, args) => u.c.rpc("payment_transactions_report", { _from: null, _to: null, _status: null, _offering_id: null, ...args });
  check(/forbidden/.test(errOf(await rep(p, {}))), "peserta tidak bisa membuka rekonsiliasi");
  let all = (await rep(operator, {})).data;
  const mine = (all?.rows ?? []).filter((x) => x.offeringCode === FTL || x.offeringCode === PAID);
  const live = mine.filter((x) => x.status !== "cancelled");
  check(mine.length === 3 && mine.filter((x) => x.status === "cancelled").length === 1 && live.length === 2
    && live.some((x) => x.paymentFor === "certificate") && live.some((x) => x.paymentFor === "enrolment") && live.every((x) => x.status === "verified" && x.payerReference === "TRX-UJI"),
    "semua tagihan uji tampil: 1 batal, biaya sertifikat dan pendaftaran lunas dengan nomor transaksi");
  const one = (await rep(operator, { _status: "verified", _offering_id: ftl.id })).data;
  check(one?.total === 1 && one.rows[0].paymentFor === "certificate" && one.byStatus.verified?.count === 1 && one.byPurpose.certificate === 1, "filter status + offering: 1 tagihan, ringkasan sesuai");
  check((await rep(operator, { _status: "pending", _offering_id: ftl.id })).data?.total === 0, "filter status menunggu: kosong");
  const wib = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
  const tomorrow = wib(new Date(Date.now() + 86400000));
  // Verified bills only: the offering also holds the cancelled certificate bill of section 2b.
  check((await rep(operator, { _from: tomorrow, _status: "verified", _offering_id: ftl.id })).data?.total === 0
    && (await rep(operator, { _to: wib(new Date()), _status: "verified", _offering_id: ftl.id })).data?.total === 1,
    "filter periode (WIB): besok kosong, sampai hari ini 1");
  check(/payment_period_invalid/.test(errOf(await rep(operator, { _from: tomorrow, _to: wib(new Date()) }))), "periode terbalik ditolak");
  check(/payment_status_invalid/.test(errOf(await rep(operator, { _status: "lunas" }))), "status tidak dikenal ditolak");
} catch (e) {
  failed++;
  console.error("  FAIL (error)", e?.message ?? e);
} finally {
  if (uploaded.length) await svc.storage.from(BUCKET).remove(uploaded);
  const ids = offIds.filter(Boolean);
  const extra = (await svc.from("course_offerings").select("id").in("offering_code", [FTL, PAID])).data ?? [];
  const all = [...new Set([...ids, ...extra.map((x) => x.id)])];
  if (all.length) {
    const eids = ((await svc.from("enrolments").select("id").in("course_offering_id", all)).data ?? []).map((x) => x.id);
    await svc.from("course_completions").delete().in("course_offering_id", all);
    await svc.from("certificates").delete().in("course_offering_id", all);
    await svc.from("payment_transactions").delete().in("course_offering_id", all);
    if (eids.length) await svc.from("progress_records").delete().in("enrolment_id", eids);
    await svc.from("enrolments").delete().in("course_offering_id", all);
    await svc.from("course_offerings").delete().in("id", all);
  }
  await svc.from("academy_program_drafts").delete().in("created_by", created);
  await svc.from("master_courses").delete().eq("course_code", COURSE_CODE);
  await svc.from("governance_audit_log").delete().in("actor_id", created);
  await svc.from("governance_audit_log").delete().in("subject_id", created);
  await svc.from("rbac_user_roles").delete().in("user_id", created);
  for (const id of created) {
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) console.log("  (hapus akun gagal:", error.message, ")");
  }
  const rest = (await svc.from("course_offerings").select("id", { count: "exact", head: true }).in("offering_code", [FTL, PAID])).count;
  console.log(`  (bersih: ${created.length} akun uji dihapus, offering uji tersisa ${rest ?? 0})`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

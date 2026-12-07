/**
 * Live test (migrations 20261207030000 + 20261207040000): bukti bayar, verifikasi, akses belajar
 * hanya setelah lunas, dan notifikasi (3.3 hari 3),
 * through the running app (npm run dev, or CONSOLE_TEST_URL) for the signed upload.
 * Creates a course, a cost-sharing offering, temporary accounts, enrolments, bills and proof
 * files; removes everything at the end. Run: npm run test:payment-proof-live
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
const COURSE_CODE = `tdd-proof-${stamp}`;
const OFF_CODE = `of-tdd-proof-${stamp}`;
const BUCKET = "payment-proofs";
const created = [];
const uploaded = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const errOf = (r) => r.error?.message ?? "";

// ------------------------------------------------------------- app server functions
const BILLING = "/src/lib/academy/billing.functions.ts";
const NOTIF = "/src/lib/notifications/notifications.functions.ts";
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
async function bell(p) {
  const payload = JSON.stringify(await toJSONAsync({ data: undefined }));
  const res = await fetch(`${APP}/_serverFn/${fnId(NOTIF, "listMyNotifications")}?payload=${encodeURIComponent(payload)}`, {
    headers: { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` },
  });
  return decode(await res.text()).data ?? [];
}
async function post(p, exp, data) {
  const res = await fetch(`${APP}/_serverFn/${fnId(BILLING, exp)}`, {
    method: "POST",
    headers: { "x-tsr-serverFn": "true", accept: "application/json", "content-type": "application/json", authorization: `Bearer ${p.token}` },
    body: JSON.stringify(await toJSONAsync({ data })),
  });
  return decode(await res.text());
}
const pdf = (kb = 2) => new Blob([`%PDF-1.4\n% bukti bayar uji ${"x".repeat(kb * 1024)}\n%%EOF`], { type: "application/pdf" });

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-proof-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_payment_proof" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, token: s.session.access_token };
}
const draftRow = async (id) => (await svc.from("academy_program_drafts").select("*").eq("id", id).maybeSingle()).data;
const save = async (u, id, payload) => u.c.rpc("program_draft_save", { _draft_id: id, _payload: payload, _expected_updated_at: (await draftRow(id))?.updated_at });
const approveDraft = async (author, approver, id) => {
  const s = errOf(await author.c.rpc("program_draft_submit", { _draft_id: id }));
  if (s) throw new Error(`submit: ${s}`);
  const d = errOf(await approver.c.rpc("program_draft_decide", { _draft_id: id, _decision: "approve", _note: null, _expected_updated_at: (await draftRow(id))?.updated_at }));
  if (d) throw new Error(`approve: ${d}`);
};
const bill = async (id) => (await svc.from("payment_transactions").select("*").eq("id", id).maybeSingle()).data;
/** Upload like the browser: signed URL from the app, then upload with the user's client. */
async function uploadAs(p, b, blob, name) {
  const prep = await post(p, "createPaymentProofUpload", { billId: b.id, fileName: name, size: blob.size, contentType: blob.type });
  if (prep.error) return { error: prep.error };
  const { error } = await p.c.storage.from(BUCKET).uploadToSignedUrl(prep.data.path, prep.data.token, blob, { contentType: prep.data.contentType });
  uploaded.push(prep.data.path);
  return error ? { error: error.message } : { path: prep.data.path };
}
const submit = async (p, b, path, ref = null) => p.c.rpc("payment_proof_submit", { _id: b.id, _path: path, _file_name: "bukti.pdf", _reference: ref, _expected_updated_at: (await bill(b.id)).updated_at });
const decide = async (p, b, decision, note = null) => p.c.rpc("payment_verify", { _id: b.id, _decision: decision, _note: note, _expected_updated_at: (await bill(b.id)).updated_at });
const learn = (p, enrolmentId) => p.c.rpc("learning_progress_mark", { _enrolment_id: enrolmentId, _activity_id: "aktivitas-uji", _status: "completed" });

for (let i = 0; i < 3; i++) for (const f of [BILLING, NOTIF]) await fetch(APP + f).catch(() => {}); // dev mode registers the server functions
let offId = null;
try {
  const operator = await persona("operator", "operator");
  const approver1 = await persona("approver1", "approver");
  const approver2 = await persona("approver2", "approver");
  const a = await persona("pesertaa");
  const b = await persona("pesertab");

  const { data: cd } = await operator.c.rpc("program_draft_open", { _kind: "master_course", _target_id: null });
  await save(operator, cd, { course_code: COURSE_CODE, title: `TDD Proof ${stamp}`, description: "Uji bukti bayar", language: "id",
    learning_template_code: "knowledge_course", modules: [{ module_code: "TDD-P1", title: "Modul satu", learning_hours: 2 }] });
  await approveDraft(operator, approver1, cd);
  const courseId = (await svc.from("master_courses").select("id").eq("course_code", COURSE_CODE).maybeSingle()).data.id;
  const { data: od } = await operator.c.rpc("program_draft_open", { _kind: "course_offering", _target_id: null });
  await save(operator, od, { master_course_id: courseId, offering_code: OFF_CODE, offering_title: `TDD Proof Offering ${stamp}`, year: 2026,
    delivery_mode_code: "blended_cohort", learning_model: "cohort_based", delivery_format: "blended", enrolment_access_rule: "registered",
    completion_evaluation_required: false, completion_min_attendance_pct: 75, cohort_payment_responsibility: "cost_sharing",
    payer_name: "Pemprov Uji", participant_share_percent: 40 });
  await approveDraft(operator, approver1, od);
  offId = (await svc.from("course_offerings").select("id").eq("offering_code", OFF_CODE).maybeSingle()).data.id;
  const { data: ea } = await svc.from("enrolments").insert({ user_id: a.id, course_offering_id: offId }).select("id").single();
  const { data: eb } = await svc.from("enrolments").insert({ user_id: b.id, course_offering_id: offId }).select("id").single();

  console.log("1. Akses belajar sebelum dan sesudah tagihan");
  // Temuan uji manual 7 Des: before the bills are issued, a paid course must stay closed too.
  check(/payment_verification_required/.test(errOf(await learn(a, ea.id))), "course berbayar, tagihan belum diterbitkan: belajar tertahan");
  const work0 = (await svc.rpc("_payment_staff_work", { _uid: operator.id })).data;
  check(work0?.unbilled?.some((o) => o.offeringId === offId && Number(o.count) === 4), "daftar kerja operator: 4 tagihan belum diterbitkan");
  check((await bell(operator)).some((n) => /Peserta belum ditagih/.test(n.title) && n.targetUrl === "/governance/billing"), "notifikasi operator: peserta belum ditagih");
  await operator.c.rpc("payment_bills_issue", { _offering_id: offId });
  check(!(await svc.rpc("_payment_staff_work", { _uid: operator.id })).data?.unbilled?.some((o) => o.offeringId === offId), "setelah terbit: tidak ada lagi yang belum ditagih");
  check((await bell(a)).filter((n) => /Tagihan diterbitkan/.test(n.title) && n.targetUrl === `/academy/course/${OFF_CODE}`).length === 2, "notifikasi peserta A: 2 tagihan diterbitkan");
  const rows = (await svc.from("payment_transactions").select("*").eq("course_offering_id", offId)).data ?? [];
  const aPart = rows.find((x) => x.learner_id === a.id && x.payer_type === "participant");
  const aSpon = rows.find((x) => x.learner_id === a.id && x.payer_type === "sponsor");
  check(rows.length === 4 && aPart && aSpon, "4 tagihan diterbitkan (2 peserta x 2 pihak)");
  check(/payment_verification_required/.test(errOf(await learn(a, ea.id))), "tagihan belum lunas: progres belajar ditolak");

  console.log("2. Unggah dan kirim bukti");
  check(Boolean((await uploadAs(b, aPart, pdf(), "bukti.pdf")).error), "peserta lain tidak bisa menyiapkan unggahan untuk tagihan A");
  check(Boolean((await uploadAs(a, aPart, new Blob(["x"], { type: "application/msword" }), "bukti.doc")).error), "berkas Word ditolak saat menyiapkan unggahan");
  check(/payment_proof_invalid/.test(errOf(await submit(a, aPart, `proofs/${aPart.id}/${"0".repeat(32)}.pdf`))), "jalur berkas yang tidak pernah diunggah ditolak");
  check(/payment_proof_invalid/.test(errOf(await submit(a, aPart, `proofs/${aSpon.id}/${"0".repeat(32)}.pdf`))), "jalur milik tagihan lain ditolak");
  const big = `proofs/${aPart.id}/${"b".repeat(32)}.png`;
  await svc.storage.from(BUCKET).upload(big, new Blob([new Uint8Array(2 * 1024 * 1024 + 10)], { type: "image/png" }), { contentType: "image/png" });
  uploaded.push(big);
  check(/payment_proof_invalid/.test(errOf(await submit(a, aPart, big))), "gambar lebih dari 2 MB ditolak database");
  const up1 = await uploadAs(a, aPart, pdf(), "bukti-transfer.pdf");
  check(!up1.error, `peserta mengunggah PDF lewat URL bertanda tangan (${up1.error ?? "ok"})`);
  check(/payment_not_found/.test(errOf(await submit(b, aPart, up1.path))), "peserta lain tidak bisa mengirim bukti untuk tagihan A");
  check(/payment_stale/.test(errOf(await a.c.rpc("payment_proof_submit", { _id: aPart.id, _path: up1.path, _file_name: "x.pdf", _reference: null, _expected_updated_at: "2000-01-01T00:00:00Z" }))), "data lama ditolak");
  check(!errOf(await submit(a, aPart, up1.path, "TRX-001")), "peserta mengirim bukti dengan nomor transaksi");
  let r = await bill(aPart.id);
  check(r.status === "paid" && r.paid_by === a.id && r.proof_mime === "application/pdf" && r.payer_reference === "TRX-001" && r.proof_size > 0, "status bukti dikirim, berkas dan pengirim tercatat");
  check(/payment_proof_not_expected/.test(errOf(await submit(a, aPart, up1.path))), "bukti kedua saat sedang diperiksa ditolak");
  check(/payment_proof_under_review/.test(errOf(await svc.from("payment_transactions").update({ proof_path: big }).eq("id", aPart.id))), "bukti yang sedang diperiksa tidak bisa ditukar");
  check(!errOf(await a.c.rpc("payment_proof_path", { _id: aPart.id })) && /payment_not_found/.test(errOf(await b.c.rpc("payment_proof_path", { _id: aPart.id })))
    && !errOf(await operator.c.rpc("payment_proof_path", { _id: aPart.id })), "bukti hanya bisa dibuka pemilik dan pengelola");
  check(/payment_verification_required/.test(errOf(await learn(a, ea.id))), "bukti terkirim tetapi belum diverifikasi: belajar masih tertahan");
  check((await bell(approver1)).some((n) => /Bukti bayar menunggu verifikasi/.test(n.title) && n.body.includes(aPart.reference)), "notifikasi approver: bukti menunggu verifikasi");

  console.log("3. Verifikasi: tolak, kirim ulang, lunas");
  check(/forbidden/.test(errOf(await decide(operator, aPart, "verify"))), "operator tidak bisa memverifikasi");
  check(/payment_note_required/.test(errOf(await decide(approver1, aPart, "reject", "x"))), "menolak wajib alasan");
  check(!errOf(await decide(approver1, aPart, "reject", "Nominal transfer tidak sesuai")), "approver menolak bukti dengan alasan");
  r = await bill(aPart.id);
  check(r.status === "rejected" && r.decision_note === "Nominal transfer tidak sesuai", "status ditolak dengan alasan");
  const mine = (await a.c.from("payment_transactions").select("status, decision_note").eq("id", aPart.id).single()).data;
  check(mine?.status === "rejected" && mine.decision_note === "Nominal transfer tidak sesuai", "peserta melihat alasan penolakan");
  check((await bell(a)).some((n) => /Bukti bayar ditolak/.test(n.title) && n.body.includes("Nominal transfer tidak sesuai")), "notifikasi peserta: bukti ditolak beserta alasannya");
  const up2 = await uploadAs(a, aPart, pdf(3), "bukti-baru.pdf");
  check(!up2.error && !errOf(await submit(a, aPart, up2.path, "TRX-002")), "peserta mengirim ulang bukti baru");
  r = await bill(aPart.id);
  check(r.status === "paid" && r.decision_note === null && r.payer_reference === "TRX-002", "kembali menunggu verifikasi, catatan lama dikosongkan");
  check(!errOf(await decide(approver1, aPart, "verify")), "approver memverifikasi: lunas");
  check((await bill(aPart.id)).status === "verified", "tagihan peserta lunas");
  check(/payment_verification_required/.test(errOf(await learn(a, ea.id))), "tagihan sponsor belum lunas: belajar masih tertahan");

  console.log("4. Empat mata dan unggahan atas nama pembayar");
  const up3 = await uploadAs(approver2, aSpon, pdf(), "transfer-sponsor.pdf");
  check(!up3.error && !errOf(await submit(approver2, aSpon, up3.path)), "approver mengunggah bukti sponsor atas nama pembayar");
  check(/payment_self_verification_forbidden/.test(errOf(await decide(approver2, aSpon, "verify"))), "pengirim bukti tidak bisa memverifikasinya sendiri");
  const ov = (await approver2.c.rpc("payment_bills_overview", { _offering_id: offId })).data;
  const item = ov?.items?.find((x) => x.id === aSpon.id);
  check(ov?.canVerify === true && item?.hasProof === true && item.mine === true && item.proofName === "bukti.pdf", "konsol: bukti ada dan ditandai milik pengirim");
  const w2 = (await svc.rpc("_payment_staff_work", { _uid: approver2.id })).data;
  const w1 = (await svc.rpc("_payment_staff_work", { _uid: approver1.id })).data;
  check(!w2?.awaiting?.some((x) => x.id === aSpon.id) && w1?.awaiting?.some((x) => x.id === aSpon.id), "bukti kiriman sendiri tidak masuk daftar verifikasi pengirimnya, tetapi masuk daftar approver lain");
  check(!errOf(await decide(approver1, aSpon, "verify")), "approver lain memverifikasi bukti sponsor");
  check(/activity_not_in_course/.test(errOf(await learn(a, ea.id))), "semua tagihan A lunas: belajar terbuka");
  check(/payment_verification_required/.test(errOf(await learn(b, eb.id))), "peserta B (belum bayar) tetap tertahan");
  check((await bell(a)).filter((n) => /Pembayaran lunas/.test(n.title)).length === 2, "notifikasi peserta A: 2 pembayaran lunas");

  console.log("5. Tagihan lunas terkunci, audit");
  check(/payment_verified_final/.test(errOf(await svc.from("payment_transactions").update({ proof_name: "ganti.pdf" }).eq("id", aPart.id))), "bukti tagihan lunas tidak bisa diubah");
  check(/payment_not_awaiting_verification/.test(errOf(await decide(approver2, aPart, "reject", "Batalkan lunas"))), "tagihan lunas tidak bisa ditolak lagi");
  const audit = (await svc.from("governance_audit_log").select("event_type").in("actor_id", created)).data?.map((x) => x.event_type) ?? [];
  check(["payment_proof_submitted", "payment_rejected", "payment_verified"].every((e) => audit.includes(e)), "audit: bukti dikirim, ditolak, dan diverifikasi tercatat");
} catch (e) {
  failed++;
  console.error("  FAIL (error)", e?.message ?? e);
} finally {
  if (uploaded.length) await svc.storage.from(BUCKET).remove(uploaded);
  if (offId) {
    await svc.from("payment_transactions").delete().eq("course_offering_id", offId);
    await svc.from("progress_records").delete().in("enrolment_id", ((await svc.from("enrolments").select("id").eq("course_offering_id", offId)).data ?? []).map((x) => x.id));
    await svc.from("enrolments").delete().eq("course_offering_id", offId);
    await svc.from("course_offerings").delete().eq("id", offId);
  }
  await svc.from("academy_program_drafts").delete().in("created_by", created);
  await svc.from("master_courses").delete().eq("course_code", COURSE_CODE);
  await svc.from("governance_audit_log").delete().in("actor_id", created);
  await svc.from("rbac_user_roles").delete().in("user_id", created);
  for (const id of created) {
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) console.log("  (hapus akun gagal:", error.message, ")");
  }
  const left = (await svc.storage.from(BUCKET).list(`proofs`)).data?.length ?? 0;
  console.log(`  (bersih: ${created.length} akun uji dihapus, berkas uji dihapus; folder proofs berisi ${left} entri)`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

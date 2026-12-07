/**
 * Live test (migration 20261207020000): tagihan Course Offering (3.3 hari 2).
 * Creates a course, a cost-sharing offering and an institution-paid offering through the
 * Program Academy drafts, temporary accounts and enrolments; removes everything at the end.
 * Run: npm run test:payment-bills-live
 */
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const stamp = Date.now();
const PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const COURSE_CODE = `tdd-bill-${stamp}`;
const SHARE_CODE = `of-tdd-bill-share-${stamp}`;
const INST_CODE = `of-tdd-bill-inst-${stamp}`;
const created = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const errOf = (r) => r.error?.message ?? "";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role, organization = "KKP") {
  const email = `tdd-bill-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization, job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_payment_bills" });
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
  if (s) throw new Error(`submit: ${s}`);
  const d = errOf(await approver.c.rpc("program_draft_decide", { _draft_id: id, _decision: "approve", _note: null, _expected_updated_at: (await draftRow(id))?.updated_at }));
  if (d) throw new Error(`approve: ${d}`);
};
async function makeOffering(operator, approver, courseId, code, scheme) {
  const { data: id } = await operator.c.rpc("program_draft_open", { _kind: "course_offering", _target_id: null });
  await save(operator, id, { master_course_id: courseId, offering_code: code, offering_title: `TDD Bill ${code}`, year: 2026,
    delivery_mode_code: "blended_cohort", learning_model: "cohort_based", delivery_format: "blended", enrolment_access_rule: "registered",
    completion_evaluation_required: false, completion_min_attendance_pct: 75, ...scheme });
  await approveDraft(operator, approver, id);
  return (await svc.from("course_offerings").select("id").eq("offering_code", code).maybeSingle()).data.id;
}
const enrol = async (userId, offeringId, status = "enrolled") => {
  const { error } = await svc.from("enrolments").insert({ user_id: userId, course_offering_id: offeringId, enrolment_status: status });
  if (error) throw new Error(`enrol: ${error.message}`);
};
const bills = async (offeringId) => (await svc.from("payment_transactions").select("*").eq("course_offering_id", offeringId).order("reference")).data ?? [];

let shareId = null, instId = null;
try {
  const operator = await persona("operator", "operator");
  const approver = await persona("approver", "approver");
  const a = await persona("pesertaa", null, "Dinas KP Maluku (profil)");
  const b = await persona("pesertab", null, "Universitas Pattimura");
  const c = await persona("pesertac");
  // A has official biodata (name + institution); B only a profile.
  const { error: be } = await a.c.rpc("participant_biodata_save", { _biodata: {
    nama: "Andi Peserta, S.Pi", nip: "198001012005011001", tempatLahir: "Ambon", tanggalLahir: "1985-02-03", jenisKelamin: "Laki-laki", agama: "Islam",
    jabatan: "Penyuluh", pangkatGolongan: "III/c", pendidikanTerakhir: "S1", noHp: "+6281234567890", unitEselon1: "BPPSDM KP",
    instansiUnitKerja: "Dinas Kelautan dan Perikanan Provinsi Maluku", alamatKantor: "Jl. Uji 1", provinsi: "Maluku", kabupatenKota: "Kota Ambon", fotoUrl: null,
  }, _source: "academy_biodata_peserta" });
  if (be) throw new Error(`biodata: ${be.message}`);

  const { data: cd } = await operator.c.rpc("program_draft_open", { _kind: "master_course", _target_id: null });
  await save(operator, cd, { course_code: COURSE_CODE, title: `TDD Bill ${stamp}`, description: "Uji tagihan", language: "id",
    learning_template_code: "knowledge_course", modules: [{ module_code: "TDD-B1", title: "Modul satu", learning_hours: 2 }] });
  await approveDraft(operator, approver, cd);
  const courseId = (await svc.from("master_courses").select("id").eq("course_code", COURSE_CODE).maybeSingle()).data.id;
  shareId = await makeOffering(operator, approver, courseId, SHARE_CODE, { cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov Uji", participant_share_percent: 40 });
  instId = await makeOffering(operator, approver, courseId, INST_CODE, { cohort_payment_responsibility: "institution" });
  await enrol(a.id, shareId); await enrol(b.id, shareId); await enrol(c.id, shareId, "withdrawn");
  await enrol(a.id, instId); await enrol(b.id, instId);

  console.log("1. Hak akses dan daftar offering berbayar");
  check(/forbidden/.test(errOf(await a.c.rpc("payment_bills_issue", { _offering_id: shareId }))), "peserta tidak bisa menerbitkan tagihan");
  check(/forbidden/.test(errOf(await a.c.rpc("payment_billable_offerings"))), "peserta tidak bisa membuka daftar tagihan");
  const list = (await operator.c.rpc("payment_billable_offerings")).data ?? [];
  const ids = new Set(list.map((o) => o.id));
  check(ids.has(shareId) && ids.has(instId) && list.every((o) => o.profile.requiresBilling), "daftar berisi offering berbayar saja (berbagi biaya, instansi)");
  const gov = (await svc.from("course_offerings").select("id").eq("cohort_payment_responsibility", "government_or_public_funding").limit(1).maybeSingle()).data;
  check(!gov || /payment_not_required/.test(errOf(await operator.c.rpc("payment_bills_issue", { _offering_id: gov.id }))), "offering dana pemerintah tidak bisa ditagih");

  console.log("2. Terbitkan tagihan berbagi biaya");
  let ov = (await operator.c.rpc("payment_bills_overview", { _offering_id: shareId })).data;
  check(ov?.unbilled === 4 && ov.canCancel === false, `sebelum terbit: 4 tagihan tertunda (2 peserta x 2 pihak), operator tidak bisa membatalkan (${ov?.unbilled})`);
  // Two issuers at once (double click / two admins): still one bill per participant and party.
  const [r1, r2] = await Promise.all([operator.c.rpc("payment_bills_issue", { _offering_id: shareId }), approver.c.rpc("payment_bills_issue", { _offering_id: shareId })]);
  check(!r1.error && !r2.error && r1.data.created + r2.data.created === 4, `dua penerbit bersamaan: total 4 tagihan (${errOf(r1) || errOf(r2) || `${r1.data.created}+${r2.data.created}`})`);
  let rows = await bills(shareId);
  check(rows.length === 4 && !rows.some((x) => x.learner_id === c.id), "4 tagihan, peserta yang mengundurkan diri tidak ditagih");
  const ofA = rows.filter((x) => x.learner_id === a.id);
  const pA = ofA.find((x) => x.payer_type === "participant"), sA = ofA.find((x) => x.payer_type === "sponsor");
  check(pA?.share_percent === 40 && pA.payer_name === "Andi Peserta, S.Pi" && sA?.share_percent === 60 && sA.payer_name === "Pemprov Uji",
    "peserta A: 40% atas nama biodata, sponsor 60% atas nama Pemprov Uji");
  check(rows.every((x) => x.status === "pending" && x.amount === null && x.currency === "IDR" && /tarif resmi/.test(x.instructions ?? "")), "status menunggu, nominal kosong (tarif belum ada), instruksi tertulis");
  const wib = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric" }).format(new Date());
  check(rows.every((x) => new RegExp(`^BRN-${wib}-\\d{6}$`).test(x.reference)) && new Set(rows.map((x) => x.reference)).size === 4, `nomor referensi BRN-${wib}-NNNNNN, unik`);
  const again = (await operator.c.rpc("payment_bills_issue", { _offering_id: shareId })).data;
  check(again?.created === 0 && again.existing === 4 && (await bills(shareId)).length === 4, "terbitkan ulang aman: tidak ada tagihan ganda");

  console.log("3. Tagihan ke instansi peserta");
  check((await operator.c.rpc("payment_bills_issue", { _offering_id: instId })).data?.created === 2, "2 tagihan instansi diterbitkan");
  const inst = await bills(instId);
  check(inst.find((x) => x.learner_id === a.id)?.payer_name === "Dinas Kelautan dan Perikanan Provinsi Maluku"
    && inst.find((x) => x.learner_id === b.id)?.payer_name === "Universitas Pattimura" && inst.every((x) => x.payer_type === "institution" && x.share_percent === 100),
    "nama instansi dari biodata (A) atau profil (B), 100%");

  console.log("4. Peserta melihat tagihannya sendiri saja");
  const mine = (await a.c.from("payment_transactions").select("reference, learner_id")).data ?? [];
  check(mine.length === 3 && mine.every((x) => x.learner_id === a.id), `peserta A melihat 3 tagihannya sendiri (${mine.length})`);
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  check(((await anon.from("payment_transactions").select("id")).data ?? []).length === 0, "pengunjung tanpa login tidak melihat tagihan");
  check(Boolean((await a.c.from("payment_transactions").update({ status: "verified" }).eq("id", pA.id).select("id")).error)
    || (await bills(shareId)).find((x) => x.id === pA.id)?.status === "pending", "peserta tidak bisa mengubah status tagihannya sendiri");
  check(Boolean((await a.c.from("payment_transactions").insert({ reference: "PALSU", course_offering_id: shareId, payer_type: "participant", payment_for: "enrolment", share_percent: 100 })).error),
    "peserta tidak bisa membuat tagihan sendiri");

  console.log("5. Batalkan tagihan");
  const bB = rows.find((x) => x.learner_id === b.id && x.payer_type === "participant");
  check(/forbidden/.test(errOf(await operator.c.rpc("payment_bill_cancel", { _id: bB.id, _note: "Peserta mundur", _expected_updated_at: bB.updated_at }))), "operator tidak bisa membatalkan");
  check(/payment_note_required/.test(errOf(await approver.c.rpc("payment_bill_cancel", { _id: bB.id, _note: "x", _expected_updated_at: bB.updated_at }))), "alasan wajib");
  check(/payment_stale/.test(errOf(await approver.c.rpc("payment_bill_cancel", { _id: bB.id, _note: "Peserta mundur", _expected_updated_at: "2000-01-01T00:00:00Z" }))), "data lama ditolak");
  check(!errOf(await approver.c.rpc("payment_bill_cancel", { _id: bB.id, _note: "Peserta mundur", _expected_updated_at: bB.updated_at })), "approver membatalkan dengan alasan");
  const cancelled = (await bills(shareId)).find((x) => x.id === bB.id);
  check(cancelled?.status === "cancelled" && cancelled.decision_note === "Peserta mundur" && cancelled.decided_by === approver.id, "tercatat dibatalkan, alasan dan pemutus");
  check(/payment_not_cancellable/.test(errOf(await approver.c.rpc("payment_bill_cancel", { _id: bB.id, _note: "Ulang lagi", _expected_updated_at: cancelled.updated_at }))), "tagihan batal tidak bisa dibatalkan lagi");
  ov = (await operator.c.rpc("payment_bills_overview", { _offering_id: shareId })).data;
  check(ov?.unbilled === 1 && ov.counts.cancelled === 1 && ov.counts.pending === 3, "ringkasan: 1 belum ditagih, 1 batal, 3 menunggu");
  check((await operator.c.rpc("payment_bills_issue", { _offering_id: shareId })).data?.created === 1, "tagihan yang dibatalkan bisa diterbitkan ulang (nomor baru)");

  console.log("6. Penjaga status di database");
  check(/payment_status_transition_invalid/.test(errOf(await svc.from("payment_transactions").update({ status: "verified" }).eq("id", pA.id))), "menunggu -> lunas langsung ditolak");
  check(/payment_field_immutable/.test(errOf(await svc.from("payment_transactions").update({ reference: "BRN-UBAH" }).eq("id", pA.id))), "nomor referensi tidak bisa diubah");
  check(/payment_field_immutable/.test(errOf(await svc.from("payment_transactions").update({ share_percent: 50 }).eq("id", pA.id))), "porsi tidak bisa diubah");
  check(!errOf(await svc.from("payment_transactions").update({ status: "paid", paid_at: new Date().toISOString(), proof_path: "proofs/uji/bukti.pdf" }).eq("id", pA.id)), "menunggu -> bukti dikirim");
  check(/payment_amount_locked/.test(errOf(await svc.from("payment_transactions").update({ amount: 100000 }).eq("id", pA.id))), "nominal terkunci setelah bukti dikirim");
  check(!errOf(await svc.from("payment_transactions").update({ status: "verified", decided_by: approver.id, decided_at: new Date().toISOString() }).eq("id", pA.id)), "bukti dikirim -> lunas");
  check(/payment_verified_final/.test(errOf(await svc.from("payment_transactions").update({ decision_note: "ubah" }).eq("id", pA.id))), "tagihan lunas tidak bisa diubah");
  check(/payment_status_transition_invalid/.test(errOf(await svc.from("payment_transactions").update({ status: "cancelled" }).eq("id", pA.id))), "tagihan lunas tidak bisa dibatalkan");
  const audit = (await svc.from("governance_audit_log").select("event_type").in("actor_id", created)).data?.map((x) => x.event_type) ?? [];
  check(audit.includes("payment_bills_issued") && audit.includes("payment_bill_cancelled"), "audit trail: terbit dan batal tercatat");

  console.log("7. Penghapusan akun tidak terhalang tagihan");
  await svc.from("governance_audit_log").delete().eq("actor_id", approver.id);
  await svc.from("rbac_user_roles").delete().eq("user_id", approver.id);
  const del = await svc.auth.admin.deleteUser(approver.id);
  const after = (await bills(shareId)).find((x) => x.id === pA.id);
  check(!del.error && after?.status === "verified" && after.decided_by === null, `akun pemutus dihapus; tagihan lunas tetap, pemutus dikosongkan (${del.error?.message ?? "ok"})`);
  if (!del.error) created.splice(created.indexOf(approver.id), 1);
} catch (e) {
  failed++;
  console.error("  FAIL (error)", e?.message ?? e);
} finally {
  const offs = (await svc.from("course_offerings").select("id").in("offering_code", [SHARE_CODE, INST_CODE])).data ?? [];
  const offIds = offs.map((x) => x.id);
  if (offIds.length) {
    await svc.from("payment_transactions").delete().in("course_offering_id", offIds);
    await svc.from("enrolments").delete().in("course_offering_id", offIds);
    await svc.from("course_offerings").delete().in("id", offIds);
  }
  await svc.from("academy_program_drafts").delete().in("created_by", created);
  await svc.from("master_courses").delete().eq("course_code", COURSE_CODE);
  await svc.from("governance_audit_log").delete().in("actor_id", created);
  await svc.from("rbac_user_roles").delete().in("user_id", created);
  for (const id of created) {
    await svc.from("participant_biodata").delete().eq("user_id", id);
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) console.log("  (hapus akun gagal:", error.message, ")");
  }
  const rest = (await svc.from("course_offerings").select("id", { count: "exact", head: true }).in("offering_code", [SHARE_CODE, INST_CODE])).count;
  console.log(`  (bersih: akun uji dihapus, offering uji tersisa ${rest ?? 0})`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

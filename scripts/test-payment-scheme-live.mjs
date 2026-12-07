/**
 * Live test (migration 20261207010000): skema pembayaran Course Offering (3.3 hari 1).
 * - public.offering_payment_profile sama persis dengan paymentProfile (TS) untuk semua model;
 * - aturan nama pembayar dan porsi peserta di draf Course Offering (_program_offering_problem);
 * - offering berbagi biaya disetujui dan tersimpan; batasan tabel menolak tulis langsung yang salah;
 * - setelah ada pendaftar: porsi peserta terkunci, nama pembayar tetap bisa dibetulkan.
 * WRITES test data (accounts @example.test, course "tdd-pay-<stamp>", offering, drafts) and
 * removes everything at the end. Run: npm run test:payment-scheme-live
 */
import { createClient } from "@supabase/supabase-js";
import { paymentProfile } from "../src/lib/academy/payment-scheme.ts";

const URL_ = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const stamp = Date.now();
const PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const COURSE_CODE = `tdd-pay-${stamp}`;
const OFFERING_CODE = `of-tdd-pay-${stamp}`;
const created = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const errOf = (r) => r.error?.message ?? "";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-pay-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_payment_scheme" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c };
}
const draftRow = async (id) => (await svc.from("academy_program_drafts").select("*").eq("id", id).maybeSingle()).data;
const save = async (u, id, payload) => u.c.rpc("program_draft_save", { _draft_id: id, _payload: payload, _expected_updated_at: (await draftRow(id))?.updated_at });
const submit = (u, id) => u.c.rpc("program_draft_submit", { _draft_id: id });
const decide = async (u, id, decision) => u.c.rpc("program_draft_decide", { _draft_id: id, _decision: decision, _note: null, _expected_updated_at: (await draftRow(id))?.updated_at });

try {
  console.log("1. Aturan database sama dengan aturan aplikasi (offering_payment_profile)");
  const cases = [
    ["self_paced", "free", null, null, null], ["self_paced", "paid", null, null, null], ["self_paced", "free_to_learn", null, null, null],
    ["self_paced", null, null, null, null], ["cohort_based", null, "participant", null, null], ["cohort_based", null, "institution", null, null],
    ["cohort_based", null, "sponsor_or_partner", " FAO Indonesia ", null], ["cohort_based", null, "government_or_public_funding", "DIPA 2026", null],
    ["cohort_based", null, "government_or_public_funding", null, null], ["cohort_based", null, "cost_sharing", "Pemprov Maluku", 40],
    ["cohort_based", null, "to_be_determined", null, null], ["cohort_based", null, "participant", "abaikan", 30],
  ];
  let mismatch = [];
  for (const [m, a, r, n, s] of cases) {
    const { data, error } = await svc.rpc("offering_payment_profile", { _learning_model: m, _self_paced_access: a, _responsibility: r, _payer_name: n, _share: s });
    const ts = paymentProfile({ learning_model: m, self_paced_access_model: a, cohort_payment_responsibility: r, payer_name: n, participant_share_percent: s });
    if (error || JSON.stringify(Object.keys(ts).sort().map((k) => [k, ts[k]])) !== JSON.stringify(Object.keys(data).sort().map((k) => [k, data[k]]))) {
      mismatch.push(`${m}/${a ?? r}: ${error?.message ?? JSON.stringify(data)}`);
    }
  }
  check(mismatch.length === 0, `12 kombinasi sama persis${mismatch.length ? ` (beda: ${mismatch.join(" | ")})` : ""}`);
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  check(!errOf(await anon.rpc("offering_payment_profile", { _learning_model: "cohort_based", _self_paced_access: null, _responsibility: "participant", _payer_name: null, _share: null })),
    "pengunjung tanpa login bisa membaca aturan (untuk halaman course)");

  const operator = await persona("operator", "operator");
  const approver = await persona("approver", "approver");
  const plain = await persona("peserta");

  console.log("2. Draf Course Offering: nama pembayar dan porsi peserta");
  const { data: c1 } = await operator.c.rpc("program_draft_open", { _kind: "master_course", _target_id: null });
  await save(operator, c1, { course_code: COURSE_CODE, title: `TDD Pay ${stamp}`, description: "Uji skema pembayaran", language: "id",
    learning_template_code: "knowledge_course", modules: [{ module_code: "TDD-P1", title: "Modul satu", learning_hours: 2 }] });
  await submit(operator, c1);
  check(!errOf(await decide(approver, c1, "approve")), "course uji disetujui");
  const course = (await svc.from("master_courses").select("id").eq("course_code", COURSE_CODE).maybeSingle()).data;
  const base = { master_course_id: course?.id, offering_code: OFFERING_CODE, offering_title: `TDD Pay Offering ${stamp}`, year: 2026,
    delivery_mode_code: "blended_cohort", learning_model: "cohort_based", delivery_format: "blended", enrolment_access_rule: "registered",
    completion_evaluation_required: false, completion_min_attendance_pct: 75 };
  const { data: o1 } = await operator.c.rpc("program_draft_open", { _kind: "course_offering", _target_id: null });
  const tryPayload = async (extra) => { await save(operator, o1, { ...base, ...extra }); return errOf(await submit(operator, o1)); };
  check(/program_payer_name_required/.test(await tryPayload({ cohort_payment_responsibility: "sponsor_or_partner" })), "sponsor tanpa nama ditolak");
  check(/program_payer_name_required/.test(await tryPayload({ cohort_payment_responsibility: "cost_sharing", participant_share_percent: 40 })), "berbagi biaya tanpa pihak lain ditolak");
  check(/program_cost_share_required/.test(await tryPayload({ cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov Maluku" })), "berbagi biaya tanpa porsi ditolak");
  check(/program_cost_share_invalid/.test(await tryPayload({ cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov Maluku", participant_share_percent: 100 })), "porsi 100% ditolak");
  check(/program_cost_share_invalid/.test(await tryPayload({ cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov Maluku", participant_share_percent: 40.5 })), "porsi pecahan ditolak");
  check(/program_payer_not_applicable/.test(await tryPayload({ cohort_payment_responsibility: "participant", payer_name: "FAO" })), "nama pembayar untuk 'peserta membayar' ditolak");
  check(/program_cost_share_not_applicable/.test(await tryPayload({ cohort_payment_responsibility: "sponsor_or_partner", payer_name: "FAO", participant_share_percent: 20 })), "porsi untuk sponsor ditolak");
  check(/program_payer_name_invalid/.test(await tryPayload({ cohort_payment_responsibility: "sponsor_or_partner", payer_name: "x".repeat(161) })), "nama 161 karakter ditolak");
  check(/program_payer_name_invalid/.test(await tryPayload({ cohort_payment_responsibility: "sponsor_or_partner", payer_name: 123 })), "nama bukan teks ditolak");
  const ok = await tryPayload({ cohort_payment_responsibility: "cost_sharing", payer_name: "  Pemprov Maluku ", participant_share_percent: 40 });
  check(!ok, `berbagi biaya lengkap dikirim (${ok || "ok"})`);
  check(!errOf(await decide(approver, o1, "approve")), "approver menyetujui offering");
  const of = (await svc.from("course_offerings").select("id, payer_name, participant_share_percent").eq("offering_code", OFFERING_CODE).maybeSingle()).data;
  check(of?.payer_name === "Pemprov Maluku" && of.participant_share_percent === 40, "tersimpan: nama dirapikan, porsi 40%");
  const { data: prof } = await anon.rpc("offering_payment_profile", { _offering_id: of?.id });
  check(prof?.participantPays === "share" && prof.payerName === "Pemprov Maluku" && prof.participantSharePercent === 40 && prof.requiresBilling === true,
    "profil offering dari database: berbagi biaya 40% dengan Pemprov Maluku, perlu tagihan");
  const ver = (await svc.from("course_offering_versions").select("snapshot").eq("course_offering_id", of?.id).order("version", { ascending: false }).limit(1).maybeSingle()).data;
  check(ver?.snapshot?.payer_name === "Pemprov Maluku" && ver.snapshot.participant_share_percent === 40, "riwayat versi menyimpan nama pembayar dan porsi");

  console.log("3. Batasan tabel (tulis langsung lewat service role)");
  let w = await svc.from("course_offerings").update({ participant_share_percent: 0 }).eq("id", of?.id);
  check(/participant_share_chk/.test(errOf(w)), "porsi 0 ditolak tabel");
  const gov = (await svc.from("course_offerings").select("id").eq("cohort_payment_responsibility", "participant").limit(1).maybeSingle()).data;
  w = await svc.from("course_offerings").update({ payer_name: "Tidak berlaku" }).eq("id", gov?.id ?? "00000000-0000-0000-0000-000000000000");
  check(!gov || /payer_name_chk/.test(errOf(w)), "nama pembayar pada offering 'peserta membayar' ditolak tabel");

  console.log("4. Setelah ada pendaftar");
  await svc.from("course_enrollment_applications").insert({ user_id: plain.id, course_id: of?.id, course_title: base.offering_title, status: "pending" });
  const { data: o2 } = await operator.c.rpc("program_draft_open", { _kind: "course_offering", _target_id: of?.id });
  const p2 = (await draftRow(o2))?.payload;
  check(p2?.payer_name === "Pemprov Maluku" && p2.participant_share_percent === 40, "draf baru dari offering tayang membawa nama dan porsi");
  await save(operator, o2, { ...p2, participant_share_percent: 30 });
  check(/program_offering_locked_in_use/.test(errOf(await submit(operator, o2))), "porsi peserta tidak bisa diubah setelah ada pendaftar");
  await save(operator, o2, { ...p2, payer_name: "Pemerintah Provinsi Maluku" });
  check(!errOf(await submit(operator, o2)), "nama pembayar tetap bisa dibetulkan");
  check(!errOf(await decide(approver, o2, "approve")), "perbaikan nama disetujui");
  const of2 = (await svc.from("course_offerings").select("payer_name, participant_share_percent").eq("id", of?.id).maybeSingle()).data;
  check(of2?.payer_name === "Pemerintah Provinsi Maluku" && of2.participant_share_percent === 40, "nama berubah, porsi tetap 40%");
} catch (e) {
  failed++;
  console.error("  FAIL (error)", e?.message ?? e);
} finally {
  const { data: offs } = await svc.from("course_offerings").select("id").eq("offering_code", OFFERING_CODE);
  const offIds = (offs ?? []).map((x) => x.id);
  if (offIds.length) {
    await svc.from("course_enrollment_applications").delete().in("course_id", offIds);
    await svc.from("course_offerings").delete().in("id", offIds);
  }
  await svc.from("academy_program_drafts").delete().in("created_by", created);
  await svc.from("master_courses").delete().eq("course_code", COURSE_CODE);
  await svc.from("governance_audit_log").delete().in("actor_id", created);
  await svc.from("rbac_user_roles").delete().in("user_id", created);
  for (const id of created) {
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) console.log("  (hapus akun gagal:", error.message, ")");
  }
  const rest = (await svc.from("course_offerings").select("id", { count: "exact", head: true }).eq("offering_code", OFFERING_CODE)).count;
  console.log(`  (bersih: ${created.length} akun uji dihapus, offering uji tersisa ${rest ?? 0})`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

/**
 * Live test: Aturan Kelulusan, minimal attendance (Slide 24; migration 20261123020000;
 * CATATAN_PERBAIKAN 2cf) against the database in .env, with the real RPCs of the
 * participant (learning_progress_mark), the operator (attendance_session_save /
 * attendance_record_set) and the approver (completion_decide).
 *
 * It WRITES test data (accounts @example.test, course "tdd-attrule-<stamp>", one cohort
 * offering, enrolments, sessions, attendance, completions, one certificate, audit rows)
 * and removes everything at the end.
 * Run: npm run test:completion-attendance
 */
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = "TddAttRule!2026#";
const COURSE = `tdd-attrule-${stamp}`, OFF = `of-tdd-attrule-${stamp}`;
const created = [];
let courseId = null, offeringId = null;
let passed = 0;
const failures = [];
const check = (c, l) => { if (c) { passed++; console.log("  ok", l); } else { failures.push(l); console.log("  FAIL", l); } };
const errOf = (r) => r.error?.message ?? "";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-attrule-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_attrule" });
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c };
}
const elig = async (u, e) => (await u.c.rpc("check_certificate_eligibility", { _enrolment_id: e })).data;
const compOf = async (e) => (await svc.from("course_completions").select("id, status, updated_at").eq("enrolment_id", e).maybeSingle()).data;
const finish = async (u, e) => { for (const m of ["AR-01", "AR-02"]) await u.c.rpc("learning_progress_mark", { _enrolment_id: e, _activity_id: `module:${m}`, _status: "completed", _progress: null }); };

try {
  console.log("[1] Migrasi ada");
  const probe = await svc.from("course_offerings").select("completion_min_attendance_pct").limit(1);
  check(!probe.error, `kolom minimal kehadiran ada${probe.error ? " — jalankan migrasi 20261123020000" : ""}`);
  if (probe.error) throw new Error("migration_missing");

  const operator = await persona("operator", "operator"), approver = await persona("approver", "approver");
  const p1 = await persona("p1", "participant"), p2 = await persona("p2", "participant"), lain = await persona("lain", "participant");
  const tpl = (await svc.from("learning_templates").select("id").eq("code", "knowledge_course").single()).data.id;
  courseId = (await svc.from("master_courses").insert({ course_code: COURSE, title: "TDD Aturan Kelulusan", language: "en", learning_template_id: tpl, status: "active", version: 1 }).select("id").single()).data.id;
  await svc.from("master_modules").insert([{ master_course_id: courseId, module_code: "AR-01", title: "Satu", sequence: 1, learning_hours: 1 },
    { master_course_id: courseId, module_code: "AR-02", title: "Dua", sequence: 2, learning_hours: 1 }]);
  const mode = (await svc.from("delivery_modes").select("id").eq("code", "blended_cohort").single()).data.id;
  const o = await svc.from("course_offerings").insert({ master_course_id: courseId, offering_code: OFF, offering_title: "TDD Angkatan Aturan", year: 2026, delivery_mode_id: mode,
    access_mode: "application-required", status: "published", learning_engine_version: "shared_v1", shared_learn_path: `/academy/course/${OFF}`, learning_model: "cohort_based",
    delivery_format: "blended", enrolment_access_rule: "approval_required", classification_source: "operator", cohort_financial_model: "fee_based",
    cohort_financial_model_source: "operator", cohort_payment_responsibility: "government_or_public_funding", cohort_payment_responsibility_source: "operator",
    completion_evaluation_required: false, completion_min_attendance_pct: 75 }).select("id").single();
  if (o.error) throw new Error(o.error.message);
  offeringId = o.data.id;
  await svc.from("learning_feature_flags").insert({ course_offering_id: offeringId, engine_version: "shared_v1", enabled: true });
  const e1 = (await svc.from("enrolments").insert({ user_id: p1.id, course_offering_id: offeringId, enrolment_status: "enrolled" }).select("id").single()).data.id;
  const e2 = (await svc.from("enrolments").insert({ user_id: p2.id, course_offering_id: offeringId, enrolment_status: "enrolled" }).select("id").single()).data.id;

  console.log("\n[2] Modul selesai, kehadiran belum dicatat");
  await finish(p1, e1);
  let r = await elig(p1, e1);
  check(r?.reason === "attendance_not_recorded" && r?.attendance?.required_pct === 75, `peserta: "kehadiran belum dicatat" (${r?.reason})`);
  check((await compOf(e1))?.status === "pending_review", "tetap masuk antrean Persetujuan Kelulusan");
  let c1 = await compOf(e1);
  r = await approver.c.rpc("completion_decide", { _id: c1.id, _decision: "approve", _note: null, _expected_updated_at: c1.updated_at });
  check(/attendance_not_recorded/.test(errOf(r)), "Setujui ditolak database: kehadiran belum dicatat");

  console.log("\n[3] Operator mencatat 4 sesi");
  const sessions = [];
  for (let i = 1; i <= 4; i++) {
    const s = await operator.c.rpc("attendance_session_save", { _offering_id: offeringId, _id: null, _title: `Hari ${i}`, _starts_at: new Date().toISOString(), _location: null });
    sessions.push(s.data?.id);
  }
  check(sessions.every(Boolean), "4 sesi dibuat");
  const set = (sid, recs) => operator.c.rpc("attendance_record_set", { _session_id: sid, _records: recs });
  await set(sessions[0], [{ enrolmentId: e1, status: "present" }, { enrolmentId: e2, status: "present" }]);
  await set(sessions[1], [{ enrolmentId: e1, status: "late" }, { enrolmentId: e2, status: "absent" }]);
  await set(sessions[2], [{ enrolmentId: e1, status: "excused" }, { enrolmentId: e2, status: "absent" }]);
  await set(sessions[3], [{ enrolmentId: e1, status: "absent" }, { enrolmentId: e2, status: "absent" }]);
  r = await elig(p1, e1);
  check(r?.reason === "attendance_below_minimum" && r.attendance.sessions_attended === 2 && r.attendance.pct === 50,
    `Hadir + Terlambat dihitung, Izin tidak: 2 dari 4 = 50% (${r?.attendance?.pct}%)`);

  console.log("\n[4] Antrean dan keputusan");
  await finish(p2, e2);
  const ov = await approver.c.rpc("completion_overview", { _status: "pending_review" });
  const row1 = ov.data?.items?.find((i) => i.id === c1.id);
  check(row1?.requirements?.eligible === false && row1?.requirements?.reason === "attendance_below_minimum" && row1?.minAttendancePct === 75,
    "antrean menandai peserta kurang kehadiran dengan alasannya");
  c1 = await compOf(e1);
  r = await approver.c.rpc("completion_decide", { _id: c1.id, _decision: "approve", _note: null, _expected_updated_at: c1.updated_at });
  check(/attendance_below_minimum/.test(errOf(r)), "Setujui ditolak database: kehadiran 50% < 75%");
  r = await approver.c.rpc("completion_decide_many", { _ids: [c1.id], _note: null });
  check(r.data?.approved === 0 && /attendance_below_minimum/.test(r.data?.skipped?.[0]?.reason ?? ""), "Setujui terpilih juga melewati peserta itu");
  c1 = await compOf(e1);
  r = await approver.c.rpc("completion_decide", { _id: c1.id, _decision: "remedial", _note: "Kehadiran kurang, ikut sesi susulan", _expected_updated_at: c1.updated_at });
  check(!r.error && (await compOf(e1))?.status === "remedial", "Remedial tetap bisa");

  console.log("\n[5] Kehadiran diperbaiki, lalu disetujui");
  await set(sessions[2], [{ enrolmentId: e1, status: "present" }]);
  r = await elig(p1, e1);
  check(r?.eligible === true && r.attendance.pct === 75 && r.attendance.met === true, "3 dari 4 sesi = 75%: memenuhi tepat di batas");
  c1 = await compOf(e1);
  r = await approver.c.rpc("completion_decide", { _id: c1.id, _decision: "approve", _note: null, _expected_updated_at: c1.updated_at });
  check(!r.error && (await compOf(e1))?.status === "approved", `disetujui, sertifikat terbit (${errOf(r) || "ok"})`);

  console.log("\n[6] Hak baca dan aturan program");
  check((await lain.c.rpc("attendance_summary", { _enrolment_id: e1 })).data == null, "peserta lain tidak bisa membaca kehadiran peserta ini");
  check((await approver.c.rpc("attendance_summary", { _enrolment_id: e2 })).data?.sessions_attended === 1, "Approver membaca kehadiran peserta");
  const bad = await svc.from("course_offerings").update({ completion_min_attendance_pct: 150 }).eq("id", offeringId);
  check(Boolean(bad.error), "batas 0–100 dijaga database");
  await svc.from("course_offerings").update({ completion_min_attendance_pct: 0 }).eq("id", offeringId);
  r = await elig(p2, e2);
  check(r?.eligible === true, "minimal 0%: kehadiran bukan syarat (peserta 25% kini memenuhi)");
} catch (e) {
  if (e.message !== "migration_missing") { failures.push(`exception: ${e.message}`); console.log("  FAIL exception:", e.message); }
} finally {
  console.log("\nMembersihkan data uji...");
  if (offeringId) {
    await svc.from("certificates").delete().eq("course_offering_id", offeringId);
    const { data: es } = await svc.from("enrolments").select("id").eq("course_offering_id", offeringId);
    const eids = (es ?? []).map((x) => x.id);
    if (eids.length) {
      await svc.from("course_completions").delete().in("enrolment_id", eids);
      await svc.from("attendance_records").delete().in("enrolment_id", eids);
      await svc.from("progress_records").delete().in("enrolment_id", eids);
    }
    await svc.from("offering_sessions").delete().eq("course_offering_id", offeringId);
    if (eids.length) await svc.from("enrolments").delete().in("id", eids);
    await svc.from("learning_feature_flags").delete().eq("course_offering_id", offeringId);
    await svc.from("course_offerings").delete().eq("id", offeringId);
  }
  if (courseId) { await svc.from("master_modules").delete().eq("master_course_id", courseId); await svc.from("master_courses").delete().eq("id", courseId); }
  if (created.length) {
    await svc.from("learning_audit_log").delete().in("actor_id", created);
    await svc.from("governance_audit_log").delete().in("actor_id", created);
    await svc.from("admin_audit_log").delete().in("actor_id", created);
    await svc.from("rbac_user_roles").delete().in("user_id", created);
  }
  for (const id of created) await svc.auth.admin.deleteUser(id);
  const rest = (await svc.from("master_courses").select("id", { count: "exact", head: true }).ilike("course_code", "tdd-attrule-%")).count;
  console.log(rest ? `Tersisa: ${rest} course uji.` : "Selesai: database bersih.");
}
console.log(failures.length ? `\nGAGAL: ${failures.length} (${failures.join("; ").slice(0, 400)}), lulus ${passed}` : `\nLULUS: ${passed} pengecekan lulus, 0 gagal`);
process.exit(failures.length ? 1 : 0);

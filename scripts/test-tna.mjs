// Live test: Training Needs Analysis for Request a Training (Slide 25) on the
// database, after migrations 20261126010000 (#2a) and 20261126020000 (#2b).
// Every step runs with the persona's own client, so RLS and the RPC rules apply:
// Operator checks completeness, assigns a reviewer and prepares a TNA; another
// Approver approves or returns it; the requests are decided together; a new
// programme opens a Master Course draft; the requester sees the recommendation.
// Creates temporary @example.test accounts and data, and deletes them afterwards.
// Run: npm run test:tna
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`, stamp = Date.now();
const created = [];
let passed = 0, failed = 0;
const check = (cond, label) => { if (cond) { passed++; console.log("  ok  ", label); } else { failed++; console.log("  FAIL", label); } };
const msg = (r) => r.error?.message ?? "ok";

async function retry(fn, tries = 4) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (e) { if (i >= tries || !/fetch failed|timeout|ECONNRESET/i.test(String(e?.message ?? e))) throw e; await new Promise((r) => setTimeout(r, 1500 * i)); }
  }
}

const { data: roleRows, error: roleErr } = await svc.from("rbac_roles").select("id, code");
if (roleErr) throw new Error(roleErr.message);
const roleId = Object.fromEntries(roleRows.map((r) => [r.code, r.id]));

async function persona(label, role) {
  const email = `tdd-tna-${label}-${stamp}@example.test`;
  const { data: u, error } = await retry(() => svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } }));
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_tna_test" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await retry(() => c.auth.signInWithPassword({ email, password: PASSWORD }));
  if (se) throw new Error(se.message);
  return { id: u.user.id, c };
}

const patch = (topic) => ({
  title: topic, summary: "Meningkatkan kapasitas penyuluh", target_participants: "Government Officers",
  competency_gap: "Belum ada pelatihan pembibitan", proposed_topics: ["Fisheries Management"], geographic_focus: ["Indonesia"],
  delivery_preference: "online", requester_selected_learning_path: "facilitated", self_paced_alternative_found: false,
  funding_preference: "government_funded", participant_charge_preference: "no_participant_charge",
  logistics_requirements: { attendance_format: "Online", support_requested: [] },
  metadata: { requester: { full_name: "TDD Requester", email: "tdd@example.test", organization: "Dinas KP Uji", country: "Indonesia" },
    participants: { count: "21–50" } },
});
async function submitRequest(user, topic) {
  const { data: draftId, error: e1 } = await user.c.rpc("training_need_draft_create", { _title: topic, _source_type: "external_submission" });
  if (e1) throw new Error(e1.message);
  const { error: e2 } = await user.c.rpc("training_need_draft_update", { _draft_id: draftId, _patch: patch(topic) });
  if (e2) throw new Error(e2.message);
  const { data: subjectId, error: e3 } = await user.c.rpc("training_need_draft_submit", { _draft_id: draftId });
  if (e3) throw new Error(e3.message);
  return subjectId;
}
const statusOf = async (id) => (await svc.from("review_subjects").select("current_status").eq("id", id).single()).data?.current_status;
const updatedAt = async (id) => (await svc.from("training_need_analyses").select("updated_at").eq("id", id).single()).data?.updated_at;
async function reviewDone(op, reviewer, sid, recommendation = "approve") {
  const a = await op.c.rpc("assign_reviewer", { _subject_id: sid, _reviewer_id: reviewer.id, _due_at: null, _template_version_id: null });
  if (a.error) throw new Error(`assign: ${a.error.message}`);
  const { data: recId, error } = await reviewer.c.rpc("review_record_save", { _subject_id: sid, _recommendation: recommendation,
    _rationale: "Uji otomatis", _criteria: {} });
  if (error) throw new Error(`record: ${error.message}`);
  const s = await reviewer.c.rpc("submit_review_recommendation", { _record_id: recId });
  if (s.error) throw new Error(`submit rec: ${s.error.message}`);
}
const fields = (extra) => ({
  summary: "Dua dinas meminta pelatihan budidaya rumput laut untuk penyuluh lapangan.",
  competencyGap: "Penyuluh belum menguasai teknik pembibitan dan panen rumput laut.",
  targetParticipants: "Penyuluh perikanan", participantEstimate: 40, priority: "high",
  recommendationNote: "Kebutuhan ini sesuai dengan cakupan program BARUNA yang dipilih.", ...extra,
});

try {
  const requester = await persona("requester");
  const requester2 = await persona("requester2");
  const operator = await persona("operator", "operator");
  const operator2 = await persona("operator2", "operator");
  const reviewer = await persona("reviewer", "reviewer");
  const approver = await persona("approver", "approver");

  console.log("\n== migrasi");
  let r = await operator.c.rpc("tna_list");
  if (/Could not find the function|schema cache/.test(r.error?.message ?? "")) throw new Error("Migrasi 20261126010000 belum dijalankan");
  check(!r.error && r.data?.canAuthor === true && r.data.canDecide === false, `Operator membuka daftar TNA sebagai penyusun (${msg(r)})`);
  r = await approver.c.rpc("tna_outcome", { _id: "00000000-0000-4000-8000-000000000000" });
  check(/tna_not_found/.test(msg(r)), `migrasi #2b terpasang: tna_outcome ada (${msg(r)})`);

  console.log("\n== Operator: cek kelengkapan dan reviewer");
  const S1 = await submitRequest(requester, `TDD Budidaya Rumput Laut Penyuluh ${stamp}`);
  const S2 = await submitRequest(requester2, `TDD Teknik budidaya rumput laut pesisir ${stamp}`);
  r = await operator.c.from("review_subjects").select("id, kind").eq("id", S1);
  check(r.data?.length === 1, `Operator membaca permintaan pelatihan lewat RLS (${msg(r)})`);
  r = await operator.c.from("review_subjects").select("id").neq("kind", "training_need").limit(1);
  check(!r.error && r.data.length === 0, "Operator tidak membaca pengajuan jenis lain");
  r = await operator.c.from("review_subject_revisions").select("revision").eq("subject_id", S1);
  check(r.data?.length === 1, "Operator membaca isi revisi permintaan");
  r = await operator.c.rpc("return_for_revision", { _subject_id: S2, _rationale: "Mohon lengkapi jumlah peserta per kabupaten" });
  check(!r.error && (await statusOf(S2)) === "pending", `Operator Minta Perbaikan saat cek kelengkapan (${msg(r)})`);
  r = await requester2.c.from("review_decisions").select("decision, rationale").eq("subject_id", S2);
  check(r.data?.[0]?.decision === "return_for_revision", "pemohon melihat permintaan perbaikan dari Operator");
  const { data: rd } = await requester2.c.from("review_drafts").select("id").eq("linked_subject_id", S2).eq("status", "draft").single();
  await requester2.c.rpc("training_need_draft_update", { _draft_id: rd.id, _patch: { ...patch(`TDD Teknik budidaya rumput laut pesisir ${stamp}`), metadata: { ...patch("x").metadata, participants: { count: "11–20" } } } });
  r = await requester2.c.rpc("training_need_draft_submit", { _draft_id: rd.id });
  check(!r.error, `pemohon mengirim perbaikan (${msg(r)})`);
  await reviewDone(operator, reviewer, S1);
  check((await statusOf(S1)) === "decision_pending", "Operator menugaskan reviewer, reviewer selesai -> review substansi selesai");
  r = await operator.c.rpc("return_for_revision", { _subject_id: S1, _rationale: "terlambat" });
  check(/tn_operator_pending_only/.test(msg(r)), `Operator tidak bisa Minta Perbaikan setelah review (${msg(r)})`);
  r = await approver.c.rpc("finalize_decision", { _subject_id: S1, _decision: "approve", _rationale: "langsung" });
  check(/use_tna_for_approval/.test(msg(r)), `Setujui langsung ditolak, harus lewat TNA (${msg(r)})`);

  console.log("\n== TNA: kelompokkan, isi, ajukan");
  r = await requester.c.rpc("tna_create", { _title: "palsu", _subject_ids: [S1] });
  check(/forbidden/.test(msg(r)), `pemohon tidak bisa membuat TNA (${msg(r)})`);
  r = await operator.c.rpc("tna_create", { _title: `TDD Rumput Laut ${stamp}`, _subject_ids: [S1, S2] });
  const T1 = r.data;
  check(!r.error && Boolean(T1), `Operator membuat TNA dari 2 permintaan (${msg(r)})`);
  const [x1, x2] = await Promise.all([1, 2].map(() => operator.c.rpc("tna_create", { _title: `TDD Rumput Laut ${stamp}`, _subject_ids: [S2, S1] })));
  check(x1.data === T1 && x2.data === T1, "dua klik bersamaan mengembalikan TNA yang sama");
  r = await operator2.c.rpc("tna_create", { _title: "TNA lain", _subject_ids: [S1] });
  check(/tna_request_taken/.test(msg(r)), `permintaan yang sudah di TNA tidak bisa diambil Operator lain (${msg(r)})`);
  r = await requester.c.from("training_need_analyses").select("id");
  check(!r.error && r.data.length === 0, "pemohon tidak bisa membaca tabel TNA (RLS)");
  r = await operator.c.rpc("tna_offering_options");
  const offering = (r.data ?? [])[0];
  check(!r.error && Boolean(offering), `pilihan Course Offering tayang tersedia (${r.data?.length ?? msg(r)})`);
  r = await operator.c.rpc("tna_save", { _id: T1, _fields: fields({ recommendation: "existing_offering", recommendedOfferingId: offering.id }), _expected_updated_at: await updatedAt(T1) });
  check(!r.error, `TNA dan rekomendasi disimpan (${msg(r)})`);
  r = await operator2.c.rpc("tna_save", { _id: T1, _fields: { summary: "ubah" }, _expected_updated_at: await updatedAt(T1) });
  check(/tna_not_author/.test(msg(r)), `Operator lain tidak bisa mengubah TNA (${msg(r)})`);
  r = await operator.c.rpc("tna_submit", { _id: T1, _expected_updated_at: await updatedAt(T1) });
  check(/tna_request_not_reviewed/.test(msg(r)), `diajukan sebelum semua permintaan direview: ditolak (${msg(r)})`);
  await reviewDone(operator, reviewer, S2);
  r = await operator.c.rpc("tna_submit", { _id: T1, _expected_updated_at: "2000-01-01T00:00:00Z" });
  check(/tna_stale/.test(msg(r)), `pengajuan dari halaman lama ditolak (${msg(r)})`);
  r = await operator.c.rpc("tna_submit", { _id: T1, _expected_updated_at: await updatedAt(T1) });
  check(!r.error, `TNA diajukan setelah review substansi selesai (${msg(r)})`);
  r = await approver.c.rpc("finalize_decision", { _subject_id: S1, _decision: "reject", _rationale: "tutup" });
  check(/request_in_tna_review/.test(msg(r)), `permintaan di TNA yang diajukan tidak bisa ditutup sendiri (${msg(r)})`);

  console.log("\n== Persetujuan rekomendasi");
  r = await operator.c.rpc("tna_decide", { _id: T1, _decision: "approve", _note: null, _expected_updated_at: await updatedAt(T1) });
  check(/forbidden/.test(msg(r)), `Operator tidak bisa menyetujui (${msg(r)})`);
  r = await approver.c.rpc("tna_get", { _id: T1 });
  check(r.data?.canDecide === true, "Approver lain mendapat tombol Setujui");
  r = await approver.c.rpc("tna_decide", { _id: T1, _decision: "return", _note: "Tambahkan dasar perkiraan 40 peserta.", _expected_updated_at: await updatedAt(T1) });
  check(!r.error, `Approver mengembalikan TNA (${msg(r)})`);
  r = await operator.c.rpc("tna_save", { _id: T1, _fields: { targetParticipants: "Penyuluh perikanan di 2 kabupaten (20 per kabupaten)" }, _expected_updated_at: await updatedAt(T1) });
  r = await operator.c.rpc("tna_submit", { _id: T1, _expected_updated_at: await updatedAt(T1) });
  check(!r.error, `Operator memperbaiki dan mengajukan lagi (${msg(r)})`);
  const ua = await updatedAt(T1);
  const [d1, d2] = await Promise.all([1, 2].map(() => approver.c.rpc("tna_decide", { _id: T1, _decision: "approve", _note: "Setuju", _expected_updated_at: ua })));
  check([d1, d2].filter((d) => !d.error).length === 1, `dua klik Setujui bersamaan: hanya satu yang diproses (${msg(d1)} / ${msg(d2)})`);
  check((await statusOf(S1)) === "approved" && (await statusOf(S2)) === "approved", "kedua permintaan disetujui bersama");
  // Migration 20261201010000: a decided request keeps no active reviewer assignment.
  const assignStatus = async (sid) => (await svc.from("review_assignments").select("status").eq("subject_id", sid)).data?.map((a) => a.status) ?? [];
  const closedAssign = [...(await assignStatus(S1)), ...(await assignStatus(S2))];
  check(closedAssign.length > 0 && closedAssign.every((s) => s === "completed"), `penugasan reviewer ditutup saat TNA disetujui (${closedAssign.join(",")})`);
  r = await operator.c.rpc("assign_reviewer", { _subject_id: S1, _reviewer_id: reviewer.id, _due_at: null, _template_version_id: null });
  check(/subject_not_open/.test(msg(r)), `reviewer tidak bisa ditugaskan ke permintaan yang sudah disetujui (${msg(r)})`);
  r = await requester.c.from("review_decisions").select("decision, rationale").eq("subject_id", S1).eq("decision", "approve");
  check(r.data?.[0]?.rationale?.includes(offering.title), "pemohon membaca alasan yang menyebut program yang direkomendasikan");
  r = await requester.c.rpc("my_training_request_outcome", { _subject_id: S1 });
  check(r.data?.recommendation === "existing_offering" && r.data.offering?.id === offering.id && Boolean(r.data.offering.path), `pemohon mendapat tautan program (${JSON.stringify(r.data ?? r.error).slice(0, 120)})`);
  r = await requester2.c.rpc("my_training_request_outcome", { _subject_id: S1 });
  check(/subject_not_found/.test(msg(r)), `pemohon lain tidak bisa membaca hasilnya (${msg(r)})`);
  const { data: audit } = await svc.from("governance_audit_log").select("event_type").eq("entity_id", T1);
  check(["tna_created", "tna_submitted", "tna_returned", "tna_approved"].every((e) => audit?.some((a) => a.event_type === e)), "jejak audit TNA lengkap");

  console.log("\n== Program baru (#2b)");
  const S3 = await submitRequest(requester, `TDD Rehabilitasi Mangrove ${stamp}`);
  await reviewDone(operator, reviewer, S3);
  r = await operator.c.rpc("tna_create", { _title: `TDD Mangrove ${stamp}`, _subject_ids: [S3] });
  const T2 = r.data;
  await operator.c.rpc("tna_save", { _id: T2, _fields: fields({ recommendation: "new_master_course", proposedCourseTitle: `TDD Rehabilitasi Mangrove Berbasis Masyarakat ${stamp}` }), _expected_updated_at: await updatedAt(T2) });
  r = await operator.c.rpc("tna_submit", { _id: T2, _expected_updated_at: await updatedAt(T2) });
  r = await approver.c.rpc("tna_decide", { _id: T2, _decision: "approve", _note: null, _expected_updated_at: await updatedAt(T2) });
  const draftId = r.data?.outcome?.programDraftId;
  check(!r.error && Boolean(draftId), `disetujui: draf Master Course dibuat (${msg(r)})`);
  const { data: draft } = await svc.from("academy_program_drafts").select("kind, status, created_by, source_tna_id, payload").eq("id", draftId ?? "00000000-0000-4000-8000-000000000000").maybeSingle();
  check(draft?.kind === "master_course" && draft.status === "draft" && draft.created_by === operator.id && draft.source_tna_id === T2, "draf milik Operator penyusun, masih draf (belum aktif)");
  r = await operator.c.rpc("program_draft_get", { _draft_id: draftId });
  check(!r.error && r.data?.mine === true, `Operator membuka draf itu di Program Academy (${msg(r)})`);
  r = await requester.c.rpc("my_training_request_outcome", { _subject_id: S3 });
  check(r.data?.newProgramme?.stage === "preparing" && !JSON.stringify(r.data).includes(draftId), `pemohon melihat "sedang disiapkan" tanpa data internal draf (${JSON.stringify(r.data ?? r.error).slice(0, 120)})`);
  r = await operator.c.rpc("tna_outcome", { _id: T2 });
  check(r.data?.program?.draftId === draftId && r.data.program.stage === "preparing", "konsol melihat tahap draf");

  // Mirrors manual test step 9 (9a-9h): a "close" TNA is returned, revised, resubmitted, approved.
  console.log("\n== Tidak layak (langkah 9 uji manual)");
  const S4 = await submitRequest(requester2, `TDD Pelatihan Drone Pemantauan Laut ${stamp}`);
  check((await statusOf(S4)) === "pending", "9a pemohon mengirim permintaan C");
  await reviewDone(operator, reviewer, S4, "reject");
  check((await statusOf(S4)) === "decision_pending", "9b-9c Operator menugaskan reviewer, reviewer merekomendasikan reject");
  r = await operator.c.rpc("tna_candidate_requests", { _analysis_id: null, _search: "rumput laut" });
  const candIds = (r.data ?? []).map((x) => x.id);
  check(!r.error && candIds.includes(S4) && !candIds.includes(S1) && !candIds.includes(S2),
    `9d permintaan yang sudah disetujui lewat TNA tidak muncul lagi di pilihan (${msg(r)})`);
  r = await operator.c.rpc("tna_create", { _title: `TDD Drone pemantauan laut ${stamp}`, _subject_ids: [S4] });
  const T3 = r.data;
  check(!r.error && Boolean(T3), `9d Operator membuat TNA kedua (${msg(r)})`);
  const closeNote1 = "Pelatihan drone di luar cakupan program BARUNA saat ini.";
  r = await operator.c.rpc("tna_save", { _id: T3, _fields: fields({ summary: "Satu instansi meminta pelatihan penggunaan drone untuk pemantauan laut.",
    competencyGap: "Belum ada kebutuhan kompetensi yang terukur dan peserta belum teridentifikasi.", targetParticipants: "Staf pengawasan",
    participantEstimate: 10, priority: "low", recommendation: "close", recommendationNote: closeNote1 }), _expected_updated_at: await updatedAt(T3) });
  check(!r.error, `9d rekomendasi "Tidak layak" disimpan (${msg(r)})`);
  r = await operator.c.rpc("tna_submit", { _id: T3, _expected_updated_at: await updatedAt(T3) });
  r = await approver.c.rpc("tna_get", { _id: T3 });
  check(r.data?.status === "submitted" && r.data.canEdit === false, `9d TNA menunggu persetujuan dan terkunci (${r.data?.status ?? msg(r)})`);

  const before = await updatedAt(T3);
  r = await approver.c.rpc("tna_decide", { _id: T3, _decision: "return", _note: "", _expected_updated_at: before });
  const r2 = await approver.c.rpc("tna_decide", { _id: T3, _decision: "return", _note: "pendek", _expected_updated_at: before });
  check(/tna_return_note_required/.test(msg(r)) && /tna_return_note_required/.test(msg(r2)), `9e Kembalikan tanpa catatan / < 10 karakter ditolak (${msg(r)})`);
  check((await updatedAt(T3)) === before, "9e TNA tidak berubah setelah penolakan itu");
  const returnNote = "Tambahkan saran program alternatif untuk pemohon.";
  r = await approver.c.rpc("tna_decide", { _id: T3, _decision: "return", _note: returnNote, _expected_updated_at: before });
  check(!r.error, `9e Approver mengembalikan TNA dengan catatan (${msg(r)})`);
  check((await statusOf(S4)) === "decision_pending", "9e permintaan C belum diputuskan selama TNA dikembalikan");

  r = await operator.c.rpc("tna_get", { _id: T3 });
  check(r.data?.status === "returned" && r.data.decisionNote === returnNote && r.data.canEdit === true,
    `9f Operator melihat catatan pengembalian dan kolom bisa diubah lagi (${r.data?.status ?? msg(r)})`);
  const closeNote2 = "Pelatihan drone di luar cakupan BARUNA saat ini. Silakan ikuti program pemantauan perikanan yang tersedia.";
  r = await operator.c.rpc("tna_save", { _id: T3, _fields: { recommendationNote: closeNote2 }, _expected_updated_at: await updatedAt(T3) });
  check(!r.error, `9f alasan rekomendasi diperbaiki (${msg(r)})`);
  r = await operator.c.rpc("tna_submit", { _id: T3, _expected_updated_at: await updatedAt(T3) });
  check(!r.error, `9f Operator mengajukan lagi (${msg(r)})`);

  r = await approver.c.rpc("tna_decide", { _id: T3, _decision: "approve", _note: null, _expected_updated_at: await updatedAt(T3) });
  check(!r.error && (await statusOf(S4)) === "rejected", `9g disetujui: permintaan C ditutup (${msg(r)})`);
  const closedC = (await svc.from("review_assignments").select("id, status").eq("subject_id", S4)).data ?? [];
  check(closedC.length > 0 && closedC.every((a) => a.status === "completed"), `9g penugasan reviewer permintaan C ikut ditutup (${closedC.map((a) => a.status).join(",")})`);
  r = await operator.c.rpc("reassign_reviewer", { _assignment_id: closedC[0]?.id, _new_reviewer_id: reviewer.id, _due_at: null, _template_version_id: null });
  check(/assignment_not_active/.test(msg(r)), `reviewer permintaan yang sudah ditutup tidak bisa diganti (${msg(r)})`);
  r = await approver.c.rpc("tna_get", { _id: T3 });
  check(r.data?.status === "approved", "9g status TNA Disetujui");
  r = await approver.c.rpc("tna_outcome", { _id: T3 });
  check(r.data?.recommendation === "close" && !r.data.program && !r.data.offering, `9g tindak lanjut: hanya penutupan, tanpa program (${msg(r)})`);

  r = await requester2.c.from("review_decisions").select("rationale").eq("subject_id", S4).eq("decision", "reject");
  const rationale = r.data?.[0]?.rationale ?? "";
  check(/will not be followed up/.test(rationale) && rationale.includes(closeNote2) && !rationale.includes(closeNote1),
    "9h pemohon membaca alasan penutupan versi perbaikan (bukan versi lama)");
  r = await requester2.c.rpc("my_training_request_outcome", { _subject_id: S4 });
  check(!r.error && r.data?.recommendation === "close", `9h hasil "close": kotak BARUNA recommendation disembunyikan (${JSON.stringify(r.data ?? r.error).slice(0, 80)})`);
  r = await requester2.c.from("training_need_analyses").select("id, decision_note");
  check(!r.error && r.data.length === 0, "9h pemohon tidak bisa membaca isi TNA maupun catatan internal Approver");
  const { data: audit3 } = await svc.from("governance_audit_log").select("event_type").eq("entity_id", T3);
  check(["tna_created", "tna_submitted", "tna_returned", "tna_approved"].every((e) => audit3?.some((a) => a.event_type === e)), "jejak audit TNA kedua lengkap");

  // Reviewer unavailable: the Operator reassigns or cancels (AssignmentPanel shows the
  // buttons for status 'active'; the server functions send all four RPC arguments).
  console.log("\n== Ganti / batalkan reviewer");
  const reviewer2 = await persona("reviewer2", "reviewer");
  const S5 = await submitRequest(requester, `TDD Ganti reviewer ${stamp}`);
  r = await operator.c.rpc("assign_reviewer", { _subject_id: S5, _reviewer_id: reviewer.id, _due_at: null, _template_version_id: null });
  const A1 = r.data;
  const { data: a1 } = await operator.c.from("review_assignments").select("status").eq("id", A1 ?? "00000000-0000-4000-8000-000000000000").maybeSingle();
  check(!r.error && a1?.status === "active", `penugasan baru berstatus "active" (yang dipakai tombol Reassign/Cancel) (${msg(r)})`);
  r = await operator.c.rpc("reassign_reviewer", { _assignment_id: A1, _new_reviewer_id: reviewer2.id, _due_at: null, _template_version_id: null });
  const A2 = r.data;
  const { data: after } = await svc.from("review_assignments").select("id, reviewer_id, status").eq("subject_id", S5);
  check(!r.error && after?.find((a) => a.id === A1)?.status === "cancelled" && after?.find((a) => a.id === A2)?.reviewer_id === reviewer2.id,
    `Operator mengganti reviewer: yang lama dibatalkan, yang baru aktif (${msg(r)})`);
  r = await reviewer.c.rpc("review_record_save", { _subject_id: S5, _recommendation: "approve", _rationale: "x", _criteria: {} });
  check(/assignment_not_active/.test(msg(r)), `reviewer lama tidak bisa lagi mengisi rekomendasi (${msg(r)})`);
  r = await requester.c.rpc("cancel_assignment", { _assignment_id: A2 });
  check(/forbidden/.test(msg(r)), `pemohon tidak bisa membatalkan penugasan (${msg(r)})`);
  r = await operator.c.rpc("cancel_assignment", { _assignment_id: A2 });
  const { data: a2 } = await svc.from("review_assignments").select("status").eq("id", A2).single();
  check(!r.error && a2?.status === "cancelled", `Operator membatalkan penugasan (${msg(r)})`);
  r = await operator.c.rpc("assign_reviewer", { _subject_id: S5, _reviewer_id: reviewer.id, _due_at: null, _template_version_id: null });
  check(!r.error, `setelah dibatalkan, reviewer bisa ditugaskan lagi (${msg(r)})`);
  r = await requester.c.rpc("training_need_withdraw", { _subject_id: S5, _reason: "Tidak jadi" });
  const afterWithdraw = (await svc.from("review_assignments").select("status").eq("subject_id", S5)).data?.map((a) => a.status) ?? [];
  check(!r.error && (await statusOf(S5)) === "withdrawn" && !afterWithdraw.includes("active"),
    `pemohon menarik permintaan: penugasan aktif dibatalkan (${msg(r)}; ${afterWithdraw.join(",")})`);

  // Migration 20261201020000: recommendations are written only through functions; a
  // withdrawn submitted recommendation sends the request back to review.
  console.log("\n== Rekomendasi reviewer lewat fungsi database");
  const S6 = await submitRequest(requester2, `TDD Tarik rekomendasi ${stamp}`);
  r = await operator.c.rpc("assign_reviewer", { _subject_id: S6, _reviewer_id: reviewer.id, _due_at: null, _template_version_id: null });
  const A6 = r.data;
  r = await reviewer.c.from("review_records").insert({ subject_id: S6, reviewer_id: reviewer.id, assignment_id: A6, recommendation: "approve", rationale: "x", criteria: {}, status: "submitted" });
  check(Boolean(r.error), `reviewer tidak bisa menulis rekomendasi langsung ke tabel (${msg(r)})`);
  r = await reviewer.c.rpc("review_record_save", { _subject_id: S6, _recommendation: "approve", _rationale: "Sesuai kebutuhan", _criteria: {} });
  const R6 = r.data;
  await reviewer.c.rpc("submit_review_recommendation", { _record_id: R6 });
  check((await statusOf(S6)) === "decision_pending", "rekomendasi terkirim -> review substansi selesai");
  r = await reviewer.c.from("review_records").update({ recommendation: "reject" }).eq("id", R6).select("id");
  const { data: recNow } = await svc.from("review_records").select("recommendation, status").eq("id", R6).single();
  check(recNow?.recommendation === "approve" && recNow.status === "submitted", `rekomendasi terkirim tidak bisa diubah langsung (${msg(r)}; ${recNow?.recommendation})`);
  r = await reviewer.c.rpc("review_record_save", { _subject_id: S6, _recommendation: "reject", _rationale: "ganti", _criteria: {} });
  check(/record_already_submitted/.test(msg(r)), `rekomendasi terkirim tidak bisa diubah lewat simpan draf (${msg(r)})`);
  r = await reviewer2.c.rpc("review_record_withdraw", { _record_id: R6 });
  check(/record_not_found/.test(msg(r)), `reviewer lain tidak bisa menarik rekomendasi orang lain (${msg(r)})`);
  r = await reviewer.c.rpc("review_record_withdraw", { _record_id: R6 });
  check(!r.error && r.data?.subjectStatus === "under_review" && (await statusOf(S6)) === "under_review",
    `menarik rekomendasi terkirim: permintaan kembali ke tahap review (${msg(r)})`);
  r = await reviewer.c.rpc("review_record_save", { _subject_id: S6, _recommendation: "approve", _rationale: "Kirim ulang", _criteria: {} });
  const R6b = r.data;
  r = await reviewer.c.rpc("submit_review_recommendation", { _record_id: R6b });
  check(!r.error && (await statusOf(S6)) === "decision_pending", `reviewer mengirim rekomendasi baru (${msg(r)})`);
  r = await operator.c.rpc("tna_create", { _title: `TDD Tarik ${stamp}`, _subject_ids: [S6] });
  const T6 = r.data;
  await operator.c.rpc("tna_save", { _id: T6, _fields: fields({ recommendation: "close", recommendationNote: "Kebutuhan sudah dipenuhi program daerah setempat." }), _expected_updated_at: await updatedAt(T6) });
  r = await operator.c.rpc("tna_submit", { _id: T6, _expected_updated_at: await updatedAt(T6) });
  r = await reviewer.c.rpc("review_record_withdraw", { _record_id: R6b });
  check(/request_in_tna_review/.test(msg(r)), `rekomendasi tidak bisa ditarik selama TNA diajukan (${msg(r)})`);
} catch (e) {
  failed++;
  console.log("  FAIL", e.message);
} finally {
  const { data: tnas } = await svc.from("training_need_analyses").select("id").in("created_by", created);
  const tnaIds = (tnas ?? []).map((t) => t.id);
  if (tnaIds.length) {
    await svc.from("training_need_analyses").update({ result_program_draft_id: null }).in("id", tnaIds);
    await svc.from("governance_audit_log").delete().in("entity_id", tnaIds);
  }
  const { data: drafts } = await svc.from("academy_program_drafts").select("id").in("created_by", created);
  const draftIds = (drafts ?? []).map((d) => d.id);
  if (draftIds.length) {
    await svc.from("governance_audit_log").delete().in("entity_id", draftIds);
    await svc.from("academy_program_drafts").delete().in("id", draftIds);
  }
  if (tnaIds.length) await svc.from("training_need_analyses").delete().in("id", tnaIds);
  const { data: subs } = await svc.from("review_subjects").select("id").in("submitted_by", created);
  const ids = (subs ?? []).map((s) => s.id);
  if (ids.length) {
    await svc.from("review_records").delete().in("subject_id", ids);
    await svc.from("review_assignments").delete().in("subject_id", ids);
    await svc.from("review_decisions").delete().in("subject_id", ids);
    await svc.from("review_subject_revisions").delete().in("subject_id", ids);
    await svc.from("governance_audit_log").delete().in("subject_id", ids);
  }
  await svc.from("review_drafts").delete().in("submitter_id", created);
  if (ids.length) {
    const { error } = await svc.from("review_subjects").delete().in("id", ids);
    if (error) console.log("cleanup subjects", error.message);
  }
  await svc.from("governance_audit_log").delete().in("actor_id", created);
  await svc.from("platform_events").delete().in("actor_id", created);
  for (const id of created) await svc.from("rbac_user_roles").delete().eq("user_id", id);
  for (const id of created) {
    await svc.from("profiles").delete().eq("id", id);
    const { error } = await retry(() => svc.auth.admin.deleteUser(id));
    if (error) console.log("cleanup user", id, error.message);
  }
  const { data: left } = await svc.from("training_need_analyses").select("id").in("id", tnaIds.length ? tnaIds : ["00000000-0000-4000-8000-000000000000"]);
  const { data: leftS } = await svc.from("review_subjects").select("id").in("id", ids.length ? ids : ["00000000-0000-4000-8000-000000000000"]);
  console.log(`Data uji tersisa: ${(left?.length ?? 0) + (leftS?.length ?? 0)}`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

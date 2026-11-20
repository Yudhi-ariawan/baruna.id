// Live test: FB-05 Duplicate Check (Slide 25 PB-ACA-06, Slide 31 PB-KHU-02; migration
// 20261120030000; CATATAN_PERBAIKAN 2cb) against the database in .env.
// Creates temporary @example.test accounts and training requests, and deletes them
// afterwards. Knowledge Hub checks only READ the existing published resources.
// Run: npm run test:duplicate-check
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`, stamp = Date.now();
const created = [];
let passed = 0, failed = 0;
const check = (cond, label) => { if (cond) { passed++; console.log("  ok  ", label); } else { failed++; console.log("  FAIL", label); } };
const errOf = (r) => r.error?.message ?? "";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-dup-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_duplicate_check" });
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c };
}
// Same shape as buildTrainingNeedPatch (src/lib/training-requests/payload.ts), trimmed.
const patch = (topic) => ({
  title: topic, summary: "Uji cek duplikat", target_participants: "Government Officers", competency_gap: "-",
  proposed_topics: ["Fisheries Management"], geographic_focus: ["Indonesia"], delivery_preference: "online",
  requester_selected_learning_path: "facilitated", self_paced_alternative_found: false,
  metadata: { requester: { full_name: "TDD", email: "tdd@example.test", organization: "KKP", country: "Indonesia" }, participants: { count: "11–20" } },
});
async function send(user, topic) {
  const { data: draftId, error: e1 } = await user.c.rpc("training_need_draft_create", { _title: topic, _source_type: "external_submission" });
  if (e1) return { error: e1 };
  const { error: e2 } = await user.c.rpc("training_need_draft_update", { _draft_id: draftId, _patch: patch(topic) });
  if (e2) return { error: e2 };
  return user.c.rpc("training_need_draft_submit", { _draft_id: draftId });
}

try {
  console.log("\n[1] Migrasi ada");
  const probe = await svc.rpc("training_request_duplicate_check", { _subject_id: "00000000-0000-0000-0000-000000000000" });
  if (/Could not find the function|schema cache/.test(errOf(probe))) {
    check(false, "RPC cek duplikat ada — jalankan migrasi 20261120030000_duplicate_check.sql");
    throw new Error("migration_missing");
  }
  check(true, "RPC cek duplikat ada");

  const R = await persona("pemohon"), R2 = await persona("pemohon2"), A = await persona("approver", "approver"), V = await persona("reviewer", "reviewer");
  const { data: offering } = await svc.from("course_offerings").select("offering_code, offering_title")
    .eq("status", "published").is("publication_held_at", null).not("offering_title", "is", null).limit(1).maybeSingle();
  const topic = `TDD ${stamp} ${offering?.offering_title ?? "Budidaya Udang Vaname"}`;

  console.log("\n[2] Request a Training (Slide 25)");
  let r = await R.c.rpc("training_request_similar", { _title: offering?.offering_title ?? "Budidaya Udang Vaname" });
  check(!r.error && (!offering || r.data.programs.some((p) => p.code === offering.offering_code)),
    `peringatan dini menemukan program tayang yang mirip${offering ? ` (${offering.offering_code})` : ""}`);
  r = await send(R, topic);
  check(!r.error, `permintaan pertama diterima${r.error ? " — " + r.error.message : ""}`);
  const s1 = r.data;
  const meta = (await svc.from("review_subjects").select("metadata").eq("id", s1).single()).data?.metadata;
  check(!!meta?.duplicate_check?.checkedAt && Array.isArray(meta.duplicate_check.programs), "hasil cek duplikat tersimpan di pengajuan (jejak audit)");
  const ev = (await svc.from("platform_events").select("payload").eq("actor_id", R.id).eq("event_type", "submission_submitted").limit(1)).data?.[0];
  check(typeof ev?.payload?.duplicate_check?.similar_programs === "number", "event pengiriman mencatat ringkasan cek duplikat");
  r = await send(R, topic.toUpperCase().replace("TDD", "Pelatihan TDD"));
  check(/training_request_duplicate/.test(errOf(r)), "permintaan kembar milik sendiri yang masih diproses ditolak");
  const [a, b] = await Promise.all([send(R, `TDD ${stamp} Klik Ganda Pengawasan Pesisir`), send(R, `TDD ${stamp} Klik Ganda Pengawasan Pesisir`)]);
  check([a, b].filter((x) => !x.error).length === 1 && [a, b].some((x) => /training_request_duplicate/.test(errOf(x))),
    "dua kiriman bersamaan dengan judul sama: hanya satu yang masuk");
  r = await send(R, `${topic} Lanjutan Pemula`);
  check(!r.error, "judul mirip (bukan kembar) tetap boleh dikirim");
  r = await send(R2, topic);
  check(!r.error, "akun lain dengan judul sama tidak ditolak");
  const s2 = r.data;
  r = await R.c.rpc("training_request_similar", { _title: topic });
  check(r.data?.mine?.length >= 2 && r.data.others.length === 0, "pemohon melihat permintaan miripnya sendiri, bukan milik orang lain");
  r = await A.c.rpc("training_request_duplicate_check", { _subject_id: s2 });
  check(!r.error && r.data.current.others.length >= 1 && !!r.data.atSubmission, "Approver melihat permintaan serupa dari pemohon lain");
  r = await R.c.rpc("training_request_duplicate_check", { _subject_id: s2 });
  check(/forbidden/.test(errOf(r)), "pemohon lain tidak bisa membaca cek pengajuan orang");
  r = await V.c.rpc("training_request_duplicate_check", { _subject_id: s2 });
  check(/forbidden/.test(errOf(r)), "reviewer yang tidak ditugaskan tidak bisa membaca cek");
  await svc.from("review_assignments").insert({ subject_id: s2, reviewer_id: V.id, assigned_by: A.id, status: "active" });
  r = await V.c.rpc("training_request_duplicate_check", { _subject_id: s2 });
  check(!r.error && r.data.current.others.length >= 1, "reviewer yang ditugaskan melihat permintaan serupa");
  await svc.from("review_subjects").update({ current_status: "rejected" }).eq("id", s1);
  r = await send(R, topic);
  check(!r.error, "setelah permintaan lama ditolak, judul sama boleh diajukan lagi");
  r = await svc.rpc("training_request_similar", { _title: "x" });
  check(/authentication_required/.test(errOf(r)), "tanpa login ditolak");

  console.log("\n[3] Knowledge Hub (Slide 31)");
  const { data: kr } = await svc.from("knowledge_resources").select("id, title, external_url")
    .eq("current_status", "published").eq("visibility", "public").is("publication_held_at", null).limit(20);
  const withUrl = (kr ?? []).find((x) => x.external_url);
  const any = (kr ?? [])[0];
  if (!any) check(false, "ada publikasi tayang untuk diuji");
  else {
    r = await R.c.rpc("knowledge_resource_similar", { _title: any.title, _external_url: null, _exclude_subject: null });
    check(!r.error && r.data.published.some((p) => p.id === any.id), "kontributor diperingatkan: judul sama dengan publikasi tayang");
    check(Array.isArray(r.data?.inQueue) && r.data.inQueue.length === 0, "kontributor tidak melihat judul pengajuan orang lain di antrean");
    if (withUrl) {
      const u = withUrl.external_url.replace(/^https:\/\//i, "http://").toUpperCase() + "/";
      r = await R.c.rpc("knowledge_resource_similar", { _title: "", _external_url: u, _exclude_subject: null });
      check(r.data?.published?.[0]?.match === "url" && r.data.published[0].id === withUrl.id,
        "tautan sama ditemukan walau beda http/huruf besar/garis miring (butuh migrasi 20261120040000)");
      const yt = withUrl.external_url.match(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/)([A-Za-z0-9_-]{6,})/)?.[1];
      if (yt) {
        r = await R.c.rpc("knowledge_resource_similar", { _title: "", _external_url: `https://www.youtube.com/watch?v=${yt}&t=42`, _exclude_subject: null });
        check(r.data?.published?.[0]?.id === withUrl.id, "video YouTube yang sama ditemukan dari bentuk tautan lain (si= berbeda, watch?v=)");
      }
    }
    const { data: archived } = await svc.from("knowledge_resources").select("id, title").neq("current_status", "published").limit(1).maybeSingle();
    if (archived) {
      r = await R.c.rpc("knowledge_resource_similar", { _title: archived.title, _external_url: null, _exclude_subject: null });
      check(!r.data.published.some((p) => p.id === archived.id), "publikasi yang tidak tayang tidak dibocorkan");
    }
    r = await A.c.rpc("knowledge_resource_similar", { _title: any.title, _external_url: null, _exclude_subject: null });
    check(!r.error && Array.isArray(r.data.inQueue), "kurator mendapat daftar antrean");
  }
} catch (e) {
  if (e.message !== "migration_missing") { failed++; console.log("  FAIL exception:", e.message); }
} finally {
  const { data: subs } = await svc.from("review_subjects").select("id").in("submitted_by", created.length ? created : ["00000000-0000-0000-0000-000000000000"]);
  const ids = (subs ?? []).map((s) => s.id);
  if (ids.length) {
    for (const t of ["review_records", "review_assignments", "review_decisions", "review_subject_revisions", "governance_audit_log"]) await svc.from(t).delete().in("subject_id", ids);
  }
  if (created.length) await svc.from("review_drafts").delete().in("submitter_id", created);
  if (ids.length) await svc.from("review_subjects").delete().in("id", ids);
  if (created.length) {
    await svc.from("governance_audit_log").delete().in("actor_id", created);
    await svc.from("platform_events").delete().in("actor_id", created);
  }
  for (const id of created) {
    await svc.from("rbac_user_roles").delete().eq("user_id", id);
    await svc.from("profiles").delete().eq("id", id);
    await svc.auth.admin.deleteUser(id);
  }
  const { data: left } = await svc.from("review_subjects").select("id").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  console.log(`\n  pembersihan: data uji tersisa ${left?.length ?? 0}`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

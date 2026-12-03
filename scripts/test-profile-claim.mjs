/**
 * Live test: Profile Claim (Slide 37/38; migrations 20261124010000 #3a and
 * 20261124020000 #3b) against the Supabase database configured in .env.
 *
 * #3a an Operator makes a profile for someone without an account (duplicate check,
 *     claim link, not in the directory); an Approver may look but not create.
 * #3b the person claims it through the Join form (statement + proof required), a
 *     second claimant is auto-rejected when the first is approved, and the approved
 *     claim links the account to the SAME profile. A normal application that matches
 *     a published profile without an account is linked by the verifier.
 *
 * It WRITES test data (accounts @example.test, profiles, applications) and removes
 * everything at the end, even when a check fails.
 * Run: npm run test:profile-claim
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !serviceKey || !anonKey) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_PUBLISHABLE_KEY");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
// Random per run (like the other live tests); the temporary accounts are deleted at the end.
const password = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const users = [];
const expertIds = [];
let passed = 0;
const failures = [];
const ok = (cond, label) => { if (cond) { passed++; console.log("  ok", label); } else { failures.push(label); console.log("  FAIL", label); } };
const rejects = async (promise, pattern, label) => {
  const { error } = await promise;
  const good = Boolean(error) && pattern.test(error.message);
  if (!good) console.log("   got:", error ? error.message : "no error");
  ok(good, label);
};

async function mkUser(tag, role) {
  const email = `tdd.claim.${tag}.${stamp}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { display_name: `TDD ${tag}`, organization: "Instansi Uji", job_title: "Staf Uji", phone: "+6280000000000" },
  });
  if (error) throw new Error(`createUser ${tag}: ${error.message}`);
  const id = data.user.id;
  users.push(id);
  if (role) {
    const { data: r } = await admin.from("rbac_roles").select("id").eq("code", role).single();
    const { data: existing } = await admin.from("rbac_user_roles").select("id").eq("user_id", id).eq("is_primary", true);
    const { error: e } = existing?.length
      ? await admin.from("rbac_user_roles").update({ role_id: r.id, reason: "tdd" }).eq("id", existing[0].id)
      : await admin.from("rbac_user_roles").insert({ user_id: id, role_id: r.id, status: "active", is_primary: true, valid_from: new Date().toISOString(), reason: "tdd" });
    if (e) throw new Error(`role ${tag}: ${e.message}`);
  }
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error: signErr } = await client.auth.signInWithPassword({ email, password });
  if (signErr) throw new Error(`signIn ${tag}: ${signErr.message}`);
  return { id, client, email };
}

const payload = (u, name, extra = {}) => ({
  fullName: name, title: "Peneliti Rumput Laut", institution: "BRSDM KKP", country: "Indonesia",
  email: extra.email ?? u.email, phone: "0800000000", expertise: ["Aquaculture"], roles: ["trainer"],
  biography: `Biografi ${name}.`, structuredLanguages: [{ language: "Bahasa Indonesia", proficiency: "native" }],
  documents: extra.noProof ? [] : [{ category: "identity", path: `users/${u.id}/claim/identity-${stamp}.pdf`, name: "kartu.pdf", size: 1000, type: "application/pdf", uploadedAt: new Date().toISOString() }],
  ...(extra.claim ? { claimExpertId: extra.claim, claimCode: extra.code ?? null, claimProfileName: name,
    claimStatement: extra.statement ?? "Saya peneliti BRSDM KKP sejak 2015; profil ini memuat jabatan saya." } : {}),
});
async function apply(u, name, extra = {}) {
  const d = await u.client.rpc("expert_draft_create", { _display_name: name });
  if (d.error) throw new Error(`draft ${name}: ${d.error.message}`);
  const up = await u.client.rpc("expert_draft_update", { _draft_id: d.data, _patch: payload(u, name, extra) });
  if (up.error) throw new Error(`draft update ${name}: ${up.error.message}`);
  return { draftId: d.data, submit: () => u.client.rpc("expert_draft_submit", { _draft_id: d.data }),
    patch: (p) => u.client.rpc("expert_draft_update", { _draft_id: d.data, _patch: p }) };
}
const subject = async (sid) => (await admin.from("review_subjects").select("current_status, metadata, updated_at").eq("id", sid).single()).data;
const expert = async (id) => (await admin.from("experts").select("*").eq("id", id).single()).data;
const decide = (c, sid, d) => c.rpc("admin_expert_decide", { _subject_id: sid, _decision: d, _rationale: "Catatan verifikator uji", _expected_updated_at: null });
const createCandidate = (c, name, extra = {}) => c.rpc("admin_expert_candidate_create", {
  _name: name, _headline: "Peneliti Rumput Laut", _institution: "BRSDM KKP", _country: "Indonesia", _expertise: ["Aquaculture"],
  _email: extra.email ?? null, _note: "Dibutuhkan untuk uji Profile Claim otomatis", _request_id: null, _allow_duplicate: extra.allow ?? false });

async function cleanup() {
  console.log("\nMembersihkan data uji...");
  const { data: subjects } = await admin.from("review_subjects").select("id").in("submitted_by", users);
  const subjectIds = (subjects ?? []).map((s) => s.id);
  if (subjectIds.length) {
    const { data: ex } = await admin.from("experts").select("id").in("source_submission_id", subjectIds);
    for (const e of ex ?? []) if (!expertIds.includes(e.id)) expertIds.push(e.id);
  }
  const { data: made } = await admin.from("experts").select("id").in("created_by", users);
  for (const e of made ?? []) if (!expertIds.includes(e.id)) expertIds.push(e.id);
  if (expertIds.length) {
    await admin.from("admin_audit_log").delete().in("entity_id", expertIds);
    await admin.from("governance_audit_log").delete().in("entity_id", expertIds);
    await admin.from("experts").delete().in("id", expertIds);
  }
  if (subjectIds.length) {
    await admin.from("review_decisions").delete().in("subject_id", subjectIds);
    await admin.from("review_subject_revisions").delete().in("subject_id", subjectIds);
    await admin.from("governance_audit_log").delete().in("subject_id", subjectIds);
  }
  await admin.from("review_drafts").delete().in("submitter_id", users);
  if (subjectIds.length) await admin.from("review_subjects").delete().in("id", subjectIds);
  await admin.from("governance_audit_log").delete().in("actor_id", users);
  await admin.from("admin_audit_log").delete().in("actor_id", users);
  await admin.from("admin_audit_log").delete().in("target_user_id", users);
  await admin.from("rbac_user_roles").delete().in("user_id", users);
  let left = 0;
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) { left++; console.log("  gagal hapus user", id, error.message); }
  }
  const { count } = await admin.from("experts").select("id", { count: "exact", head: true }).in("id", expertIds.length ? expertIds : ["00000000-0000-0000-0000-000000000000"]);
  console.log(left || count ? `Selesai dengan ${left} akun / ${count} profil tersisa.` : "Selesai: database bersih.");
}

async function run() {
  const operator = await mkUser("operator", "operator");
  const adminUser = await mkUser("admin", "admin");
  const approver = await mkUser("approver", "approver");
  const claimantA = await mkUser("pengklaim-a", "registered_user");
  const claimantB = await mkUser("pengklaim-b", "registered_user");
  const normal = await mkUser("biasa", "registered_user");
  const outsider = await mkUser("luar", "registered_user");
  const name = `TDD Klaim Siti ${stamp}`;

  console.log("#3a. Profil tanpa akun (Candidate Expert Draft)");
  await rejects(createCandidate(outsider.client, name), /forbidden/, "pengguna biasa tidak bisa membuat profil tanpa akun");
  await rejects(createCandidate(approver.client, name), /forbidden/, "approver tidak membuat profil (pengelola: Operator/Admin)");
  const c = await createCandidate(operator.client, name, { email: claimantA.email });
  ok(!c.error && /^[0-9a-f]{24}$/.test(c.data?.claimCode ?? ""), `operator membuat profil draf dengan tautan klaim (${c.error?.message ?? "ok"})`);
  if (!c.data) throw new Error("profil draf uji tidak terbentuk");
  const cid = c.data.expertId;
  expertIds.push(cid);
  let e = await expert(cid);
  ok(e.original_contributor_id === null && e.visibility === "private" && e.current_status === "approved", "draf: tanpa akun, tidak tayang");
  const dir = await outsider.client.from("experts_directory_v").select("id").eq("id", cid);
  ok((dir.data ?? []).length === 0, "draf tidak muncul di direktori publik");
  const peek = await outsider.client.from("experts").select("claim_code").eq("id", cid);
  ok((peek.data ?? []).length === 0, "pengguna lain tidak bisa membaca baris draf (dan kodenya) langsung (RLS)");
  const again = await createCandidate(operator.client, name, { email: claimantA.email });
  ok(again.data?.replayed === true && again.data?.expertId === cid, "klik ganda tidak membuat profil kedua");
  await rejects(createCandidate(adminUser.client, name.toLowerCase()), /candidate_duplicate/, "orang lain membuat nama yang sama: ditolak (Duplicate Check)");
  const sim = await operator.client.rpc("admin_expert_profile_similar", { _name: "Orang Lain", _email: claimantA.email });
  ok((sim.data ?? []).some((x) => x.id === cid && x.matchReason === "email"), "peringatan saat mengetik: email sama");
  let list = await operator.client.rpc("admin_expert_unlinked_list", { _search: String(stamp), _scope: "open" });
  ok(list.data?.items?.[0]?.id === cid && list.data.items[0].claimCode === c.data.claimCode && list.data.canManage === true, "daftar Profil Tanpa Akun: operator melihat kode klaim");
  list = await approver.client.rpc("admin_expert_unlinked_list", { _search: String(stamp), _scope: "open" });
  ok(list.data?.items?.[0]?.claimCode === null && list.data.canManage === false, "approver melihat daftar tanpa kode klaim");
  const re = await operator.client.rpc("admin_expert_candidate_reissue_code", { _expert_id: cid, _expected_updated_at: e.updated_at });
  ok(!re.error && re.data.claimCode !== c.data.claimCode, `tautan klaim baru dibuat (${re.error?.message ?? "ok"})`);
  const code = re.data?.claimCode;
  await rejects(claimantA.client.rpc("expert_claim_target", { _code: c.data.claimCode, _slug: null }), /claim_target_not_found/, "tautan lama tidak berlaku lagi");
  await rejects(claimantA.client.rpc("expert_claim_target", { _code: null, _slug: e.slug }), /claim_target_not_found/, "draf tidak bisa diklaim lewat alamat profil tanpa kode");
  const tgt = await claimantA.client.rpc("expert_claim_target", { _code: code, _slug: null });
  ok(tgt.data?.expertId === cid && tgt.data?.institution === "BRSDM KKP", "tautan klaim membuka data profil untuk formulir");

  console.log("#3b. Klaim lewat formulir Join");
  const appA = await apply(claimantA, name, { claim: cid, code, noProof: true });
  await rejects(appA.submit(), /claim_evidence_required/, "tanpa bukti identitas ditolak database");
  await appA.patch(payload(claimantA, name, { claim: cid, code, statement: "pendek" }));
  await rejects(appA.submit(), /claim_statement_required/, "pernyataan pendek ditolak database");
  await appA.patch(payload(claimantA, name, { claim: cid, code: null }));
  await rejects(appA.submit(), /claim_target_not_available/, "klaim draf tanpa kode ditolak database");
  await appA.patch(payload(claimantA, name, { claim: cid, code }));
  const sA = await appA.submit();
  ok(!sA.error && sA.data, `klaim A terkirim (${sA.error?.message ?? "ok"})`);
  let m = (await subject(sA.data)).metadata;
  ok(m.link_expert_id === cid && m.claim?.match?.accountEmailMatches === true && m.claim?.match?.nameMatch === "same", "klaim tercatat; Match Check: email akun & nama sama");
  const appB = await apply(claimantB, `${name} B`, { claim: cid, code, statement: "Saya juga merasa profil ini milik saya sendiri." });
  const sB = await appB.submit();
  ok(!sB.error && (await subject(sB.data)).metadata.claim.match.otherOpenClaims === 1, `klaim B terkirim, terdeteksi klaim lain (${sB.error?.message ?? "ok"})`);
  await rejects(operator.client.rpc("admin_expert_candidate_archive", { _expert_id: cid, _reason: "uji arsip", _expected_updated_at: null }), /candidate_has_open_claim/, "profil dengan klaim menunggu tidak bisa diarsipkan");
  await rejects(claimantA.client.rpc("admin_expert_claim_info", { _subject_id: sA.data }), /forbidden/, "pengklaim tidak bisa membuka info verifikasi");
  const info = await approver.client.rpc("admin_expert_claim_info", { _subject_id: sA.data });
  ok(info.data?.claim?.expertId === cid && info.data?.linkable === true && info.data?.link?.matchNow?.otherOpenClaims === 1, "approver melihat klaim dan Match Check");

  console.log("#3b. Disetujui: akun ditautkan ke profil yang sama");
  const ap = await decide(approver.client, sA.data, "approve");
  e = await expert(cid);
  ok(!ap.error && e.original_contributor_id === claimantA.id && e.current_status === "published" && e.visibility === "public"
    && e.claim_code === null && e.source_submission_id === sA.data, `profil yang sama kini milik A dan tayang (${ap.error?.message ?? "ok"})`);
  const mine = await claimantA.client.from("experts").select("id").eq("id", cid);
  ok((mine.data ?? []).length === 1, "A bisa membaca profilnya sendiri (RLS pemilik)");
  const role = (await admin.from("rbac_user_roles").select("status, rbac_roles!inner(code)").eq("user_id", claimantA.id).eq("rbac_roles.code", "expert")).data?.[0]?.status;
  ok(role === "active", "peran expert diberikan ke A");
  const subB = await subject(sB.data);
  ok(subB.current_status === "rejected" && subB.metadata.claim_closed === "claimed_by_other", "klaim B otomatis ditolak dengan alasan");
  const decB = (await admin.from("review_decisions").select("rationale").eq("subject_id", sB.data)).data?.[0];
  ok(decB?.rationale?.includes("sudah diklaim"), "alasan penolakan tercatat untuk B");

  console.log("#3b. Pendaftaran biasa ditautkan ke profil tayang tanpa akun");
  const legacyName = `TDD Klaim Budi ${stamp}`;
  const { data: legacy, error: le } = await admin.from("experts").insert({ source_type: "admin_direct", created_by: operator.id, display_name: legacyName,
    slug: `tdd-klaim-budi-${stamp}`, current_status: "published", visibility: "public", verification_status: "institutionally_verified" }).select("id, slug").single();
  if (le) throw new Error(le.message);
  expertIds.push(legacy.id);
  const pub = await outsider.client.rpc("expert_claim_target", { _code: null, _slug: legacy.slug });
  ok(pub.data?.state === "published", "profil tayang tanpa akun bisa dibuka untuk diklaim lewat alamatnya");
  const appN = await apply(normal, legacyName, { noProof: true });
  const sN = await appN.submit();
  ok(!sN.error, `pendaftaran biasa terkirim (${sN.error?.message ?? "ok"})`);
  const infoN = await approver.client.rpc("admin_expert_claim_info", { _subject_id: sN.data });
  ok((infoN.data?.unlinkedMatches ?? []).some((x) => x.id === legacy.id), "verifikator ditawari profil tanpa akun yang cocok");
  await rejects(normal.client.rpc("admin_expert_set_link_target", { _subject_id: sN.data, _expert_id: legacy.id, _expected_updated_at: null }), /forbidden/, "pemohon tidak bisa menautkan sendiri");
  await rejects(approver.client.rpc("admin_expert_set_link_target", { _subject_id: sN.data, _expert_id: cid, _expected_updated_at: null }), /link_target_unavailable/, "profil yang sudah diklaim tidak bisa ditautkan");
  const sNrow = await subject(sN.data);
  const link = await approver.client.rpc("admin_expert_set_link_target", { _subject_id: sN.data, _expert_id: legacy.id, _expected_updated_at: sNrow.updated_at });
  ok(!link.error && link.data?.changed === true, `approver menautkan ke profil itu (${link.error?.message ?? "ok"})`);
  const apN = await decide(approver.client, sN.data, "approve");
  const leg = await expert(legacy.id);
  ok(!apN.error && leg.original_contributor_id === normal.id && leg.slug === legacy.slug && leg.current_status === "published",
    `disetujui: profil lama kini milik pendaftar, alamat tetap (${apN.error?.message ?? "ok"})`);
  const dupes = (await admin.from("experts").select("id").ilike("display_name", `%${stamp}%`).neq("current_status", "archived")).data ?? [];
  ok(dupes.length === 2, "tidak ada profil ganda yang terbentuk");
}

try {
  await run();
} catch (e) {
  failures.push(`error: ${e.message}`);
  console.log("ERROR", e.message);
} finally {
  await cleanup();
  console.log(`\n${passed} lulus, ${failures.length} gagal`);
  process.exit(failures.length ? 1 : 0);
}

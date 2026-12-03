// Live test (migrasi 20261203020000 + 20261203030000): sertifikat modul mandiri lewat persetujuan, melalui
// aplikasi yang berjalan (npm run dev, atau CONSOLE_TEST_URL). Membuat modul tayang
// sementara, peserta, dan approver sementara; menghapus semuanya di akhir.
// Run: npm run test:module-certificate-live
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const users = [];
let moduleId = null, passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const CERT = "/src/lib/learning/module-certificate.functions.ts";
const LEARN = "/src/lib/learning/learning.functions.ts";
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
const auth = (p) => (p ? { authorization: `Bearer ${p.token}` } : {});
async function get(p, file, exp, data) {
  const payload = JSON.stringify(await toJSONAsync({ data }));
  const res = await fetch(`${APP}/_serverFn/${fnId(file, exp)}?payload=${encodeURIComponent(payload)}`, { headers: { "x-tsr-serverFn": "true", accept: "application/json", ...auth(p) } });
  return decode(await res.text());
}
async function post(p, file, exp, data) {
  const res = await fetch(`${APP}/_serverFn/${fnId(file, exp)}`, {
    method: "POST",
    headers: { "x-tsr-serverFn": "true", accept: "application/json", "content-type": "application/json", ...auth(p) },
    body: JSON.stringify(await toJSONAsync({ data })),
  });
  return decode(await res.text());
}
const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-modcert-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  users.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_modcert" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, token: s.session.access_token };
}
const biodata = (nama) => ({
  nama, nip: "198001012005011001", tempatLahir: "Jakarta", tanggalLahir: "1980-01-01", jenisKelamin: "Laki-laki", agama: "Islam",
  jabatan: "Penyuluh Perikanan", pangkatGolongan: "Penata / III-c", pendidikanTerakhir: "S1", noHp: "+6281234567890",
  unitEselon1: "BPPSDM KP", instansiUnitKerja: "Pusat Pelatihan KP", alamatKantor: "Jl. Medan Merdeka Timur 16", provinsi: "DKI Jakarta",
  kabupatenKota: "Jakarta Pusat", fotoUrl: null,
});
async function saveBio(p, nama) {
  const { error } = await p.c.rpc("participant_biodata_save", { _biodata: biodata(nama), _source: "academy_biodata_peserta" });
  if (error) throw new Error(`biodata: ${error.message}`);
}
async function pass(p, score = 90) {
  const { error } = await svc.from("self_paced_enrollments").upsert({
    user_id: p.id, code: moduleId, title: "TDD Sertifikat Modul", source: "self-paced", completed: true, completed_at: new Date().toISOString(),
    completion_source: "server_quiz", score, completed_steps: { quiz: true },
  }, { onConflict: "user_id,code" });
  if (error) throw new Error(`pass: ${error.message}`);
}
const my = (p) => get(p, CERT, "getMyModuleCertificate", { moduleId });
const submit = (p, edits) => post(p, CERT, "submitModuleCertificate", { moduleId, edits });
const overview = (p, status) => get(p, CERT, "getModuleCompletionOverview", { status });
const decide = (p, item, decision, note) => post(p, CERT, "decideModuleCompletion", { id: item.id, decision, note, expectedUpdatedAt: item.updatedAt });

for (const f of [CERT, LEARN, NOTIF]) await fetch(APP + f); // dev mode registers the server functions
try {
  const author = await persona("author");
  const peserta = await persona("peserta");
  const kedua = await persona("kedua");
  const belum = await persona("belum");
  const approver = await persona("approver", "approver");
  const { data: mod, error } = await svc.from("module_registry").insert({
    source_type: "external_submission", created_by: author.id, original_contributor_id: author.id,
    title: `TDD Sertifikat Modul ${stamp}`, summary: "uji", estimated_learning_hours: 2, language: "English",
    verification_status: "governance_verified", visibility: "public", current_status: "published", publication_date: new Date().toISOString(),
  }).select("id").single();
  if (error) throw new Error(`module_registry: ${error.message}`);
  moduleId = mod.id;
  await saveBio(peserta, "Budi Santoso, S.Pi");
  await saveBio(kedua, "Siti Aminah");
  await saveBio(belum, "Belum Lulus");
  await pass(peserta, 90);
  await pass(kedua, 80);

  console.log("Peserta: status dan pengajuan");
  let m = await my(peserta);
  check(!m.error && m.data.passed === true && m.data.status === "none" && m.data.currentIdentity?.nama === "Budi Santoso, S.Pi", `lulus, belum diajukan, identitas dari biodata (${m.error ?? m.data.currentIdentity?.nama})`);
  let r = await submit(belum, undefined);
  check(/lulus kuis akhir/.test(r.error ?? ""), "belum lulus tidak bisa mengajukan");
  r = await submit(peserta, { pangkatGolongan: "Jenderal Bintang Lima" });
  check(/daftar yang sama dengan profil/.test(r.error ?? ""), "pangkat di luar daftar profil ditolak server");
  r = await submit(peserta, { nama: "Budi Santoso, S.Pi., M.Si" });
  check(!r.error && r.data.status === "pending_review" && r.data.identityChanged === true, `perbaikan nama + ajukan: menunggu persetujuan (${r.error ?? "ok"})`);
  const { data: bioRow } = await svc.from("participant_biodata").select("nama").eq("user_id", peserta.id).single();
  check(bioRow?.nama === "Budi Santoso, S.Pi., M.Si", "perbaikan tersimpan ke biodata resmi");
  m = await my(peserta);
  check(m.data.status === "pending_review" && m.data.submittedIdentity?.nama === "Budi Santoso, S.Pi., M.Si" && !m.data.certificateNumber, "pengajuan memakai identitas baru, belum ada nomor");
  const { error: direct } = await peserta.c.from("module_completions").insert({ user_id: peserta.id, module_id: moduleId, status: "approved", identity: {}, certificate_number: "PALSU" });
  check(Boolean(direct), "peserta tidak bisa menulis langsung ke tabel (menerbitkan sendiri)");

  console.log("Konsol: hak akses dan keputusan");
  check(Boolean((await overview(peserta, "pending_review")).error), "peserta tidak bisa membuka antrean");
  let ov = await overview(approver, "pending_review");
  let item = ov.data?.items?.find((i) => i.identity.nama === "Budi Santoso, S.Pi., M.Si");
  check(!ov.error && ov.data.canDecide && item?.identityChanged === true && item.score === 90, "approver melihat pengajuan, tanda identitas diperbarui, nilai 90");
  r = await decide(peserta, item, "approve", null);
  check(Boolean(r.error), "peserta tidak bisa menyetujui");
  r = await decide(approver, item, "data_fix", "x");
  check(/minimal 5/.test(r.error ?? ""), "minta perbaikan tanpa catatan ditolak");
  r = await decide(approver, item, "data_fix", "NIP belum sesuai data kepegawaian");
  check(!r.error && r.data.status === "data_fix", "minta perbaikan data");
  m = await my(peserta);
  check(m.data.status === "data_fix" && m.data.decisionNote === "NIP belum sesuai data kepegawaian", "peserta melihat catatan perbaikan");
  r = await submit(peserta, { nip: "198001012005011009" });
  check(!r.error && r.data.status === "pending_review", "peserta memperbaiki NIP dan mengajukan ulang");
  ov = await overview(approver, "pending_review");
  item = ov.data.items.find((i) => i.identity.nama === "Budi Santoso, S.Pi., M.Si");
  r = await decide(approver, { ...item, updatedAt: "2000-01-01T00:00:00Z" }, "approve", null);
  check(/berubah/.test(r.error ?? ""), "keputusan dengan data lama ditolak (dua admin bersamaan)");
  r = await decide(approver, item, "approve", null);
  const number = r.data?.certificate_number;
  check(!r.error && /^BARUNA-MODUL-\d{4}-\d{6}-[0-9A-F]{6}$/.test(number ?? ""), `disetujui, nomor unik ${number ?? r.error}`);
  r = await decide(approver, item, "approve", null);
  check(Boolean(r.error), "menyetujui dua kali ditolak");

  console.log("Setelah terbit");
  m = await my(peserta);
  check(m.data.status === "approved" && m.data.certificateNumber === number && m.data.submittedIdentity?.nip === "198001012005011009", "peserta melihat sertifikat dengan NIP yang diperbaiki");
  r = await submit(peserta, undefined);
  check(/sudah terbit/.test(r.error ?? ""), "tidak bisa mengajukan ulang setelah terbit");
  await saveBio(peserta, "Nama Diganti Belakangan");
  m = await my(peserta);
  check(m.data.submittedIdentity?.nama === "Budi Santoso, S.Pi., M.Si", "identitas di sertifikat dibekukan (perubahan biodata belakangan tidak ikut)");
  const v = await get(null, LEARN, "verifyCertificate", { number });
  check(!v.error && v.data.found === true && v.data.program.startsWith("TDD Sertifikat Modul") && v.data.holder.startsWith("B") && !v.data.holder.includes("udi"), `verifikasi publik tanpa login, nama disamarkan (${v.data?.holder})`);
  const bell = await get(peserta, NOTIF, "listMyNotifications", undefined);
  check((bell.data ?? []).some((n) => String(n.id).startsWith("module-cert-") && /Sertifikat terbit/.test(n.title)), "notifikasi lonceng: sertifikat terbit");
  const wibYear = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric" }).format(new Date());
  check(String(number).startsWith(`BARUNA-MODUL-${wibYear}-`), `tahun nomor sertifikat memakai WIB (${wibYear})`);

  console.log("Judul dan JP dibekukan saat terbit (migrasi 20261203030000)");
  const origTitle = `TDD Sertifikat Modul ${stamp}`;
  check(m.data.issuedModuleTitle === origTitle && m.data.issuedHours === 2, `judul dan JP tersimpan saat terbit (${m.data.issuedModuleTitle}, ${m.data.issuedHours} JP)`);
  // A later approved revision overwrites the module row; the issued certificate must not follow.
  const { error: revErr } = await svc.from("module_registry").update({ title: `${origTitle} v2`, estimated_learning_hours: 12 }).eq("id", moduleId);
  if (revErr) throw new Error(`revisi modul: ${revErr.message}`);
  m = await my(peserta);
  check(m.data.issuedModuleTitle === origTitle && m.data.issuedHours === 2, "revisi modul tidak mengubah judul/JP sertifikat yang sudah terbit");
  const v2 = await get(null, LEARN, "verifyCertificate", { number });
  check(v2.data?.program === origTitle, `verifikasi publik tetap memakai judul saat terbit (${v2.data?.program})`);

  console.log("Setujui banyak sekaligus");
  r = await submit(kedua, undefined);
  ov = await overview(approver, "pending_review");
  let seen = ov.data.items.filter((i) => i.moduleId === moduleId).map((i) => ({ id: i.id, expectedUpdatedAt: i.updatedAt }));
  r = await post(approver, CERT, "approveModuleCompletionsMany", { ids: seen.map((x) => x.id) });
  check(Boolean(r.error), "bentuk lama (hanya id, tanpa versi) ditolak");
  // The participant changes the request after the approver loaded the list.
  r = await submit(kedua, { jabatan: "Analis Perikanan" });
  check(!r.error && r.data.status === "pending_review", "peserta kedua mengubah jabatan setelah daftar dimuat");
  r = await post(approver, CERT, "approveModuleCompletionsMany", { items: seen });
  check(!r.error && r.data.approved === 0 && r.data.skipped.length === 1 && /berubah/.test(r.data.skipped[0].reason),
    `setujui sekaligus melewati pengajuan yang berubah (${r.error ?? JSON.stringify(r.data?.skipped?.[0]?.reason)})`);
  ov = await overview(approver, "pending_review");
  seen = ov.data.items.filter((i) => i.moduleId === moduleId).map((i) => ({ id: i.id, expectedUpdatedAt: i.updatedAt }));
  r = await post(approver, CERT, "approveModuleCompletionsMany", { items: seen });
  check(!r.error && r.data.approved === 1, `1 pengajuan disetujui sekaligus setelah dimuat ulang (${r.error ?? r.data.approved})`);
  const { data: rows } = await svc.from("module_completions").select("certificate_number, user_id, identity, module_title, learning_hours").eq("module_id", moduleId);
  check(rows.length === 2 && new Set(rows.map((x) => x.certificate_number)).size === 2, "dua sertifikat, nomor berbeda");
  const second = rows.find((x) => x.user_id === kedua.id);
  check(second?.identity?.jabatan === "Analis Perikanan" && second?.module_title === `${origTitle} v2` && Number(second?.learning_hours) === 12,
    "yang terbit memakai jabatan terbaru dan judul/JP modul pada saat disetujui");
  const { count: audits } = await svc.from("governance_audit_log").select("id", { count: "exact", head: true }).eq("entity_type", "module_completion").in("actor_id", users);
  check(audits >= 6, `jejak audit tercatat (${audits} kejadian)`);
} catch (err) {
  failed++;
  console.error("  FAIL (error)", err.message);
} finally {
  if (users.length) await svc.from("governance_audit_log").delete().in("actor_id", users);
  if (moduleId) {
    await svc.from("self_paced_enrollments").delete().eq("code", moduleId);
    await svc.from("module_registry").delete().eq("id", moduleId);
  }
  for (const id of users) {
    await svc.from("rbac_user_roles").delete().eq("user_id", id);
    await svc.from("participant_biodata").delete().eq("user_id", id);
    const { error } = await svc.auth.admin.deleteUser(id);
    if (error) console.log("  (hapus akun gagal:", error.message, ")");
  }
  const { count } = await svc.from("module_completions").select("id", { count: "exact", head: true }).in("user_id", users.length ? users : ["00000000-0000-0000-0000-000000000000"]);
  console.log(`  (bersih: modul uji dan ${users.length} akun uji dihapus; sisa pengajuan ${count ?? 0})`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

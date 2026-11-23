// Live test: Admin = the single Admin of Slide 16, Super Admin as the safety level
// (migration 20261123010000; CATATAN_PERBAIKAN 2ce) against the database in .env.
// Creates temporary @example.test accounts and deletes them (and their audit rows).
// Run: npm run test:admin-access
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${stamp}-Aa1!`, created = [];
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log("  ok  ", l); } else { failed++; console.log("  FAIL", l); } };
const errOf = (r) => r.error?.message ?? "";
const REASON = "Ditugaskan unit kerja untuk mengelola pengguna BARUNA mulai bulan ini.";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-admin-access-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_admin_access" });
    if (e) throw new Error(e.message);
  }
  await new Promise((r) => setTimeout(r, 1200)); // valid_from uses the database clock
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: le } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (le) throw new Error(le.message);
  return { id: u.user.id, c };
}
const hasRole = async (uid, code) =>
  ((await svc.from("rbac_user_roles").select("id, rbac_roles!inner(code)").eq("user_id", uid).eq("rbac_roles.code", code).eq("status", "active")).data ?? []).length > 0;
const perm = async (uid, p) => (await svc.rpc("has_permission", { _user_id: uid, _permission: p })).data === true;
const active = async (uid) => (await svc.from("profiles").select("is_active").eq("id", uid).single()).data?.is_active;

try {
  console.log("\n[1] Migrasi ada");
  const { data: probe } = await svc.from("rbac_role_permissions").select("permission_id").eq("role_id", roleId.admin);
  const { data: superP } = await svc.from("rbac_role_permissions").select("permission_id").eq("role_id", roleId.super_admin);
  const missing = (superP ?? []).filter((p) => !(probe ?? []).some((x) => x.permission_id === p.permission_id)).length;
  check(missing === 0, `admin memegang semua izin super admin (${(probe ?? []).length}/${(superP ?? []).length}; kurang ${missing}) — jalankan migrasi 20261123010000 bila gagal`);
  if (missing) throw new Error("migration_missing");

  const sup = await persona("super", "super_admin");
  const adm = await persona("admin", "admin");
  const adm2 = await persona("admin2", "admin");
  const user = await persona("user", null);

  console.log("\n[2] Admin penuh sesuai Slide 16");
  check((await perm(adm.id, "academy.approve")) && (await perm(adm.id, "knowledge.publish")) && (await perm(adm.id, "experts.verify")) && (await perm(adm.id, "events.review")),
    "admin bisa approve, publish, verify, dan review di menu");
  check((await perm(adm.id, "users.assign_role")) && (await perm(adm.id, "roles.manage")), "admin bisa mengatur peran (users.assign_role, roles.manage)");
  let r = await adm.c.rpc("assign_rbac_role", { _target_user_id: user.id, _role_code: "reviewer" });
  check(!r.error && (await hasRole(user.id, "reviewer")), `admin memberi peran reviewer (${errOf(r) || "ok"})`);
  r = await adm.c.rpc("revoke_rbac_role", { _target_user_id: user.id, _role_code: "reviewer" });
  check(!r.error && !(await hasRole(user.id, "reviewer")), "admin mencabut peran reviewer");

  console.log("\n[3] Pengaman: peran Admin/Super Admin khusus Super Admin");
  r = await adm.c.rpc("assign_rbac_role", { _target_user_id: user.id, _role_code: "admin" });
  check(/high_role_super_admin_only/.test(errOf(r)) && !(await hasRole(user.id, "admin")), "admin tidak bisa mengangkat admin baru");
  r = await adm.c.rpc("assign_rbac_role", { _target_user_id: adm.id, _role_code: "super_admin" });
  check(/high_role_super_admin_only/.test(errOf(r)) && !(await hasRole(adm.id, "super_admin")), "admin tidak bisa menjadikan dirinya super admin");
  r = await adm.c.rpc("revoke_rbac_role", { _target_user_id: adm2.id, _role_code: "admin" });
  check(/high_role_super_admin_only/.test(errOf(r)) && (await hasRole(adm2.id, "admin")), "admin tidak bisa mencabut peran admin lain");
  r = await adm.c.rpc("revoke_rbac_role", { _target_user_id: sup.id, _role_code: "super_admin" });
  check(/high_role_super_admin_only/.test(errOf(r)) && (await hasRole(sup.id, "super_admin")), "admin tidak bisa mencabut super admin");
  r = await adm.c.rpc("set_user_active", { _target_user_id: adm2.id, _is_active: false });
  check(/high_role_super_admin_only/.test(errOf(r)) && (await active(adm2.id)) === true, "admin tidak bisa menonaktifkan akun admin lain");
  r = await adm.c.rpc("set_user_active", { _target_user_id: sup.id, _is_active: false });
  check(/high_role_super_admin_only/.test(errOf(r)) && (await active(sup.id)) === true, "admin tidak bisa menonaktifkan super admin");
  r = await adm.c.rpc("set_user_active", { _target_user_id: user.id, _is_active: false });
  check(!r.error && (await active(user.id)) === false, "admin bisa menonaktifkan pengguna biasa");
  r = await adm.c.rpc("set_user_active", { _target_user_id: user.id, _is_active: true });
  check(!r.error && (await active(user.id)) === true, "admin mengaktifkan lagi pengguna itu");
  r = await sup.c.rpc("assign_rbac_role", { _target_user_id: user.id, _role_code: "admin" });
  check(!r.error && (await hasRole(user.id, "admin")), `super admin mengangkat admin (${errOf(r) || "ok"})`);
  r = await sup.c.rpc("revoke_rbac_role", { _target_user_id: user.id, _role_code: "admin" });
  check(!r.error && !(await hasRole(user.id, "admin")), "super admin mencabut peran admin itu");

  console.log("\n[4] Permintaan Peran (Slide 42) diputuskan Admin");
  r = await user.c.rpc("request_rbac_role_change", { _target_user_id: user.id, _role_code: "publisher", _action: "grant", _reason: REASON, _scope: {}, _valid_from: new Date().toISOString(), _valid_until: null });
  const pubReq = r.data;
  check(!r.error, `pengguna meminta peran Publisher (${errOf(r) || "ok"})`);
  r = await adm.c.rpc("decide_rbac_role_change", { _request_id: pubReq, _decision: "approve", _decision_note: null });
  check(r.data === "applied" && (await hasRole(user.id, "publisher")), `admin menyetujui, peran aktif (${errOf(r) || r.data})`);
  r = await adm.c.rpc("request_rbac_role_change", { _target_user_id: user.id, _role_code: "admin", _action: "grant", _reason: REASON, _scope: {}, _valid_from: new Date().toISOString(), _valid_until: null });
  const admReq = r.data;
  check(!r.error, `admin mengusulkan pengguna menjadi admin (${errOf(r) || "ok"})`);
  r = await adm2.c.rpc("decide_rbac_role_change", { _request_id: admReq, _decision: "approve", _decision_note: null });
  check(/high_role_super_admin_only/.test(errOf(r)) && !(await hasRole(user.id, "admin")), "admin lain tidak bisa menyetujui usulan peran admin");
  r = await sup.c.rpc("decide_rbac_role_change", { _request_id: admReq, _decision: "approve", _decision_note: "Disetujui" });
  check(r.data === "applied" && (await hasRole(user.id, "admin")), "super admin menyetujui usulan peran admin");
  r = await adm2.c.rpc("request_rbac_role_change", { _target_user_id: adm2.id, _role_code: "reviewer", _action: "grant", _reason: REASON, _scope: {}, _valid_from: new Date().toISOString(), _valid_until: null });
  const ownReq = r.data;
  r = await adm2.c.rpc("decide_rbac_role_change", { _request_id: ownReq, _decision: "approve", _decision_note: null });
  check(/separation_of_duties_required/.test(errOf(r)), "admin tidak bisa menyetujui permintaannya sendiri");
  r = await adm.c.rpc("decide_rbac_role_change", { _request_id: ownReq, _decision: "approve", _decision_note: null });
  check(r.data === "applied", "permintaan admin itu disetujui admin lain");

  console.log("\n[5] Jejak audit");
  const audit = (await svc.from("admin_audit_log").select("event_type").in("target_user_id", [user.id, adm2.id])).data ?? [];
  check(audit.some((a) => a.event_type === "role_assigned") && audit.some((a) => a.event_type === "role_change_applied") && audit.some((a) => a.event_type === "user_status_changed"),
    "pemberian peran, keputusan permintaan, dan perubahan status tercatat");
} catch (e) {
  if (e.message !== "migration_missing") { failed++; console.log("  FAIL exception:", e.message); }
} finally {
  if (created.length) {
    await svc.from("rbac_role_change_requests").delete().in("target_user_id", created);
    await svc.from("admin_audit_log").delete().in("actor_id", created);
    await svc.from("admin_audit_log").delete().in("target_user_id", created);
    await svc.from("user_roles").delete().in("user_id", created);
    await svc.from("rbac_user_roles").delete().in("user_id", created);
  }
  for (const id of created) { await svc.from("profiles").delete().eq("id", id); await svc.auth.admin.deleteUser(id); }
  console.log("\n  pembersihan: akun uji dihapus");
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

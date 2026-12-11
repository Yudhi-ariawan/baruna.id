// Live test: migrasi 20261211010000 (saran uji coba LMS, CATATAN 2dw) di database .env.
// Akun sementara, dihapus di akhir. Setelan popup dikembalikan seperti semula.
// Run: npm run test:lms-feedback-live
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const users = [];
let passed = 0, failed = 0, originalPopup = null;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const err = (r) => String(r.error?.message ?? "");

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role, name) {
  const email = `tdd-lmsfb-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: name ?? `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  users.push(u.user.id);
  if (role) await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_lms_feedback" });
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, email };
}
const submit = (p, o = {}) => p.c.rpc("lms_feedback_submit", {
  _module_id: null, _rating: 4, _problem_area: "video", _problem: "Video tersendat", _suggestion: "Tambah pilihan kualitas video", _device: "laptop", ...o,
});

try {
  const { data: setting, error: se } = await svc.from("lms_feedback_settings").select("popup_enabled").eq("id", true).single();
  if (se) throw new Error(`migrasi 20261211010000 belum dijalankan? ${se.message}`);
  originalPopup = setting.popup_enabled;
  await svc.from("lms_feedback_settings").update({ popup_enabled: true }).eq("id", true);

  const peserta = await persona("peserta", null, "Peserta Saran");
  const lain = await persona("lain");
  const approver = await persona("approver", "approver");
  const operator = await persona("operator", "operator");
  const { data: mod } = await svc.from("module_registry").select("id, title").eq("current_status", "published").limit(1).maybeSingle();

  console.log("Peserta");
  const st = await peserta.c.rpc("lms_feedback_state");
  check(!st.error && st.data.popupEnabled === true && st.data.sentCount === 0 && st.data.email === peserta.email && st.data.name === "Peserta Saran",
    `status popup berisi nama dan email akun yang login (${st.data?.name}, ${st.data?.email})`);
  let r = await submit(peserta, { _module_id: mod?.id ?? null });
  check(!r.error && typeof r.data === "string", `saran terkirim (${err(r) || "ok"})`);
  const { data: row } = await svc.from("lms_feedback").select("user_id, module_title, suggestion").eq("id", r.data).single();
  check(row?.user_id === peserta.id && (!mod || row.module_title === mod.title), "tersimpan atas akun yang login (bukan isian browser), judul modul ikut tercatat");
  check(/lms_feedback_rating_invalid/.test(err(await submit(peserta, { _rating: 6 }))), "penilaian 6 ditolak database");
  check(/lms_feedback_suggestion_invalid/.test(err(await submit(peserta, { _suggestion: "x".repeat(2001) }))), "saran lebih dari 2000 karakter ditolak database");
  check(/lms_feedback_choice_invalid/.test(err(await submit(peserta, { _problem_area: "hack" }))), "pilihan di luar daftar ditolak database");
  // Migration 20261211020000: the suggestion is optional (rating only); blank is stored as NULL.
  const onlyRating = await submit(peserta, { _problem_area: null, _problem: null, _suggestion: null, _device: null });
  const blank = await submit(peserta, { _suggestion: "   " });
  const { data: optRows } = await svc.from("lms_feedback").select("suggestion").in("id", [onlyRating.data, blank.data].filter(Boolean));
  check(!onlyRating.error && !blank.error && optRows?.length === 2 && optRows.every((x) => x.suggestion === null),
    `hanya penilaian tanpa saran diterima, saran spasi disimpan kosong (${err(onlyRating) || err(blank) || "ok"})`);
  check(/lms_feedback_rating_invalid/.test(err(await submit(lain, { _rating: null, _suggestion: null }))), "tanpa penilaian tetap ditolak (tidak ada kiriman kosong)");
  check(/lms_feedback_limit/.test(err(await submit(peserta))), "kiriman ke-4 dalam 24 jam ditolak (batas 3)");
  const burst = await Promise.all([1, 2, 3, 4, 5].map(() => submit(lain)));
  const { count: lainCount } = await svc.from("lms_feedback").select("id", { count: "exact", head: true }).eq("user_id", lain.id);
  check(burst.filter((x) => !x.error).length === 3 && lainCount === 3, `5 kiriman bersamaan (klik ganda/dua tab): tepat 3 diterima (${lainCount})`);
  const st2 = await peserta.c.rpc("lms_feedback_state");
  check(st2.data?.sentCount === 3 && st2.data?.sentToday === 3, "status mencatat 3 kiriman (popup tidak muncul sendiri lagi)");
  const direct = await peserta.c.from("lms_feedback").select("id");
  const directIns = await peserta.c.from("lms_feedback").insert({ user_id: lain.id, rating: 5, suggestion: "palsu atas nama orang lain" });
  check(Boolean(direct.error || (direct.data ?? []).length === 0) && Boolean(directIns.error), "tabel tidak bisa dibaca/ditulis langsung dari browser (tidak bisa memalsukan pengirim)");

  console.log("Konsol");
  check(/forbidden|42501/.test(err(await peserta.c.rpc("lms_feedback_list", { _limit: 50 }))), "peserta tidak bisa membuka daftar saran");
  const l = await approver.c.rpc("lms_feedback_list", { _limit: 2000 });
  const mine = (l.data?.items ?? []).filter((i) => i.email === peserta.email);
  check(!l.error && mine.length === 3 && mine.every((i) => i.name === "Peserta Saran") && mine.filter((i) => i.suggestion === null).length === 2
    && mine.some((i) => i.suggestion?.length > 0) && l.data.canToggle === true,
    "approver melihat saran lengkap dengan nama + email akun pengirim (termasuk yang hanya memberi penilaian)");
  const lo = await operator.c.rpc("lms_feedback_list", { _limit: 50 });
  check(!lo.error && lo.data.canToggle === false, "operator boleh membaca, tidak boleh mengubah popup");
  check(/forbidden|42501/.test(err(await operator.c.rpc("lms_feedback_set_popup", { _enabled: false }))), "operator tidak bisa mematikan popup");

  console.log("Matikan popup setelah uji");
  const off = await approver.c.rpc("lms_feedback_set_popup", { _enabled: false });
  check(!off.error && off.data === false, "approver mematikan popup");
  const st3 = await lain.c.rpc("lms_feedback_state");
  check(st3.data?.popupEnabled === false, "peserta melihat popup mati");
  check(/lms_feedback_closed/.test(err(await submit(peserta))), "saat popup mati, kiriman ditolak");
  const { data: audit } = await svc.from("governance_audit_log").select("event_type").eq("actor_id", approver.id).eq("event_type", "lms_feedback_popup_off");
  check((audit ?? []).length === 1, "mematikan popup tercatat di jejak audit");
} catch (e) {
  failed++;
  console.log("  FAIL (error)", e.message);
} finally {
  if (originalPopup !== null) await svc.from("lms_feedback_settings").update({ popup_enabled: originalPopup }).eq("id", true);
  if (users.length) {
    await svc.from("lms_feedback").delete().in("user_id", users);
    await svc.from("governance_audit_log").delete().in("actor_id", users);
  }
  for (const id of users) {
    await svc.from("rbac_user_roles").delete().eq("user_id", id);
    await svc.auth.admin.deleteUser(id);
  }
  const { count } = await svc.from("lms_feedback").select("id", { count: "exact", head: true }).in("user_id", users.length ? users : ["00000000-0000-0000-0000-000000000000"]);
  console.log(`  (bersih: ${users.length} akun uji dihapus, sisa saran uji ${count ?? 0}, popup dikembalikan ke ${originalPopup ? "menyala" : "mati"})`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

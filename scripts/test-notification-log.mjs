// Live test (CATATAN_PERBAIKAN 2co): notification_log after migration 20261201030000.
// Queue, claim, report, retry and permissions. Creates temporary @example.test accounts;
// their log rows are deleted with them. Run: npm run test:notification-log
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`, stamp = Date.now();
const created = [];
let passed = 0, failed = 0;
const check = (cond, label) => { if (cond) { passed++; console.log("  ok  ", label); } else { failed++; console.log("  FAIL", label); } };
const msg = (r) => r.error?.message ?? "ok";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-notiflog-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_notiflog" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c };
}
const enqueue = (db, recipient, nid, extra = {}) => db.rpc("notification_log_enqueue", {
  _recipient_id: recipient, _notification_id: nid, _channel: "email", _category: extra.category ?? "training_request",
  _title: extra.title ?? "Uji notifikasi", _body: "Isi uji", _target_url: extra.url ?? "/academy/training-requests" });
const mark = (id, token, outcome, error = null) => svc.rpc("notification_log_mark", {
  _id: id, _claim_token: token, _outcome: outcome, _error: error, _provider: "uji", _provider_message_id: outcome === "sent" ? `m-${stamp}` : null });
const rowOf = async (id) => (await svc.from("notification_log").select("*").eq("id", id).single()).data;
// Claim only this test's rows: rows of real users (if any) are released untouched below.
async function claimMine(limit = 10) {
  const r = await svc.rpc("notification_log_claim", { _limit: limit, _lease_seconds: 600 });
  if (r.error) throw new Error(r.error.message);
  const mine = [], others = [];
  for (const x of r.data ?? []) (created.includes(x.recipient_id) ? mine : others).push(x);
  for (const x of others) await svc.from("notification_log").update({ status: "queued", claim_token: null, claimed_at: null, attempts: x.attempts - 1 }).eq("id", x.id);
  return mine;
}

try {
  const user = await persona("user");
  const other = await persona("other");
  const admin = await persona("admin", "admin");

  console.log("\n== antre");
  const a = await enqueue(svc, user.id, `tdd-${stamp}-1`);
  const a2 = await enqueue(svc, user.id, `tdd-${stamp}-1`);
  check(!a.error && a.data === a2.data, `antre dua kali = satu baris (${msg(a)})`);
  const b = await enqueue(svc, other.id, `tdd-${stamp}-2`);
  check(!b.error && b.data !== a.data, "penerima lain = baris lain");
  let r = await enqueue(svc, user.id, `tdd-${stamp}-x`, { category: "bebas" });
  check(Boolean(r.error), `kategori tidak dikenal ditolak (${msg(r)})`);
  r = await enqueue(svc, user.id, `tdd-${stamp}-y`, { url: "https://contoh.example" });
  check(Boolean(r.error), `tautan luar ditolak (${msg(r)})`);
  check((await rowOf(a.data))?.status === "queued", "status awal queued");

  console.log("\n== klaim dan lapor");
  const claimed = await claimMine();
  check(claimed.length === 2 && claimed.every((x) => x.status === "sending" && x.claim_token && x.attempts === 1), `dua baris diklaim, masing-masing satu kali (${claimed.length})`);
  check((await claimMine()).length === 0, "klaim kedua tidak mengambil baris yang sama");
  const ca = claimed.find((x) => x.id === a.data), cb = claimed.find((x) => x.id === b.data);
  r = await mark(ca.id, "00000000-0000-4000-8000-000000000000", "sent");
  check(/claim_not_current/.test(msg(r)), `token salah ditolak (${msg(r)})`);
  r = await mark(ca.id, ca.claim_token, "sent");
  const sent = await rowOf(ca.id);
  check(r.data === "sent" && sent.sent_at && sent.provider_message_id === `m-${stamp}` && !sent.claim_token, `terkirim tercatat (${msg(r)})`);
  r = await mark(ca.id, ca.claim_token, "sent");
  check(/claim_not_current/.test(msg(r)), "lapor dua kali ditolak");
  r = await mark(cb.id, cb.claim_token, "error", "timeout SMTP");
  const retry = await rowOf(cb.id);
  const wait = (new Date(retry.next_attempt_at).getTime() - Date.now()) / 1000;
  check(r.data === "queued" && retry.last_error === "timeout SMTP" && wait > 90 && wait <= 125, `gagal sementara: antre lagi dengan jeda 2 menit (${Math.round(wait)} detik)`);
  await svc.from("notification_log").update({ attempts: 4, next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq("id", cb.id);
  const again = (await claimMine()).find((x) => x.id === cb.id);
  r = await mark(cb.id, again?.claim_token, "error", "ditolak server");
  check(r.data === "failed" && (await rowOf(cb.id)).attempts === 5, `percobaan habis: gagal permanen (${msg(r)})`);

  console.log("\n== hak akses");
  r = await user.c.from("notification_log").select("id, recipient_id");
  check(!r.error && r.data.length === 1 && r.data[0].recipient_id === user.id, `pengguna hanya melihat kirimannya sendiri (${r.data?.length ?? msg(r)})`);
  r = await admin.c.from("notification_log").select("id").in("recipient_id", [user.id, other.id]);
  check(!r.error && r.data.length === 2, `admin melihat semua (${r.data?.length ?? msg(r)})`);
  r = await user.c.from("notification_log").update({ status: "sent" }).eq("id", cb.id).select("id");
  check(Boolean(r.error) && (await rowOf(cb.id)).status === "failed", `pengguna tidak bisa mengubah (${r.error?.code ?? "TIDAK DITOLAK"})`);
  r = await user.c.from("notification_log").insert({ recipient_id: user.id, notification_id: "palsu", category: "other", title: "x" }).select("id");
  check(Boolean(r.error), `pengguna tidak bisa menulis langsung (${r.error?.code ?? "TIDAK DITOLAK"})`);
  r = await enqueue(user.c, user.id, `tdd-${stamp}-z`);
  check(Boolean(r.error), `pengguna tidak bisa mengantre (${msg(r)})`);
  r = await user.c.rpc("notification_log_claim", { _limit: 1, _lease_seconds: 600 });
  check(Boolean(r.error), `pengguna tidak bisa mengklaim (${msg(r)})`);
  r = await admin.c.rpc("notification_log_claim", { _limit: 1, _lease_seconds: 600 });
  check(Boolean(r.error), `admin pun tidak bisa mengklaim dari browser (${msg(r)})`);
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  r = await anon.from("notification_log").select("id").limit(1);
  check(Boolean(r.error) || (r.data ?? []).length === 0, `anon tidak bisa membaca (${r.error?.code ?? `${r.data?.length} baris`})`);
} catch (e) {
  failed++;
  console.log("  FAIL", e.message);
} finally {
  for (const id of created) await svc.auth.admin.deleteUser(id);
  const { count } = await svc.from("notification_log").select("id", { count: "exact", head: true }).in("recipient_id", created);
  console.log(`Data uji tersisa: ${count ?? "?"}`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

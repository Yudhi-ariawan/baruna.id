// Live test (CATATAN_PERBAIKAN 2cq): management report through the running app
// (npm run dev, or CONSOLE_TEST_URL). Who may read it, the period check on the server,
// and that a new record is counted in today's figures. Temporary @example.test
// accounts and one test request are deleted afterwards.
// Run: npm run test:management-report-live
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const created = [], subjects = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const REPORT = "/src/lib/reports/management-report.functions.ts", ACCESS = "/src/lib/governance/console-access.functions.ts";
const fnId = (file, exp) => Buffer.from(JSON.stringify({ file: `${file}?tss-serverfn-split`, export: `${exp}_createServerFn_handler` })).toString("base64url");
async function call(p, file, exp, data) {
  const payload = JSON.stringify(await toJSONAsync({ data }));
  const t = await (await fetch(`${APP}/_serverFn/${fnId(file, exp)}?payload=${encodeURIComponent(payload)}`,
    { headers: { "x-tsr-serverFn": "true", accept: "application/json", ...(p ? { authorization: `Bearer ${p.token}` } : {}) } })).text();
  try {
    const v = fromCrossJSON(JSON.parse(t), { refs: new Map(), plugins: [] });
    return v?.result !== undefined ? { data: v.result } : { error: String(v?.error?.message ?? t.slice(0, 160)) };
  } catch {
    const m = t.match(/"message":\{"t":1,"s":"((?:[^"\\]|\\.)*)"\}/);
    return { error: m ? JSON.parse(`"${m[1]}"`) : t.slice(0, 160) };
  }
}
const report = (p, from, to) => call(p, REPORT, "getManagementReport", { from, to });
const metric = (r, key) => r.data?.rows?.find((x) => x.key === key)?.total;

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-report-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_report" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, token: s.session.access_token };
}

await fetch(APP + REPORT); // dev mode registers the server functions once the module is loaded
await fetch(APP + ACCESS);
const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
try {
  const approver = await persona("approver", "approver");
  const operator = await persona("operator", "operator");
  const admin = await persona("admin", "admin");
  const reviewer = await persona("reviewer", "reviewer");
  const participant = await persona("participant", "participant");

  console.log("\n== siapa yang boleh membaca");
  for (const [label, p] of [["approver", approver], ["operator", operator], ["admin", admin]]) {
    const r = await report(p, today, today);
    check(!r.error && r.data.rows.length === 19 && r.data.months.length === 1, `${label} membuka laporan (${r.error ?? `${r.data.rows.length} indikator`})`);
  }
  for (const [label, p] of [["reviewer", reviewer], ["peserta", participant]]) {
    const r = await report(p, today, today);
    check(Boolean(r.error) && !r.data, `${label} ditolak (${(r.error ?? "TIDAK DITOLAK").slice(0, 60)})`);
  }
  const anon = await report(null, today, today);
  check(Boolean(anon.error) && !anon.data, "tanpa login ditolak");
  let a = await call(approver, ACCESS, "getGovernanceConsoleAccess", undefined);
  check(a.data?.menus?.reports?.read === true, "menu Laporan Manajemen tampil untuk approver");
  a = await call(reviewer, ACCESS, "getGovernanceConsoleAccess", undefined);
  check(a.data?.menus?.reports?.read === false, "menu Laporan Manajemen tidak tampil untuk reviewer");

  console.log("\n== periode diperiksa server");
  let r = await report(approver, "2026-12-01", "2026-11-01");
  check(/sesudah tanggal awal/.test(r.error ?? ""), `tanggal terbalik ditolak (${r.error ?? "TIDAK DITOLAK"})`);
  r = await report(approver, "2020-01-01", today);
  check(/3 tahun/.test(r.error ?? ""), `lebih dari 3 tahun ditolak (${r.error ?? "TIDAK DITOLAK"})`);

  console.log("\n== angka mengikuti data");
  const before = await report(approver, today, today);
  const ins = await svc.from("review_subjects").insert({ kind: "training_need", title: `TDD laporan ${stamp}`, submitted_by: participant.id, current_status: "pending" }).select("id").single();
  if (ins.error) throw new Error(ins.error.message);
  subjects.push(ins.data.id);
  const after = await report(operator, today, today); // another person, so no cached copy
  check(metric(after, "tn_submitted") === metric(before, "tn_submitted") + 1, `permintaan pelatihan baru terhitung (${metric(before, "tn_submitted")} -> ${metric(after, "tn_submitted")})`);
  const month = await report(approver, `${today.slice(0, 7)}-01`, today);
  const row = month.data?.rows?.find((x) => x.key === "tn_submitted");
  check(row && row.byMonth[today.slice(0, 7)] === row.total && row.total >= metric(after, "tn_submitted"), "rincian bulan sama dengan total untuk periode satu bulan");
  console.log("\n== bagian tambahan: kinerja layanan, per program, pemakaian KH");
  const SECTIONS = "/src/lib/reports/report-sections.functions.ts";
  await fetch(APP + SECTIONS);
  const year = { from: `${today.slice(0, 4)}-01-01`, to: today };
  const sla = await call(approver, SECTIONS, "getReportServicePerformance", year);
  const tnPending = sla.data?.find((x) => x.kind === "training_need" && x.step === "pending");
  check(!sla.error && tnPending?.targetHours === 72, `kinerja layanan terbaca, target Permintaan Pelatihan 72 jam (${sla.error ?? tnPending?.targetHours})`);
  check(tnPending?.openNow >= 1, `permintaan uji yang baru masuk terhitung "berjalan" di tahap cek kelengkapan (${tnPending?.openNow})`);
  const progs = await call(operator, SECTIONS, "getReportPrograms", year);
  check(!progs.error && Array.isArray(progs.data) && progs.data.every((x) => x.passRatePct === null || (x.passRatePct >= 0 && x.passRatePct <= 100)),
    `rincian per program terbaca (${progs.error ?? `${progs.data.length} program`})`);
  const kh = await call(admin, SECTIONS, "getReportKnowledgeUsage", undefined);
  check(!kh.error && kh.data.totals.resources >= kh.data.top.length && kh.data.top.length <= 10, `pemakaian KH terbaca (${kh.error ?? `${kh.data.totals.resources} resource`})`);
  for (const [name, data] of [["getReportServicePerformance", year], ["getReportPrograms", year], ["getReportKnowledgeUsage", undefined]]) {
    const denied = await call(reviewer, SECTIONS, name, data);
    check(Boolean(denied.error) && !denied.data, `${name}: reviewer ditolak`);
  }

  const yesterday = new Date(Date.now() + 7 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
  const past = await report(approver, yesterday, yesterday);
  const pastAgain = await report(admin, yesterday, yesterday);
  check(metric(past, "tn_submitted") === metric(pastAgain, "tn_submitted"), "data hari ini tidak masuk periode kemarin");
} catch (e) {
  failed++;
  console.log("  FAIL", e.message);
} finally {
  if (subjects.length) {
    await svc.from("review_subject_status_history").delete().in("subject_id", subjects);
    await svc.from("review_subjects").delete().in("id", subjects);
  }
  if (created.length) await svc.from("rbac_user_roles").delete().in("user_id", created);
  let left = 0;
  for (const id of created) {
    let res = await svc.auth.admin.deleteUser(id);
    // A row written by a trigger can still hold the account for a moment: try once more.
    if (res.error) { await new Promise((r) => setTimeout(r, 1500)); res = await svc.auth.admin.deleteUser(id); }
    if (res.error) left++;
  }
  const rest = (await svc.from("review_subjects").select("id", { count: "exact", head: true }).in("id", subjects.length ? subjects : ["00000000-0000-4000-8000-000000000000"])).count;
  console.log(left || rest ? `Tersisa: ${left} akun, ${rest} pengajuan uji.` : "Data uji tersisa: 0");
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

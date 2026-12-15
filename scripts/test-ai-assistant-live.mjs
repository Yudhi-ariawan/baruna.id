// Live test (CATATAN_PERBAIKAN 2ed, migration 20261215010000): Asisten BARUNA against the
// real database, and the askAssistant server function through the running DEV server
// (CONSOLE_TEST_URL, e.g. http://localhost:8090; a production build hashes server
// function ids). Settings are changed during the test and restored at the end;
// temporary accounts and their logs are deleted.
// Run: npm run test:ai-assistant-live
import { createClient } from "@supabase/supabase-js";
import { toJSONAsync, fromCrossJSON } from "seroval";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const APP = (process.env.CONSOLE_TEST_URL || process.env.APP_BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const created = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const errOf = (r) => r.error?.message ?? "";

const FILE = "/src/lib/assistant/assistant.functions.ts";
const fnId = (exp) => Buffer.from(JSON.stringify({ file: `${FILE}?tss-serverfn-split`, export: `${exp}_createServerFn_handler` })).toString("base64url");
async function callFn(p, exp, data, method = "POST") {
  const payload = JSON.stringify(await toJSONAsync({ data }));
  const headers = { "x-tsr-serverFn": "true", accept: "application/json", authorization: `Bearer ${p.token}` };
  const res = method === "GET"
    ? await fetch(`${APP}/_serverFn/${fnId(exp)}?payload=${encodeURIComponent(payload)}`, { headers })
    : await fetch(`${APP}/_serverFn/${fnId(exp)}`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: payload });
  const t = await res.text();
  let v;
  try {
    v = fromCrossJSON(JSON.parse(t), { refs: new Map(), plugins: [] });
  } catch {
    // A thrown Error is not decodable without seroval's Error plugin: read its message from the raw body.
    const message = t.match(/"message"\s*:\s*\{[^}]*"s"\s*:\s*"([^"]*)"/)?.[1];
    if (message) return { error: message };
    throw new Error(`${exp}: ${t.slice(0, 200)}`);
  }
  if (v?.error) return { error: v.error?.message ?? String(v.error) };
  if (v?.result === undefined) throw new Error(`${exp}: ${t.slice(0, 200)}`);
  return { result: v.result };
}

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-ai-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD AI ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role) await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_ai_assistant" });
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c, token: s.session.access_token };
}

const { data: original, error: oe } = await svc.from("ai_assistant_settings").select("enabled, daily_limit").eq("id", true).maybeSingle();
if (oe || !original) { console.error("Migrasi 20261215010000 belum dijalankan:", oe?.message); process.exit(1); }
const setAs = (p, enabled, limit) => p.c.rpc("ai_assistant_admin_set", { _enabled: enabled, _daily_limit: limit });

try {
  const approver = await persona("approver", "approver");
  const peserta = await persona("peserta");
  const kedua = await persona("kedua");

  console.log("\n== Pengaturan (Approver/Admin, tercatat di audit)");
  check(!errOf(await setAs(approver, true, 2)), "approver mengatur jatah 2 per hari");
  const { data: audit } = await svc.from("governance_audit_log").select("event_type, after").eq("actor_id", approver.id).eq("event_type", "ai_assistant_settings_changed");
  check((audit ?? []).some((a) => a.after?.daily_limit === 2), "perubahan tercatat di governance_audit_log");
  check(/forbidden/.test(errOf(await setAs(peserta, true, 200))), "peserta tidak bisa mengubah pengaturan");
  check(/ai_assistant_settings_invalid/.test(errOf(await setAs(approver, true, 0))) && /ai_assistant_settings_invalid/.test(errOf(await setAs(approver, true, 201))), "jatah di luar 1-200 ditolak");

  console.log("\n== Jatah harian");
  let st = (await peserta.c.rpc("ai_assistant_state")).data;
  check(st?.enabled === true && st.dailyLimit === 2 && st.usedToday === 0 && st.remaining === 2, `state awal (${JSON.stringify(st)})`);
  check(/ai_assistant_question_invalid/.test(errOf(await peserta.c.rpc("ai_assistant_begin", { _question: "ab", _masked: false }))), "pertanyaan < 3 karakter ditolak");
  const b1 = await peserta.c.rpc("ai_assistant_begin", { _question: "Pertanyaan uji satu", _masked: false });
  check(!b1.error && b1.data?.remaining === 1, "pertanyaan 1 diterima, sisa 1");
  const b2 = await peserta.c.rpc("ai_assistant_begin", { _question: "Pertanyaan uji dua", _masked: false });
  check(!b2.error && b2.data?.remaining === 0, "pertanyaan 2 diterima, sisa 0");
  check(/ai_assistant_limit/.test(errOf(await peserta.c.rpc("ai_assistant_begin", { _question: "Pertanyaan uji tiga", _masked: false }))), "pertanyaan 3 ditolak: jatah habis");
  const par = await Promise.all([1, 2, 3, 4].map((i) => kedua.c.rpc("ai_assistant_begin", { _question: `Paralel ${i}`, _masked: false })));
  check(par.filter((r) => !r.error).length === 2, `4 kiriman bersamaan (dua tab), tepat 2 diterima (${par.filter((r) => !r.error).length})`);

  console.log("\n== Log hanya ditulis server");
  check(Boolean(errOf(await peserta.c.rpc("ai_assistant_finish", { _id: b1.data.id, _mode: "ai", _reason: null, _answer: "palsu", _sources: [],
    _provider: null, _model: null, _error_detail: null, _latency_ms: 1, _input_tokens: 0, _output_tokens: 0 }))), "peserta tidak bisa menutup/memalsukan log");
  const direct = await peserta.c.from("ai_assistant_logs").select("id");
  check(Boolean(direct.error) || (direct.data ?? []).length === 0, "tabel log tidak bisa dibaca langsung dari browser");
  check(Boolean(errOf(await peserta.c.from("ai_assistant_logs").insert({ user_id: peserta.id, question: "sisip langsung" }))), "tabel log tidak bisa ditulis langsung");
  const fin = { _mode: "sources", _reason: "not_configured", _answer: null, _sources: [{ n: 1, kind: "knowledge", title: "X", url: "/x" }],
    _provider: null, _model: null, _error_detail: null, _latency_ms: 12, _input_tokens: null, _output_tokens: null };
  check((await svc.rpc("ai_assistant_finish", { _id: b1.data.id, ...fin })).data === true, "server menutup log yang pending");
  check((await svc.rpc("ai_assistant_finish", { _id: b1.data.id, ...fin, _answer: "ubah" })).data === false, "log yang sudah selesai tidak bisa ditimpa");

  console.log("\n== Konsol");
  check(/forbidden/.test(errOf(await peserta.c.rpc("ai_assistant_admin_list", { _limit: 10 }))), "peserta tidak bisa membaca log");
  const list = (await approver.c.rpc("ai_assistant_admin_list", { _limit: 50 })).data;
  const mine = (list?.items ?? []).filter((i) => i.email?.includes(`-${stamp}@`));
  check(mine.length === 4 && mine.some((i) => i.status === "done" && i.sources?.[0]?.title === "X"), `approver melihat log dengan nama/email dan sumber (${mine.length})`);
  check(Boolean(errOf(await anon.rpc("ai_assistant_state"))) && Boolean(errOf(await anon.rpc("ai_assistant_begin", { _question: "tanpa login", _masked: false }))), "pengunjung tanpa login ditolak");

  console.log("\n== Dinonaktifkan");
  check(!errOf(await setAs(approver, false, 5)), "approver menonaktifkan asisten");
  st = (await kedua.c.rpc("ai_assistant_state")).data;
  check(st?.enabled === false, "state: nonaktif");
  const third = await persona("ketiga");
  check(/ai_assistant_disabled/.test(errOf(await third.c.rpc("ai_assistant_begin", { _question: "Masih bisa?", _masked: false }))), "pertanyaan ditolak saat nonaktif");
  check(!errOf(await setAs(approver, true, 5)), "diaktifkan lagi, jatah 5");

  console.log("\n== Fungsi server askAssistant (dev server)");
  let devUp = true;
  try { await fetch(APP + FILE); } catch { devUp = false; }
  if (!devUp) {
    console.log(`  (dilewati: dev server ${APP} tidak berjalan)`);
  } else {
    const { data: kh } = await anon.from("knowledge_resources").select("title").eq("current_status", "published").eq("visibility", "public").limit(20);
    const sample = (kh ?? []).map((r) => r.title).find((t) => t && t.split(" ").length >= 3) ?? "pelatihan";
    const q = `Apa isi ${sample}? kirim ke tdd.${stamp}@example.test`;
    const r = await callFn(third, "askAssistant", { question: q });
    check(!r.error && ["ai", "sources"].includes(r.result.mode), `askAssistant menjawab (mode ${r.result?.mode}, alasan ${r.result?.reason}) ${r.error ?? ""}`);
    check((r.result?.sources ?? []).length > 0 && r.result.sources.every((s, i) => s.n === i + 1 && s.url.startsWith("/")), `sumber bernomor dengan tautan (${(r.result?.sources ?? []).map((s) => s.title).slice(0, 2).join(" | ")})`);
    check(r.result?.mode === "ai" ? r.result.cited.length > 0 && Boolean(r.result.answer) : r.result?.answer === null, "mode AI wajib bersitasi; mode sumber tanpa teks AI");
    check(r.result?.questionMasked === true, "email di pertanyaan disamarkan");
    const { data: logRow } = await svc.from("ai_assistant_logs").select("status, question, question_masked, sources, mode").eq("user_id", third.id).maybeSingle();
    check(logRow?.status === "done" && !logRow.question.includes("@") && logRow.question_masked && logRow.sources.length === r.result.sources.length,
      "log tersimpan selesai, tanpa email, dengan sumber yang sama");
    const st2 = await callFn(third, "getAssistantState", undefined, "GET");
    check(st2.result?.remaining === 4 && typeof st2.result.aiConfigured === "boolean", `getAssistantState: sisa 4, aiConfigured=${st2.result?.aiConfigured}`);
    const none = await callFn(third, "askAssistant", { question: "zzqx wqyy plmk" });
    check(none.result?.reason === "no_sources" && none.result.sources.length === 0, "pertanyaan tanpa sumber cocok: no_sources");
    // "peserta" used 2 questions above; the limit is 5 since the re-enable step, so set 2 again.
    await setAs(approver, true, 2);
    const over = await callFn(peserta, "askAssistant", { question: "Pelatihan apa saja?" });
    check(Boolean(over.error?.includes("Jatah")), `jatah habis: pesan jelas dari server (${over.error ?? "tidak ditolak"})`);
  }
} catch (e) {
  failed++;
  console.error("  FAIL", e instanceof Error ? e.message : e);
} finally {
  await svc.from("ai_assistant_settings").update({ enabled: original.enabled, daily_limit: original.daily_limit }).eq("id", true);
  if (created.length) {
    await svc.from("ai_assistant_logs").delete().in("user_id", created);
    await svc.from("governance_audit_log").delete().in("actor_id", created);
    await svc.from("rbac_user_roles").delete().in("user_id", created);
    for (const id of created) await svc.auth.admin.deleteUser(id);
  }
  const { data: back } = await svc.from("ai_assistant_settings").select("enabled, daily_limit").eq("id", true).maybeSingle();
  console.log(`\nPengaturan dikembalikan: aktif=${back?.enabled}, jatah=${back?.daily_limit}`);
}
console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

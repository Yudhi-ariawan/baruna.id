// Unit test: src/lib/supabase-rpc-retry.server.ts (ulang otomatis RPC saat jaringan ke
// Supabase putus sesaat; simulasi 30 penonton 10 Des, CATATAN 2du). Run: npm run test:rpc-retry
import { isTransientNetworkError, rpcWithNetworkRetry } from "../src/lib/supabase-rpc-retry.server.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

/** A fake supabaseAdmin whose rpc answers from a script of outcomes, one per call. */
function fakeClient(outcomes) {
  const calls = [];
  return {
    calls,
    async rpc(fn, args) {
      calls.push({ fn, args });
      const next = outcomes[Math.min(calls.length - 1, outcomes.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
  };
}
const net = { data: null, error: { message: "TypeError: fetch failed" } };
const ok = { data: { furthest: 60 }, error: null };

check(isTransientNetworkError("TypeError: fetch failed"), "\"fetch failed\" dianggap gangguan jaringan");
check(isTransientNetworkError("read ECONNRESET") && isTransientNetworkError("Connect Timeout Error (UND_ERR_CONNECT_TIMEOUT)"), "ECONNRESET dan batas waktu sambung dianggap gangguan jaringan");
check(!isTransientNetworkError("checkpoint_not_reached") && !isTransientNetworkError("quiz_closed") && !isTransientNetworkError("stale_question"), "galat dari database bukan gangguan jaringan");

let c = fakeClient([net, net, ok]);
let r = await rpcWithNetworkRetry(c, "module_video_heartbeat", { _position: 60 });
check(!r.error && r.data?.furthest === 60 && c.calls.length === 3, `putus 2 kali lalu berhasil: hasil dikembalikan setelah 3 panggilan (${c.calls.length})`);
check(c.calls.every((x) => x.fn === "module_video_heartbeat" && x.args._position === 60), "setiap ulangan memanggil fungsi dan argumen yang sama");

c = fakeClient([net]);
r = await rpcWithNetworkRetry(c, "module_quiz_session_save", {});
check(r.error?.message === "TypeError: fetch failed" && c.calls.length === 3, `putus terus: berhenti setelah 3 panggilan dan galatnya diteruskan (${c.calls.length})`);

c = fakeClient([{ data: null, error: { message: "checkpoint_not_reached" } }, ok]);
r = await rpcWithNetworkRetry(c, "module_video_question", {});
check(r.error?.message === "checkpoint_not_reached" && c.calls.length === 1, "galat database tidak diulang");

c = fakeClient([new Error("read ECONNRESET"), ok]);
r = await rpcWithNetworkRetry(c, "module_video_session", {});
check(!r.error && c.calls.length === 2, "rpc yang melempar ECONNRESET diulang lalu berhasil");

c = fakeClient([net, ok]);
r = await rpcWithNetworkRetry(c, "module_video_answer", {}, 1);
check(r.error && c.calls.length === 1, "tries=1 (kirim jawaban kuis sela): tidak pernah diulang");

c = fakeClient([ok]);
r = await rpcWithNetworkRetry(c, "module_quiz_status", {});
check(!r.error && c.calls.length === 1, "berhasil langsung: satu panggilan saja");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

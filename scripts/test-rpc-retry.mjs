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

// A call that hangs (uji kantor 11 Des): cut off by the time limit, then retried.
function hangingThenOk() {
  const calls = [];
  return {
    calls,
    rpc(fn) {
      calls.push(fn);
      const n = calls.length;
      let signal = null;
      const builder = {
        abortSignal(s) { signal = s; return builder; },
        then(resolve) {
          if (n > 1) return resolve(ok);
          // First call never answers by itself; it ends only when the signal aborts.
          signal?.addEventListener("abort", () => resolve({ data: null, error: { message: `AbortError: ${signal.reason?.message ?? "aborted"}` } }));
        },
      };
      return builder;
    },
  };
}
c = hangingThenOk();
const t0 = Date.now();
r = await rpcWithNetworkRetry(c, "module_video_heartbeat", {}, 3, 200);
check(!r.error && c.calls.length === 2 && Date.now() - t0 < 2000, `panggilan yang menggantung diputus setelah batas waktu lalu diulang dan berhasil (${Date.now() - t0} ms)`);
c = hangingThenOk();
const t1 = Date.now();
let settled = false;
const p1 = rpcWithNetworkRetry(c, "module_video_answer", {}, 1, 200).then(() => { settled = true; });
await new Promise((res) => setTimeout(res, 500));
check(!settled && c.calls.length === 1, "kirim jawaban (tidak diulang) tidak diberi batas waktu: tidak diputus di tengah jalan");
void p1; void t1; // never settles on purpose; process.exit below ends the run

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

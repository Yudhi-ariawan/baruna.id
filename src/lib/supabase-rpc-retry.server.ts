// ============================================================================
// Ulang otomatis panggilan RPC Supabase yang putus di jaringan (server saja).
// ----------------------------------------------------------------------------
// Simulasi 30 penonton video interaktif (10 Des, CATATAN 2du): koneksi laptop
// server ke Supabase sempat tersendat, beberapa panggilan gagal "fetch failed"
// walaupun databasenya sehat. Hanya untuk fungsi yang aman diulang (membaca,
// atau menulis nilai yang sama lagi); jangan untuk yang menghitung percobaan.
// ============================================================================

// "abort"/"timeout": a call cut off by the per-attempt time limit below (uji kantor
// 11 Des: one hanging request held the video's queue of reports for minutes).
const TRANSIENT = /fetch failed|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|socket hang up|UND_ERR|other side closed|network|abort|timeout/i;

/** Per-attempt limit for calls that may be repeated (a hanging call is cut off and retried). */
export const RPC_ATTEMPT_TIMEOUT_MS = 6000;

/** True bila galat berasal dari jaringan (permintaan tidak sampai / jawaban hilang), bukan dari database. */
export function isTransientNetworkError(message: string): boolean {
  return TRANSIENT.test(message);
}

type RpcResult = { data: unknown; error: { message?: string } | null };

/**
 * supabaseAdmin.rpc dengan sampai `tries` percobaan bila jaringan putus sesaat
 * (jeda 0,3 lalu 1,2 detik). Galat dari database dikembalikan apa adanya.
 * Bila boleh diulang (tries > 1), setiap percobaan dibatasi `timeoutMs`: panggilan yang
 * menggantung diputus lalu dicoba lagi, tidak ditunggu tanpa batas.
 */
export async function rpcWithNetworkRetry(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  fn: string,
  args: Record<string, unknown>,
  tries = 3,
  timeoutMs = RPC_ATTEMPT_TIMEOUT_MS,
): Promise<RpcResult> {
  for (let attempt = 1; ; attempt++) {
    let result: RpcResult;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      let call = client.rpc(fn, args);
      if (tries > 1 && typeof call?.abortSignal === "function") {
        const ctl = new AbortController();
        timer = setTimeout(() => ctl.abort(new Error(`timeout after ${timeoutMs} ms`)), timeoutMs);
        call = call.abortSignal(ctl.signal);
      }
      result = (await call) as RpcResult;
    } catch (e) {
      result = { data: null, error: { message: String((e as Error)?.message ?? e) } };
    } finally {
      if (timer) clearTimeout(timer);
    }
    const message = String(result.error?.message ?? "");
    if (!result.error || attempt >= tries || !isTransientNetworkError(message)) return result;
    await new Promise((r) => setTimeout(r, 300 * attempt * attempt));
  }
}

// ============================================================================
// Ulang otomatis panggilan RPC Supabase yang putus di jaringan (server saja).
// ----------------------------------------------------------------------------
// Simulasi 30 penonton video interaktif (10 Des, CATATAN 2du): koneksi laptop
// server ke Supabase sempat tersendat, beberapa panggilan gagal "fetch failed"
// walaupun databasenya sehat. Hanya untuk fungsi yang aman diulang (membaca,
// atau menulis nilai yang sama lagi); jangan untuk yang menghitung percobaan.
// ============================================================================

const TRANSIENT = /fetch failed|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|socket hang up|UND_ERR|other side closed|network/i;

/** True bila galat berasal dari jaringan (permintaan tidak sampai / jawaban hilang), bukan dari database. */
export function isTransientNetworkError(message: string): boolean {
  return TRANSIENT.test(message);
}

type RpcResult = { data: unknown; error: { message?: string } | null };

/**
 * supabaseAdmin.rpc dengan sampai `tries` percobaan bila jaringan putus sesaat
 * (jeda 0,3 lalu 1,2 detik). Galat dari database dikembalikan apa adanya.
 */
export async function rpcWithNetworkRetry(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  fn: string,
  args: Record<string, unknown>,
  tries = 3,
): Promise<RpcResult> {
  for (let attempt = 1; ; attempt++) {
    let result: RpcResult;
    try {
      result = (await client.rpc(fn, args)) as RpcResult;
    } catch (e) {
      result = { data: null, error: { message: String((e as Error)?.message ?? e) } };
    }
    const message = String(result.error?.message ?? "");
    if (!result.error || attempt >= tries || !isTransientNetworkError(message)) return result;
    await new Promise((r) => setTimeout(r, 300 * attempt * attempt));
  }
}

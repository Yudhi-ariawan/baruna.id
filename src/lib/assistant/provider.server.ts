// Asisten BARUNA (kurikulum 4.1, CATATAN 2ed): the AI provider switch. Server only;
// the key never leaves the server (no VITE_ prefix). Without AI_PROVIDER/AI_API_KEY the
// assistant runs in no-AI mode (sources and quotes), so main is safe before the
// mentor sets an institutional account.
//
//   AI_PROVIDER=gemini   (empty or "none" = no AI)
//   AI_API_KEY=...
//   AI_MODEL=            (optional; default below)

export type AiConfig = { provider: "gemini"; apiKey: string; model: string };

// Google docs (read 15 Des 2026): gemini-2.5-flash is deprecated and rerouted; for fast and
// low-cost use Google recommends gemini-3.5-flash-lite (free tier, JSON output, thinking
// "minimal" by default). Override with AI_MODEL when Google retires it.
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 20_000;

export function readAiConfig(): AiConfig | null {
  const provider = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();
  const apiKey = (process.env.AI_API_KEY ?? "").trim();
  if (!apiKey || provider !== "gemini") return null;
  const model = (process.env.AI_MODEL ?? "").trim() || DEFAULT_GEMINI_MODEL;
  // Model names go into the URL: letters, digits, dots and dashes only.
  if (!/^[a-z0-9.-]{3,80}$/i.test(model)) return null;
  return { provider: "gemini", apiKey, model };
}

export type ProviderFailure = "provider_error" | "provider_quota" | "timeout" | "blocked";

export class ProviderError extends Error {
  reason: ProviderFailure;
  constructor(reason: ProviderFailure, message: string) {
    super(message);
    this.reason = reason;
  }
}

export type ProviderReply = { text: string; inputTokens: number | null; outputTokens: number | null };

type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { code?: number; message?: string; status?: string };
};

// Google answers 503 "high demand" now and then (seen 15 Des on the free tier); one retry
// after a short pause usually succeeds. 429 (quota) is not retried. The 20 s limit covers
// both attempts.
const RETRY_STATUS = new Set([500, 502, 503, 504]);
const RETRY_DELAY_MS = 1_200;

class RetryableError extends ProviderError {}

/** The Gemini API (REST, no SDK), with one retry on a temporary failure. Throws ProviderError. */
export async function callProvider(cfg: AiConfig, system: string, user: string): Promise<ProviderReply> {
  const deadline = Date.now() + TIMEOUT_MS;
  try {
    return await attempt(cfg, system, user, TIMEOUT_MS);
  } catch (e) {
    const left = deadline - Date.now() - RETRY_DELAY_MS;
    if (!(e instanceof RetryableError) || left < 5_000) throw e;
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    return attempt(cfg, system, user, left);
  }
}

async function attempt(cfg: AiConfig, system: string, user: string, timeoutMs: number): Promise<ProviderReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        // The output limit includes "thinking" tokens; 8192 leaves room so the JSON is not cut.
        // No temperature: Gemini 3+ is tuned for its default; grounding is enforced by the
        // prompt rules and the citation check (answer.ts), not by sampling.
        generationConfig: { maxOutputTokens: 8192, responseMimeType: "application/json" },
      }),
      signal: controller.signal,
    });
  } catch (e) {
    if (controller.signal.aborted) throw new ProviderError("timeout", `Tidak ada respons dalam ${TIMEOUT_MS / 1000} detik.`);
    throw new RetryableError("provider_error", `Gagal terhubung: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    clearTimeout(timer);
  }
  const body = (await res.json().catch(() => null)) as GeminiResponse | null;
  if (!res.ok) {
    const msg = `HTTP ${res.status}${body?.error?.status ? ` ${body.error.status}` : ""}: ${body?.error?.message ?? res.statusText}`;
    if (RETRY_STATUS.has(res.status)) throw new RetryableError("provider_error", msg.slice(0, 400));
    throw new ProviderError(res.status === 429 ? "provider_quota" : "provider_error", msg.slice(0, 400));
  }
  if (body?.promptFeedback?.blockReason) throw new ProviderError("blocked", `Diblokir penyedia: ${body.promptFeedback.blockReason}`);
  const cand = body?.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  if (!text) {
    const why = cand?.finishReason ?? "kosong";
    throw new ProviderError(why === "SAFETY" || why === "BLOCKLIST" || why === "PROHIBITED_CONTENT" ? "blocked" : "provider_error", `Balasan kosong (${why}).`);
  }
  const u = body?.usageMetadata;
  return {
    text,
    inputTokens: u?.promptTokenCount ?? null,
    outputTokens: u ? (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) : null,
  };
}

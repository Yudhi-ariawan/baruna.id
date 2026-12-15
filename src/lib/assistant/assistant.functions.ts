// Asisten BARUNA (kurikulum 4.1, CATATAN 2ed; migration 20261215010000).
// Flow of one question: mask personal data -> ai_assistant_begin (signed-in account,
// daily limit, as the user) -> rank published sources -> AI (when configured) with a
// citation check -> ai_assistant_finish (server log, service role). Any AI problem
// falls back to the sources with their best sentence; the user always gets an answer.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  QUESTION_MAX, QUESTION_MIN, SYSTEM_PROMPT, buildUserPrompt, checkAnswer, maskPersonalData,
  type AssistantReason,
} from "./answer";
import { isListQuestion, KIND_LABEL, rankSources, type SourceKind } from "./retrieval";

/** "Siapa saja expert ...?" needs more than five sources to list them (CATATAN 2eh). */
const LIST_SOURCES = 8;
/** A malformed AI reply is asked again only when the first call left room in the time budget. */
const RETRY_BAD_REPLY_BEFORE_MS = 10_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type AssistantState = {
  enabled: boolean;
  dailyLimit: number;
  usedToday: number;
  remaining: number;
  /** AI provider set on this server (false = no-AI mode). */
  aiConfigured: boolean;
  /** Migration 20261215010000 not run yet on this database. */
  notInstalled?: boolean;
};

export type AssistantSource = { n: number; kind: SourceKind; kindLabel: string; title: string; url: string; excerpt: string };

export type AssistantResult = {
  mode: "ai" | "sources";
  reason: AssistantReason | null;
  answer: string | null;
  sources: AssistantSource[];
  /** Numbers of the sources the AI cited (empty without AI). */
  cited: number[];
  questionMasked: boolean;
  remaining: number;
  dailyLimit: number;
};

const migrationMissing = (m: string) => /Could not find the function|schema cache|does not exist/.test(m);

export function assistantErrorText(message: string): string {
  if (/ai_assistant_limit/.test(message)) return "Jatah pertanyaan Anda hari ini sudah habis. Silakan coba lagi besok (pukul 00.00 WIB).";
  if (/ai_assistant_disabled/.test(message)) return "Asisten BARUNA sedang dinonaktifkan oleh pengelola.";
  if (/ai_assistant_question_invalid/.test(message)) return `Pertanyaan harus ${QUESTION_MIN}–${QUESTION_MAX} karakter.`;
  if (/ai_assistant_settings_invalid/.test(message)) return "Jatah harian harus 1–200.";
  if (/authentication_required/.test(message)) return "Silakan masuk terlebih dahulu.";
  if (/forbidden|42501/.test(message)) return "Anda tidak memiliki akses.";
  if (migrationMissing(message)) return "Asisten BARUNA belum dipasang di database ini (migrasi 20261215010000 belum dijalankan).";
  return message;
}

async function aiConfigured(): Promise<boolean> {
  const { readAiConfig } = await import("./provider.server");
  return readAiConfig() !== null;
}

export const getAssistantState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AssistantState> => {
    const configured = await aiConfigured();
    const { data, error } = await (context.supabase as Db).rpc("ai_assistant_state");
    if (error) {
      const msg = String(error.message ?? "");
      if (migrationMissing(msg)) return { enabled: false, dailyLimit: 0, usedToday: 0, remaining: 0, aiConfigured: configured, notInstalled: true };
      throw new Error(assistantErrorText(msg));
    }
    return { ...(data as Omit<AssistantState, "aiConfigured">), aiConfigured: configured };
  });

export const askAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ question: z.string().trim().min(QUESTION_MIN).max(QUESTION_MAX) }).parse(d))
  .handler(async ({ data, context }): Promise<AssistantResult> => {
    const started = Date.now();
    const { text: question, masked } = maskPersonalData(data.question);

    // 1. Daily limit and log row, as the signed-in user (auth.uid() in the database).
    const begin = await (context.supabase as Db).rpc("ai_assistant_begin", { _question: question, _masked: masked });
    if (begin.error) throw new Error(assistantErrorText(String(begin.error.message ?? "")));
    const { id: logId, remaining, dailyLimit } = begin.data as { id: string; remaining: number; dailyLimit: number };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const finish = async (r: { mode: "ai" | "sources"; reason: AssistantReason | null; answer: string | null; sources: AssistantSource[];
      provider?: string | null; model?: string | null; errorDetail?: string | null; inputTokens?: number | null; outputTokens?: number | null }) => {
      // System log written by the server only (ai_assistant_finish is granted to service_role).
      const { error } = await (supabaseAdmin as Db).rpc("ai_assistant_finish", {
        _id: logId, _mode: r.mode, _reason: r.reason, _answer: r.answer,
        _sources: r.sources.map((s) => ({ n: s.n, kind: s.kind, title: s.title, url: s.url })),
        _provider: r.provider ?? null, _model: r.model ?? null, _error_detail: r.errorDetail ?? null,
        _latency_ms: Date.now() - started, _input_tokens: r.inputTokens ?? null, _output_tokens: r.outputTokens ?? null,
      });
      if (error) console.error("ai_assistant_finish:", error.message);
    };
    const result = (mode: "ai" | "sources", reason: AssistantReason | null, answer: string | null, sources: AssistantSource[], cited: number[] = []): AssistantResult =>
      ({ mode, reason, answer, sources, cited, questionMasked: masked, remaining, dailyLimit });

    let sources: AssistantSource[] = [];
    try {
      // 2. Published sources that best match the question.
      const { getCorpus } = await import("./corpus.server");
      const ranked = rankSources(await getCorpus(), question, isListQuestion(question) ? LIST_SOURCES : 5);
      sources = ranked.map((s, i) => ({
        n: i + 1, kind: s.kind, kindLabel: KIND_LABEL[s.kind].id, title: s.title, url: s.url, excerpt: s.excerpt,
      }));
      if (sources.length === 0) {
        await finish({ mode: "sources", reason: "no_sources", answer: null, sources });
        return result("sources", "no_sources", null, sources);
      }

      // 3. No provider on this server: sources only.
      const { readAiConfig, callProvider, ProviderError } = await import("./provider.server");
      const cfg = readAiConfig();
      if (!cfg) {
        await finish({ mode: "sources", reason: "not_configured", answer: null, sources });
        return result("sources", "not_configured", null, sources);
      }

      // 4. AI answer from these sources only, then the citation check.
      const prompt = buildUserPrompt(question, ranked.map((s, i) => ({
        n: i + 1, kindLabel: KIND_LABEL[s.kind].id, title: s.title, text: s.body || s.title,
      })));
      let reply: Awaited<ReturnType<typeof callProvider>>;
      try {
        reply = await callProvider(cfg, SYSTEM_PROMPT, prompt);
      } catch (e) {
        const reason: AssistantReason = e instanceof ProviderError ? e.reason : "provider_error";
        await finish({ mode: "sources", reason, answer: null, sources, provider: cfg.provider, model: cfg.model,
          errorDetail: e instanceof Error ? e.message : String(e) });
        return result("sources", reason, null, sources);
      }
      let checked = checkAnswer(reply.text, sources.length);
      // A reply that is not the requested JSON (rare, cut off or malformed) is asked once
      // more while there is time; a second failure falls through to sources only (2eh).
      if (!checked.ok && checked.reason === "error" && Date.now() - started < RETRY_BAD_REPLY_BEFORE_MS) {
        try {
          const again = await callProvider(cfg, SYSTEM_PROMPT, prompt);
          const second = checkAnswer(again.text, sources.length);
          if (second.ok) { reply = again; checked = second; }
        } catch {
          // Keep the first failure.
        }
      }
      const usage = { provider: cfg.provider, model: cfg.model, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens };
      if (!checked.ok) {
        await finish({ mode: "sources", reason: checked.reason, answer: null, sources, errorDetail: `${checked.detail} ${reply.text.slice(0, 300)}`, ...usage });
        return result("sources", checked.reason, null, sources);
      }
      if (!checked.found) {
        // The AI judged none of the sources related (prompt rule 3): listing them would look
        // like a wrong answer (CATATAN 2ef), so the user gets the note only; the log keeps
        // the sources that were checked.
        await finish({ mode: "sources", reason: "not_found", answer: checked.answer, sources, ...usage });
        return result("sources", "not_found", null, []);
      }
      await finish({ mode: "ai", reason: null, answer: checked.answer, sources, ...usage });
      return result("ai", null, checked.answer, sources, checked.cited);
    } catch (e) {
      // Reading the sources failed: close the log so the row does not stay pending.
      await finish({ mode: "sources", reason: "error", answer: null, sources, errorDetail: e instanceof Error ? e.message : String(e) });
      throw new Error("Sumber BARUNA sedang tidak dapat dibaca. Silakan coba beberapa saat lagi.");
    }
  });

/* ------------------------------------------------------------------ console */

export type AssistantLogItem = {
  id: string; createdAt: string; status: "pending" | "done"; mode: "ai" | "sources" | null; reason: AssistantReason | null;
  question: string; questionMasked: boolean; answer: string | null;
  sources: Array<{ n: number; kind: SourceKind; title: string; url: string }>;
  provider: string | null; model: string | null; errorDetail: string | null; latencyMs: number | null;
  inputTokens: number | null; outputTokens: number | null; name: string | null; email: string | null;
};

export type AssistantAdminList = {
  enabled: boolean; dailyLimit: number; today: number; last7Days: number; total: number;
  items: AssistantLogItem[];
  aiConfigured: boolean; provider: string | null; model: string | null;
};

/** Konsol Kurasi -> Asisten AI: settings, usage and the latest questions (Approver/Admin). */
export const listAssistantLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AssistantAdminList> => {
    const { data, error } = await (context.supabase as Db).rpc("ai_assistant_admin_list", { _limit: 300 });
    if (error) throw new Error(assistantErrorText(String(error.message ?? "")));
    const { readAiConfig } = await import("./provider.server");
    const cfg = readAiConfig();
    // Provider name and model only; the key itself never leaves the server.
    return { ...(data as Omit<AssistantAdminList, "aiConfigured" | "provider" | "model">), aiConfigured: !!cfg, provider: cfg?.provider ?? null, model: cfg?.model ?? null };
  });

export const setAssistantSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ enabled: z.boolean(), dailyLimit: z.number().int().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: out, error } = await (context.supabase as Db).rpc("ai_assistant_admin_set", { _enabled: data.enabled, _daily_limit: data.dailyLimit });
    if (error) throw new Error(assistantErrorText(String(error.message ?? "")));
    return out as { enabled: boolean; dailyLimit: number };
  });

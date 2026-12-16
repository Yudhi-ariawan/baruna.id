// Saran kurasi Knowledge Hub (kurikulum 4.1 hari 5, CATATAN 2ek). Admin/curator only.
// Reads the submission on the server (the browser only sends its id), asks the same AI
// provider as Asisten BARUNA and counts against the same daily limit and log
// (ai_assistant_begin / ai_assistant_finish, migration 20261215010000; no new migration).
// Nothing is written to the submission: the curator decides as before.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdminOrReviewer } from "@/lib/admin/publications.functions";
import { maskPersonalData } from "@/lib/assistant/answer";
import {
  CURATION_SYSTEM_PROMPT, buildCurationPrompt, curationFields, fallbackSuggestion, parseCurationReply,
  ruleChecks, suggestionAsText, type CurationFields, type CurationSuggestion,
} from "./curation-assist";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const RETRY_BAD_REPLY_BEFORE_MS = 10_000;

export type CurationAssistResult = {
  /** "ai" = suggestions by the AI; "rules" = rule-based suggestions (no AI used). */
  mode: "ai" | "rules";
  /** Why the AI was not used or failed (null when mode is "ai"). */
  notice: string | null;
  suggestion: CurationSuggestion;
  /** Facts about the submission found by fixed rules, shown in both modes. */
  ruleChecks: string[];
  remaining: number | null;
  dailyLimit: number | null;
};

const NOTICE = {
  not_configured: "Mode tanpa AI: layanan AI belum diatur di server ini. Saran di bawah disusun dari aturan sederhana.",
  disabled: "Asisten AI sedang dinonaktifkan pengelola (Konsol Kurasi, menu Asisten AI). Saran di bawah disusun dari aturan sederhana.",
  limit: "Jatah AI harian akun Anda sudah habis (dihitung bersama Asisten BARUNA). Saran di bawah disusun dari aturan sederhana.",
  not_installed: "Pencatatan AI belum dipasang di database ini (migrasi 20261215010000). Saran di bawah disusun dari aturan sederhana.",
  provider_quota: "Kuota layanan AI sedang habis. Saran di bawah disusun dari aturan sederhana.",
  timeout: "Layanan AI terlalu lama merespons. Saran di bawah disusun dari aturan sederhana.",
  blocked: "Layanan AI tidak memberi saran untuk pengajuan ini. Saran di bawah disusun dari aturan sederhana.",
  provider_error: "Layanan AI sedang bermasalah. Saran di bawah disusun dari aturan sederhana.",
  error: "Balasan AI tidak dapat diproses. Saran di bawah disusun dari aturan sederhana.",
} as const;

async function loadSubmission(subjectId: string): Promise<{ fields: CurationFields; topics: string[] }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as Db;
  const { data: subj, error } = await db
    .from("review_subjects").select("id, kind, title, metadata").eq("id", subjectId).maybeSingle();
  if (error) throw new Error("Pengajuan tidak dapat dibaca. Silakan coba lagi.");
  if (!subj || subj.kind !== "knowledge_resource") throw new Error("Pengajuan Knowledge Hub tidak ditemukan.");

  // Same draft as the console list: while an update is being prepared (not sent yet),
  // the version under review before it (migration 20261022020000).
  const meta = (subj.metadata as Record<string, unknown> | null) ?? {};
  const previous = meta.update_open === true && typeof meta.previous_draft_id === "string" ? meta.previous_draft_id : null;
  const draftQuery = previous
    ? db.from("review_drafts").select("payload").eq("id", previous)
    : db.from("review_drafts").select("payload").eq("linked_subject_id", subjectId).eq("subject_kind", "knowledge_resource")
        .neq("status", "withdrawn").order("updated_at", { ascending: false }).limit(1);
  const { data: drafts } = await draftQuery;
  const payload = ((drafts?.[0]?.payload as Record<string, unknown> | null) ?? {}) as Record<string, unknown>;

  const { data: topicRows } = await db
    .from("kh_topic_taxonomy").select("name").eq("active", true).order("display_order", { ascending: true });
  const topics = ((topicRows ?? []) as Array<{ name: string }>).map((t) => t.name).filter(Boolean);

  const f = curationFields(payload, String(subj.title ?? ""));
  // Personal data that may sit in free text does not go to the AI provider.
  const mask = (s: string) => maskPersonalData(s).text;
  return { fields: { ...f, title: mask(f.title), abstract: mask(f.abstract), structure: mask(f.structure) }, topics };
}

export const suggestKnowledgeCuration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ subjectId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<CurationAssistResult> => {
    if (!(await assertAdminOrReviewer(context))) {
      throw new Error("Akses ditolak: hanya administrator atau kurator yang dapat meminta saran kurasi.");
    }
    const started = Date.now();
    const { fields, topics } = await loadSubmission(data.subjectId);
    const rules = ruleChecks(fields, topics);
    const fallback = (notice: string, remaining: number | null = null, dailyLimit: number | null = null): CurationAssistResult =>
      ({ mode: "rules", notice, suggestion: fallbackSuggestion(fields, topics), ruleChecks: rules, remaining, dailyLimit });

    const { readAiConfig, callProvider, ProviderError } = await import("@/lib/assistant/provider.server");
    const cfg = readAiConfig();
    // No provider: nothing to count, rule-based suggestions only.
    if (!cfg) return fallback(NOTICE.not_configured);

    // Daily limit and log row, as the signed-in curator (shared with Asisten BARUNA).
    const begin = await (context.supabase as Db).rpc("ai_assistant_begin", {
      _question: `Saran kurasi Knowledge Hub: ${fields.title}`.slice(0, 500),
      _masked: false,
    });
    if (begin.error) {
      const m = String(begin.error.message ?? "");
      if (/ai_assistant_limit/.test(m)) return fallback(NOTICE.limit);
      if (/ai_assistant_disabled/.test(m)) return fallback(NOTICE.disabled);
      if (/Could not find the function|schema cache|does not exist/.test(m)) return fallback(NOTICE.not_installed);
      throw new Error(m || "Saran kurasi tidak dapat diminta.");
    }
    const { id: logId, remaining, dailyLimit } = begin.data as { id: string; remaining: number; dailyLimit: number };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const finish = async (r: { mode: "ai" | "sources"; reason: string | null; answer: string | null; errorDetail?: string | null;
      inputTokens?: number | null; outputTokens?: number | null }) => {
      const { error } = await (supabaseAdmin as Db).rpc("ai_assistant_finish", {
        _id: logId, _mode: r.mode, _reason: r.reason, _answer: r.answer, _sources: [],
        _provider: cfg.provider, _model: cfg.model, _error_detail: r.errorDetail ?? null,
        _latency_ms: Date.now() - started, _input_tokens: r.inputTokens ?? null, _output_tokens: r.outputTokens ?? null,
      });
      if (error) console.error("ai_assistant_finish (kurasi):", error.message);
    };

    const prompt = buildCurationPrompt(fields, topics);
    try {
      let reply = await callProvider(cfg, CURATION_SYSTEM_PROMPT, prompt);
      let parsed = parseCurationReply(reply.text, topics);
      if (!parsed && Date.now() - started < RETRY_BAD_REPLY_BEFORE_MS) {
        try {
          const again = await callProvider(cfg, CURATION_SYSTEM_PROMPT, prompt);
          const second = parseCurationReply(again.text, topics);
          if (second) { reply = again; parsed = second; }
        } catch {
          // Keep the first failure.
        }
      }
      const usage = { inputTokens: reply.inputTokens, outputTokens: reply.outputTokens };
      if (!parsed) {
        await finish({ mode: "sources", reason: "error", answer: null, errorDetail: `Balasan bukan JSON saran. ${reply.text.slice(0, 300)}`, ...usage });
        return fallback(NOTICE.error, remaining, dailyLimit);
      }
      await finish({ mode: "ai", reason: null, answer: suggestionAsText(parsed, rules), ...usage });
      return { mode: "ai", notice: null, suggestion: parsed, ruleChecks: rules, remaining, dailyLimit };
    } catch (e) {
      const reason = e instanceof ProviderError ? e.reason : "provider_error";
      await finish({ mode: "sources", reason, answer: null, errorDetail: e instanceof Error ? e.message : String(e) });
      return fallback(NOTICE[reason], remaining, dailyLimit);
    }
  });

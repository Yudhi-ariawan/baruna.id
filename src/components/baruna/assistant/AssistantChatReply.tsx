// Bot reply bubble of the floating Asisten BARUNA chat (CATATAN 2ee). Compact version
// of AssistantAnswer: answer text with citation numbers, or the no-AI note, and the
// numbered sources. Rendered as React text only (never HTML from the AI).
import { Link } from "@tanstack/react-router";
import { reasonText, splitCitations } from "@/lib/assistant/answer";
import { KIND_LABEL } from "@/lib/assistant/retrieval";
import type { AssistantResult } from "@/lib/assistant/assistant.functions";

export function AssistantChatReply({ result, isId, onNavigate }: { result: AssistantResult; isId: boolean; onNavigate?: () => void }) {
  const note = reasonText(result.reason, isId);
  const aiAnswer = result.mode === "ai" && result.answer;
  return (
    <div className="space-y-2">
      {result.questionMasked && (
        <p className="text-[11px] text-amber-800">
          {isId ? "Data pribadi pada pertanyaan disamarkan sebelum diproses." : "Personal data in the question was masked."}
        </p>
      )}
      {aiAnswer ? (
        <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
          {splitCitations(result.answer!).map((p, i) =>
            "cite" in p
              ? <span key={i} className="mx-0.5 inline-flex rounded bg-marine/10 px-1 text-[10px] font-bold text-marine">{p.cite}</span>
              : <span key={i}>{p.text}</span>,
          )}
        </p>
      ) : (
        note && <p className="text-sm text-slate-700">{note}</p>
      )}
      {result.sources.length > 0 && (
        <ol className="space-y-1.5">
          {result.sources.map((s) => (
            <li key={s.n}>
              <Link to={s.url} onClick={onNavigate}
                className={`block rounded-lg border px-2.5 py-1.5 transition-colors hover:border-marine/50 hover:bg-white ${result.cited.includes(s.n) ? "border-marine/40 bg-marine/5" : "border-border bg-white/70"}`}>
                <span className="flex items-start gap-1.5">
                  <span className="mt-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded bg-navy px-1 text-[10px] font-bold text-white">{s.n}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-navy">{s.title}</span>
                    <span className="block text-[10px] font-semibold text-marine">{isId ? KIND_LABEL[s.kind].id : KIND_LABEL[s.kind].en}</span>
                    {!aiAnswer && s.excerpt && (
                      <span className="mt-0.5 block text-[11px] text-slate-600">"{s.excerpt.length > 160 ? `${s.excerpt.slice(0, 159)}…` : s.excerpt}"</span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {aiAnswer && (
        <p className="text-[10px] text-muted-foreground">
          {isId ? "Jawaban otomatis dan dapat keliru; periksa sumbernya." : "Automatic answer, may be wrong; check the sources."}
        </p>
      )}
    </div>
  );
}

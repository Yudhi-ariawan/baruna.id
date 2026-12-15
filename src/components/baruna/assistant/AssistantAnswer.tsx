// One question and its answer on the Asisten BARUNA page (kurikulum 4.1, CATATAN 2ed).
// Everything is rendered as React text (never HTML from the AI), citation numbers link
// to the numbered source list, and each source opens its BARUNA page.
import { Link } from "@tanstack/react-router";
import { ArrowRight, Info } from "lucide-react";
import { KIND_LABEL } from "@/lib/assistant/retrieval";
import { reasonText, splitCitations } from "@/lib/assistant/answer";
import type { AssistantResult } from "@/lib/assistant/assistant.functions";

export function AssistantAnswer({ id, question, result, isId }: { id: string; question: string; result: AssistantResult; isId: boolean }) {
  const note = reasonText(result.reason, isId);
  const anchor = (n: number) => `${id}-src-${n}`;
  return (
    <article className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-soft">
      <p className="text-sm font-semibold text-navy">{question}</p>
      {result.questionMasked && (
        <p className="text-xs text-amber-800">
          {isId ? "Data pribadi pada pertanyaan (email, nomor HP, atau NIK) disamarkan sebelum diproses." : "Personal data in the question (email, phone or ID number) was masked before processing."}
        </p>
      )}

      {result.mode === "ai" && result.answer ? (
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-marine">{isId ? "Jawaban berdasarkan sumber BARUNA" : "Answer based on BARUNA sources"}</p>
          <div className="whitespace-pre-line text-sm leading-relaxed text-foreground">
            {splitCitations(result.answer).map((p, i) =>
              "cite" in p ? (
                <a key={i} href={`#${anchor(p.cite)}`} className="mx-0.5 inline-flex items-center rounded bg-marine/10 px-1.5 text-[11px] font-bold text-marine hover:bg-marine/20"
                  aria-label={isId ? `Sumber ${p.cite}` : `Source ${p.cite}`}>
                  {p.cite}
                </a>
              ) : (
                <span key={i}>{p.text}</span>
              ),
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {isId ? "Jawaban disusun otomatis dan dapat keliru. Periksa sumbernya sebelum mengutip atau mengambil keputusan." : "This answer is generated automatically and may be wrong. Check the sources before quoting or deciding."}
          </p>
        </div>
      ) : (
        note && (
          <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {note}
          </p>
        )
      )}

      {result.sources.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{isId ? "Sumber" : "Sources"}</p>
          <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {result.sources.map((s) => {
              const cited = result.cited.includes(s.n);
              return (
                <li key={s.n} id={anchor(s.n)} className={cited ? "bg-marine/5" : ""}>
                  <Link to={s.url} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/60">
                    <span className="mt-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded bg-navy px-1 text-[11px] font-bold text-white">{s.n}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-navy">{s.title}</span>
                      <span className="block text-[11px] font-semibold text-marine">{isId ? KIND_LABEL[s.kind].id : KIND_LABEL[s.kind].en}</span>
                      {s.excerpt && <span className="mt-1 block text-xs text-slate-600">"{s.excerpt}"</span>}
                    </span>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-marine" />
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </article>
  );
}

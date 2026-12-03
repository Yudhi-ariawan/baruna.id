import { useState } from "react";
import { CheckCircle2, HelpCircle, Loader2, XCircle } from "lucide-react";
import type { InteractiveVideoQuestion } from "@/lib/learning/interactive-video.functions";

export type QuestionFeedback = { kind: "wrong" | "correct" | "error"; text: string } | null;

/**
 * Soal kuis sela di atas video (tetap terlihat saat layar penuh). Satu titik bisa
 * berisi beberapa soal; semuanya harus dijawab benar untuk melanjutkan.
 */
export function CheckpointQuestion({
  question,
  loading,
  submitting,
  feedback,
  isId,
  onSubmit,
  onRetry,
}: {
  question: InteractiveVideoQuestion | null;
  loading: boolean;
  submitting: boolean;
  feedback: QuestionFeedback;
  isId: boolean;
  /** choices[i] = pilihan untuk soal tampil ke-i. */
  onSubmit: (choices: number[]) => void;
  /** Fetch the questions again (e.g. after a dropped connection). */
  onRetry: () => void;
}) {
  const T = (id: string, en: string) => (isId ? id : en);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [shownFor, setShownFor] = useState<string>("");
  // A new checkpoint (or a reshuffled attempt) starts without selections.
  const questionKey = question ? `${question.checkpointId}:${question.attempt}` : "";
  if (questionKey !== shownFor) {
    setShownFor(questionKey);
    setChoices({});
  }
  const items = question?.questions ?? [];
  const answered = items.filter((_, i) => choices[i] !== undefined).length;
  const complete = items.length > 0 && answered === items.length;

  return (
    <div className="absolute inset-0 z-20 flex items-start justify-center overflow-y-auto bg-slate-950/85 p-3 sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkpoint-question-title"
        className="w-full max-w-xl rounded-2xl bg-card p-4 text-left shadow-2xl sm:p-6"
      >
        <p id="checkpoint-question-title" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-marine">
          <HelpCircle className="h-4 w-4" />
          {items.length > 1
            ? T(`Kuis sela — ${items.length} soal, semua harus benar`, `Checkpoint — ${items.length} questions, all must be correct`)
            : T("Kuis sela — jawab benar untuk melanjutkan", "Checkpoint quiz — answer correctly to continue")}
        </p>
        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {T("Memuat soal...", "Loading questions...")}
          </p>
        ) : !question ? null : (
          <ol className="mt-3 space-y-4">
            {items.map((q, qi) => (
              <li key={`${questionKey}-${qi}`}>
                <p className="text-sm font-bold leading-relaxed text-navy">
                  {items.length > 1 ? `${qi + 1}. ` : ""}
                  {q.question}
                </p>
                <div className="mt-2 space-y-1.5" role="radiogroup" aria-label={q.question}>
                  {q.options.map((opt, i) => (
                    <label
                      key={i}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-sm transition ${
                        choices[qi] === i ? "border-marine bg-marine/10" : "border-border hover:bg-muted/50"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`checkpoint-${questionKey}-${qi}`}
                        className="mt-0.5 accent-marine"
                        checked={choices[qi] === i}
                        disabled={submitting}
                        onChange={() => setChoices((c) => ({ ...c, [qi]: i }))}
                      />
                      <span className="text-foreground/90">{opt}</span>
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        )}
        {feedback && (
          <p
            role="status"
            className={`mt-3 flex items-start gap-1.5 rounded-lg p-2.5 text-xs font-medium ${
              feedback.kind === "correct"
                ? "bg-emerald-50 text-emerald-800"
                : feedback.kind === "wrong"
                  ? "bg-amber-50 text-amber-900"
                  : "bg-destructive/10 text-destructive"
            }`}
          >
            {feedback.kind === "correct" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
            <span>{feedback.text}</span>
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {items.length > 1 && question && (
            <span className="mr-auto text-[11px] text-muted-foreground">
              {T(`${answered} dari ${items.length} dijawab`, `${answered} of ${items.length} answered`)}
            </span>
          )}
          {!question && !loading && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-bold text-navy hover:bg-muted"
            >
              {T("Muat ulang soal", "Reload questions")}
            </button>
          )}
          <button
            type="button"
            disabled={!complete || submitting || loading || !question}
            onClick={() => complete && onSubmit(items.map((_, i) => choices[i]))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {T("Kirim Jawaban", "Submit Answers")}
          </button>
        </div>
      </div>
    </div>
  );
}

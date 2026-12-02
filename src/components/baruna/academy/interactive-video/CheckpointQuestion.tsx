import { useState } from "react";
import { CheckCircle2, HelpCircle, Loader2, XCircle } from "lucide-react";
import type { InteractiveVideoQuestion } from "@/lib/learning/interactive-video.functions";

export type QuestionFeedback = { kind: "wrong" | "correct" | "error"; text: string } | null;

/** Soal kuis sela di atas video (tetap terlihat saat layar penuh). */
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
  onSubmit: (choice: number) => void;
  /** Fetch the question again (e.g. after a dropped connection). */
  onRetry: () => void;
}) {
  const [choice, setChoice] = useState<number | null>(null);
  const [shownFor, setShownFor] = useState<string>("");
  // A new question (or a reshuffled attempt) starts without a selection.
  const questionKey = question ? `${question.checkpointId}:${question.attempt}` : "";
  if (questionKey !== shownFor) {
    setShownFor(questionKey);
    setChoice(null);
  }

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-slate-950/85 p-3 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkpoint-question-title"
        className="w-full max-w-xl rounded-2xl bg-card p-4 text-left shadow-2xl sm:p-6"
      >
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-marine">
          <HelpCircle className="h-4 w-4" /> {isId ? "Kuis sela — jawab benar untuk melanjutkan" : "Checkpoint quiz — answer correctly to continue"}
        </p>
        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {isId ? "Memuat soal..." : "Loading question..."}
          </p>
        ) : !question ? null : (
          <>
            <h3 id="checkpoint-question-title" className="mt-3 text-sm font-bold leading-relaxed text-navy sm:text-base">
              {question.question}
            </h3>
            <div className="mt-4 space-y-2" role="radiogroup">
              {question.options.map((opt, i) => (
                <label
                  key={`${questionKey}-${i}`}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm transition ${
                    choice === i ? "border-marine bg-marine/10" : "border-border hover:bg-muted/50"
                  }`}
                >
                  <input
                    type="radio"
                    name="checkpoint-choice"
                    className="mt-0.5 accent-marine"
                    checked={choice === i}
                    disabled={submitting}
                    onChange={() => setChoice(i)}
                  />
                  <span className="text-foreground/90">{opt}</span>
                </label>
              ))}
            </div>
          </>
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
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {!question && !loading && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-bold text-navy hover:bg-muted"
            >
              {isId ? "Muat ulang soal" : "Reload question"}
            </button>
          )}
          <button
            type="button"
            disabled={choice === null || submitting || loading || !question}
            onClick={() => choice !== null && onSubmit(choice)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isId ? "Kirim Jawaban" : "Submit Answer"}
          </button>
        </div>
      </div>
    </div>
  );
}

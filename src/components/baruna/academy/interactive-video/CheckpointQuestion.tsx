import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, HelpCircle, Loader2, XCircle } from "lucide-react";
import type { InteractiveVideoQuestion } from "@/lib/learning/interactive-video.functions";

export type QuestionFeedback = { kind: "wrong" | "correct" | "error"; text: string } | null;

/**
 * Soal kuis sela di atas video (tetap terlihat saat layar penuh). Satu titik bisa
 * berisi beberapa soal; ditampilkan SATU PER SATU (keputusan 3 Des: lima soal
 * sekaligus terpotong di area video), lalu semuanya dikirim bersama dan harus benar.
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
  const [index, setIndex] = useState(0);
  const [shownFor, setShownFor] = useState<string>("");
  // A new checkpoint (or a reshuffled attempt) starts again at question 1, unanswered.
  const questionKey = question ? `${question.checkpointId}:${question.attempt}` : "";
  if (questionKey !== shownFor) {
    setShownFor(questionKey);
    setChoices({});
    setIndex(0);
  }
  const items = question?.questions ?? [];
  const total = items.length;
  const current = items[Math.min(index, Math.max(0, total - 1))];
  const answered = items.filter((_, i) => choices[i] !== undefined).length;
  const complete = total > 0 && answered === total;
  const isLast = index >= total - 1;
  const currentAnswered = choices[index] !== undefined;

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/85 p-2 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkpoint-question-title"
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-card text-left shadow-2xl"
      >
        <div className="border-b border-border px-4 pb-2.5 pt-3 sm:px-5">
          <p id="checkpoint-question-title" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-marine">
            <HelpCircle className="h-4 w-4" />
            {total > 1
              ? T(`Kuis sela — ${total} soal, semua harus benar`, `Checkpoint — ${total} questions, all must be correct`)
              : T("Kuis sela — jawab benar untuk melanjutkan", "Checkpoint quiz — answer correctly to continue")}
          </p>
          {total > 1 && (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-xs font-bold text-navy">{T(`Soal ${index + 1} dari ${total}`, `Question ${index + 1} of ${total}`)}</span>
              <div className="flex flex-1 gap-1" aria-hidden>
                {items.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    tabIndex={-1}
                    onClick={() => setIndex(i)}
                    className={`h-1.5 flex-1 rounded-full ${
                      i === index ? "bg-marine" : choices[i] !== undefined ? "bg-marine/40" : "bg-muted"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> {T("Memuat soal...", "Loading questions...")}
            </p>
          ) : !current ? null : (
            <>
              <p className="text-sm font-bold leading-relaxed text-navy sm:text-base">{current.question}</p>
              <div className="mt-3 space-y-1.5" role="radiogroup" aria-label={current.question}>
                {current.options.map((opt, i) => (
                  <label
                    key={`${questionKey}-${index}-${i}`}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-sm transition ${
                      choices[index] === i ? "border-marine bg-marine/10" : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`checkpoint-${questionKey}-${index}`}
                      className="mt-0.5 accent-marine"
                      checked={choices[index] === i}
                      disabled={submitting}
                      onChange={() => setChoices((c) => ({ ...c, [index]: i }))}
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
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-2.5 sm:px-5">
          {total > 1 && question && (
            <span className="mr-auto text-[11px] text-muted-foreground">
              {T(`${answered} dari ${total} dijawab`, `${answered} of ${total} answered`)}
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
          {question && total > 1 && index > 0 && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-navy hover:bg-muted disabled:opacity-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {T("Sebelumnya", "Back")}
            </button>
          )}
          {question && !isLast ? (
            <button
              type="button"
              disabled={!currentAnswered || submitting}
              onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
              className="inline-flex items-center gap-1 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50"
            >
              {T("Berikutnya", "Next")} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : question ? (
            <button
              type="button"
              disabled={!complete || submitting || loading}
              onClick={() => complete && onSubmit(items.map((_, i) => choices[i]))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {total > 1 && !complete
                ? T(`Jawab semua dulu (${answered}/${total})`, `Answer all first (${answered}/${total})`)
                : T("Kirim Jawaban", "Submit Answers")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

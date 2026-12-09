import { useState } from "react";
import { Award, ChevronDown, RotateCcw, Trophy } from "lucide-react";
import type { QuizText } from "./quiz-text";
import { QuizQuestionCard } from "./QuizQuestionCard";

export type QuizReview = {
  questions: Array<{ question: string; options: string[] }>;
  answers: Array<number | null>;
  results: Array<{ correct: boolean; correctAnswer: number; explanation: string | null }>;
};

/** Score ring, pass/fail, next step; the answer review appears only after a pass. */
export function QuizResultCard({
  text,
  score,
  passingScore,
  review,
  attemptsLeft,
  reviewHidden,
  onRetake,
  onCertificate,
}: {
  text: QuizText;
  score: number;
  passingScore: number;
  review: QuizReview | null;
  /** Attempts left after this one; null = no limit / unknown. */
  attemptsLeft?: number | null;
  /** Passed, but the trainer hides the answer review. */
  reviewHidden?: boolean;
  onRetake?: () => void;
  onCertificate?: () => void;
}) {
  const passed = score >= passingScore;
  const [showReview, setShowReview] = useState(false);
  const r = 52;
  const circ = 2 * Math.PI * r;
  const correct = review ? review.results.filter((x) => x.correct).length : null;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className={`flex flex-col items-center gap-5 p-6 sm:flex-row ${passed ? "bg-emerald-50/70" : "bg-amber-50/60"}`}>
          <svg viewBox="0 0 120 120" className="h-32 w-32 shrink-0" role="img" aria-label={`${text.yourScore} ${score}%`}>
            <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-muted" />
            <circle
              cx="60" cy="60" r={r} fill="none" strokeWidth="10" strokeLinecap="round"
              className={passed ? "stroke-emerald-500" : "stroke-amber-500"}
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - Math.max(0, Math.min(100, score)) / 100)}
              transform="rotate(-90 60 60)"
            />
            <text x="60" y="58" textAnchor="middle" className="fill-navy text-[26px] font-extrabold">{score}%</text>
            <text x="60" y="78" textAnchor="middle" className="fill-muted-foreground text-[10px] font-semibold">{text.yourScore}</text>
          </svg>
          <div className="text-center sm:text-left">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold tracking-wide ${
                passed ? "bg-emerald-600 text-white" : "bg-amber-500 text-white"
              }`}
            >
              {passed && <Trophy className="h-3.5 w-3.5" />} {passed ? text.passed : text.notPassed}
            </span>
            {correct !== null && review && (
              <p className="mt-2 text-sm font-semibold text-navy">{text.correctCount(correct, review.results.length)}</p>
            )}
            <p className="mt-1 text-sm text-muted-foreground">{passed ? text.passedNote : text.failedNote(passingScore)}</p>
            {!passed && attemptsLeft !== null && attemptsLeft !== undefined && (
              <p className={`mt-1 text-xs font-semibold ${attemptsLeft > 0 ? "text-navy" : "text-destructive"}`}>{text.attemptsLeftNote(attemptsLeft)}</p>
            )}
            {passed && reviewHidden && <p className="mt-1 text-xs text-muted-foreground">{text.reviewHidden}</p>}
            <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
              {passed && onCertificate && (
                <button type="button" onClick={onCertificate}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-amber-700">
                  <Award className="h-4 w-4" /> {text.openCertificate}
                </button>
              )}
              {!passed && onRetake && attemptsLeft !== 0 && (
                <button type="button" onClick={onRetake}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-marine/90">
                  <RotateCcw className="h-4 w-4" /> {text.retake}
                </button>
              )}
            </div>
          </div>
        </div>

        {review && (
          <button type="button" onClick={() => setShowReview((v) => !v)}
            className="flex w-full items-center justify-between border-t border-border px-6 py-3 text-xs font-bold uppercase tracking-wide text-navy hover:bg-muted/40">
            {text.reviewTitle}
            <ChevronDown className={`h-4 w-4 transition ${showReview ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>

      {review && showReview && (
        <div className="space-y-3">
          {review.questions.map((q, i) => (
            <div key={i} className="rounded-2xl border border-border bg-card p-5 shadow-soft">
              <QuizQuestionCard
                label={`${i + 1}. ${review.answers[i] === null ? text.unanswered : review.results[i]?.correct ? "✓" : "✗"}`}
                question={q.question}
                options={q.options}
                selected={review.answers[i]}
                review={{
                  correctAnswer: review.results[i]?.correctAnswer ?? -1,
                  explanation: review.results[i]?.explanation ?? null,
                  explanationLabel: text.reviewTitle,
                }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

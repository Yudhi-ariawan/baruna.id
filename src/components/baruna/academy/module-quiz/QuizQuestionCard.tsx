import { CheckCircle2, XCircle } from "lucide-react";
import { OPTION_LETTERS } from "./quiz-text";

/**
 * One question with large option cards. In review mode (after a pass) the correct
 * option is green and a wrong pick red; otherwise the picked option is highlighted.
 */
export function QuizQuestionCard({
  label,
  question,
  options,
  selected,
  onSelect,
  disabled,
  review,
}: {
  label: string;
  question: string;
  options: string[];
  selected: number | null;
  onSelect?: (choice: number) => void;
  disabled?: boolean;
  review?: { correctAnswer: number; explanation: string | null; explanationLabel: string };
}) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-marine">{label}</p>
      <h3 className="mt-2 whitespace-pre-line text-base font-bold leading-relaxed text-navy sm:text-lg">{question}</h3>
      <div role="radiogroup" aria-label={label} className="mt-5 space-y-2.5">
        {options.map((opt, i) => {
          const picked = selected === i;
          const isCorrect = review ? i === review.correctAnswer : false;
          const isWrongPick = review ? picked && !isCorrect : false;
          const tone = review
            ? isCorrect
              ? "border-emerald-500 bg-emerald-50 text-emerald-900"
              : isWrongPick
                ? "border-destructive bg-destructive/10 text-destructive"
                : "border-border text-foreground/70"
            : picked
              ? "border-marine bg-marine/10 text-navy ring-2 ring-marine/25"
              : "border-border bg-background text-foreground/85 hover:border-marine/50 hover:bg-muted/40";
          const badge = review
            ? isCorrect
              ? "bg-emerald-600 text-white"
              : isWrongPick
                ? "bg-destructive text-white"
                : "bg-muted text-muted-foreground"
            : picked
              ? "bg-marine text-white"
              : "bg-muted text-muted-foreground";
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={disabled || Boolean(review)}
              onClick={() => onSelect?.(i)}
              className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition disabled:cursor-default ${tone}`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${badge}`}>
                {OPTION_LETTERS[i] ?? i + 1}
              </span>
              <span className="flex-1 pt-1 leading-relaxed">{opt}</span>
              {review && isCorrect && <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />}
              {review && isWrongPick && <XCircle className="mt-1 h-4 w-4 shrink-0 text-destructive" />}
            </button>
          );
        })}
      </div>
      {review?.explanation && (
        <p className="mt-3 rounded-lg bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
          <strong className="text-foreground/80">{review.explanationLabel}:</strong> {review.explanation}
        </p>
      )}
    </div>
  );
}

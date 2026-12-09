import type { QuizText } from "./quiz-text";

/** Progress bar and numbered question grid: answered = filled, current = ring. */
export function QuizNavigator({
  text,
  answers,
  current,
  onGo,
}: {
  text: QuizText;
  answers: Array<number | null>;
  current: number;
  onGo: (index: number) => void;
}) {
  const answered = answers.filter((a) => a !== null).length;
  const pct = answers.length ? Math.round((answered / answers.length) * 100) : 0;
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold uppercase tracking-wide text-muted-foreground">{text.navigator}</span>
        <span className="font-semibold text-navy">{text.answered(answered, answers.length)}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-marine transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 grid grid-cols-8 gap-1.5 sm:grid-cols-10 lg:grid-cols-5">
        {answers.map((a, i) => {
          const isCurrent = i === current;
          const done = a !== null;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onGo(i)}
              aria-current={isCurrent ? "step" : undefined}
              aria-label={`${i + 1}${done ? ` (${text.legendAnswered})` : ""}`}
              className={`h-8 rounded-lg text-xs font-bold transition ${
                done ? "bg-marine text-white hover:bg-marine/90" : "bg-muted text-muted-foreground hover:bg-muted/70"
              } ${isCurrent ? "ring-2 ring-amber-400 ring-offset-1 ring-offset-card" : ""}`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex gap-4 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-marine" />{text.legendAnswered}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-muted ring-1 ring-border" />{text.legendEmpty}</span>
      </div>
    </div>
  );
}

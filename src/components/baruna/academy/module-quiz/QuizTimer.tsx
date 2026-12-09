import { Clock } from "lucide-react";
import { formatCountdown } from "@/lib/learning/quiz-session";

/** Countdown pill: calm, amber in the last 5 minutes, red and pulsing in the last minute. */
export function QuizTimer({ seconds, label }: { seconds: number; label: string }) {
  const tone =
    seconds <= 60
      ? "border-destructive/40 bg-destructive/10 text-destructive animate-pulse"
      : seconds <= 300
        ? "border-amber-300 bg-amber-50 text-amber-800"
        : "border-marine/30 bg-marine/5 text-navy";
  return (
    <div
      role="timer"
      aria-live={seconds <= 60 ? "assertive" : "off"}
      aria-label={`${label} ${formatCountdown(seconds)}`}
      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 ${tone}`}
    >
      <Clock className="h-4 w-4 shrink-0" />
      <span className="hidden text-[11px] font-semibold uppercase tracking-wide sm:inline">{label}</span>
      <span className="font-mono text-base font-bold tabular-nums">{formatCountdown(seconds)}</span>
    </div>
  );
}

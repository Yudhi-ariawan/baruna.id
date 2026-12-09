import { CalendarClock, Lock } from "lucide-react";
import { formatCountdown, formatWib, type QuizSchedule } from "@/lib/learning/quiz-session";
import type { QuizText } from "./quiz-text";

/** Schedule box on the start screen: countdown before opening, closed notice, closing time. */
export function QuizScheduleNotice({
  text,
  schedule,
  state,
  serverNowMs,
}: {
  text: QuizText;
  schedule: QuizSchedule;
  state: "before" | "open" | "closed";
  serverNowMs: number;
}) {
  if (state === "closed") {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
        <p className="flex items-center gap-2 font-bold text-destructive"><Lock className="h-4 w-4" /> {text.closedTitle}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {schedule.closesAt ? `${text.closesAt(formatWib(schedule.closesAt))}. ` : ""}{text.closedBody}
        </p>
      </div>
    );
  }
  const untilOpen = state === "before" && schedule.opensAt ? (Date.parse(schedule.opensAt) - serverNowMs) / 1000 : null;
  return (
    <div className="rounded-xl border border-marine/30 bg-marine/5 px-4 py-3">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-marine">
        <CalendarClock className="h-4 w-4" /> {text.scheduleTitle}
      </p>
      <div className="mt-1.5 space-y-0.5 text-sm text-navy">
        {schedule.opensAt && <p>{text.opensAt(formatWib(schedule.opensAt))}</p>}
        {schedule.closesAt && <p>{text.closesAt(formatWib(schedule.closesAt))}</p>}
      </div>
      {untilOpen !== null && (
        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{text.opensIn}</p>
          <p className="font-mono text-2xl font-extrabold tabular-nums text-navy">{formatCountdown(Math.ceil(untilOpen))}</p>
          <p className="mt-1 text-xs text-muted-foreground">{text.notOpenYet}</p>
        </div>
      )}
      {state === "open" && schedule.closesAt && <p className="mt-1.5 text-xs text-muted-foreground">{text.closeNote}</p>}
    </div>
  );
}

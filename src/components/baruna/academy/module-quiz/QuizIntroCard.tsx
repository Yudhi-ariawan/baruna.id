import { CheckCircle2, Clock, ListChecks, Lock, Play, Repeat, RotateCcw, Save, Target } from "lucide-react";
import { scheduleState, type QuizOwnScores, type QuizSchedule } from "@/lib/learning/quiz-session";
import type { QuizText } from "./quiz-text";
import { QuizScheduleNotice } from "./QuizScheduleNotice";

/** Start screen: what the quiz is, the rules, and Start / Resume. The timer starts only on press. */
export function QuizIntroCard({
  text,
  questionCount,
  passingScore,
  timeLimitMinutes,
  attempts,
  schedule,
  scores,
  serverNowMs,
  resumeAnswered,
  starting,
  disabled,
  onStart,
}: {
  text: QuizText;
  questionCount: number;
  passingScore: number;
  timeLimitMinutes: number | null;
  /** Attempts used and the limit (null = no limit). */
  attempts: { used: number; max: number | null };
  /** Open/close schedule from the Konsol (null = none) and the server clock. */
  schedule: QuizSchedule | null;
  /** The participant's own recorded scores (null = none yet). */
  scores?: QuizOwnScores | null;
  serverNowMs: number;
  /** Answers already saved in an open session; null = no open session. */
  resumeAnswered: number | null;
  starting: boolean;
  disabled: boolean;
  onStart: () => void;
}) {
  const resuming = resumeAnswered !== null;
  const exhausted = attempts.max !== null && attempts.used >= attempts.max && !resuming;
  const slot = scheduleState(schedule, serverNowMs);
  const outsideSchedule = !resuming && (slot === "before" || slot === "closed");
  const facts = [
    { icon: ListChecks, label: text.questions(questionCount) },
    { icon: Clock, label: timeLimitMinutes ? text.minutes(timeLimitMinutes) : text.noLimit },
    { icon: Target, label: text.passing(passingScore) },
    {
      icon: Repeat,
      label: attempts.max === null ? text.attemptsUnlimited : text.attemptOf(Math.min(attempts.used + 1, attempts.max), attempts.max),
    },
  ];
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <div className="bg-gradient-to-br from-navy via-navy to-marine px-6 py-7 text-white">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">BARUNA Academy</p>
        <h2 className="mt-1 font-display text-2xl font-extrabold">{text.title}</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {facts.map(({ icon: Icon, label }) => (
            <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-semibold ring-1 ring-white/20">
              <Icon className="h-3.5 w-3.5" /> {label}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-4 p-6">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{text.rulesTitle}</p>
        <ul className="space-y-2.5 text-sm text-foreground/85">
          <li className="flex gap-2.5"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-marine" />{text.ruleOne}</li>
          <li className="flex gap-2.5"><Save className="mt-0.5 h-4 w-4 shrink-0 text-marine" />{text.ruleSaved}</li>
          <li className="flex gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-marine" />
            {timeLimitMinutes ? text.ruleTimer(timeLimitMinutes) : text.ruleNoTimer}
          </li>
          {attempts.max !== null && (
            <li className="flex gap-2.5"><Repeat className="mt-0.5 h-4 w-4 shrink-0 text-marine" />{text.ruleAttempts(attempts.max)}</li>
          )}
        </ul>

        {scores && (
          <div className={`rounded-xl border px-4 py-3 text-sm ${scores.best >= passingScore ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{text.yourScoreTitle}</p>
            <p className={`mt-0.5 font-display text-lg font-extrabold ${scores.best >= passingScore ? "text-emerald-800" : "text-amber-900"}`}>
              {text.recordedScore(scores.last, scores.best, attempts.used)}
            </p>
          </div>
        )}

        {schedule && slot !== "none" && !exhausted && (
          <QuizScheduleNotice text={text} schedule={schedule} state={slot} serverNowMs={serverNowMs} />
        )}

        {exhausted && attempts.max !== null && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
            <p className="flex items-center gap-2 font-bold text-destructive"><Lock className="h-4 w-4" /> {text.exhaustedTitle}</p>
            <p className="mt-1 text-xs text-muted-foreground">{text.exhaustedBody(attempts.max)}</p>
          </div>
        )}

        {resuming && (
          <p className="rounded-lg border border-marine/30 bg-marine/5 px-3 py-2 text-xs font-medium text-navy">
            {text.resumeNote(resumeAnswered, questionCount)}
          </p>
        )}

        <button
          type="button"
          onClick={onStart}
          disabled={disabled || starting || exhausted || outsideSchedule}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-marine px-6 py-3 text-sm font-bold text-white shadow-soft transition hover:bg-marine/90 disabled:pointer-events-none disabled:opacity-50 sm:w-auto"
        >
          {resuming ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {starting ? text.starting : resuming ? text.resume : text.start}
        </button>
      </div>
    </div>
  );
}

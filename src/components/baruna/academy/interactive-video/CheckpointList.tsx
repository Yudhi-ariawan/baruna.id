import { CheckCircle2, Clock3, HelpCircle } from "lucide-react";
import { formatClock } from "@/lib/learning/interactive-video";

type Checkpoint = { id: string; at: number; passed: boolean; questionCount?: number };

/** Daftar kuis sela di bawah video: peserta tahu di menit berapa ada soal dan berapa banyak. */
export function CheckpointList({
  isId,
  checkpoints,
  nextId,
}: {
  isId: boolean;
  checkpoints: Checkpoint[];
  nextId: string | null;
}) {
  if (!checkpoints.length) return null;
  const T = (id: string, en: string) => (isId ? id : en);
  const passed = checkpoints.filter((c) => c.passed).length;
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-navy">
        <HelpCircle className="h-4 w-4 text-amber-500" />
        {T("Kuis sela di video ini", "Checkpoint quizzes in this video")}
        <span className="font-normal text-muted-foreground">
          · {T(`${passed} dari ${checkpoints.length} selesai`, `${passed} of ${checkpoints.length} done`)}
        </span>
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {checkpoints.map((c) => {
          const n = c.questionCount ?? 1;
          const isNext = c.id === nextId;
          return (
            <li
              key={c.id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                c.passed
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : isNext
                    ? "border-amber-400 bg-amber-50 text-amber-900"
                    : "border-border bg-muted/40 text-foreground/80"
              }`}
            >
              {c.passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
              <span className="font-mono">{formatClock(c.at)}</span>
              <span>· {T(`${n} soal`, `${n} question${n === 1 ? "" : "s"}`)}</span>
              {c.passed ? <span>· {T("lulus", "passed")}</span> : isNext ? <span>· {T("berikutnya", "next")}</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Tanda di atas video beberapa detik sebelum kuis sela. */
export function CheckpointCountdown({ isId, seconds, count }: { isId: boolean; seconds: number; count: number }) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-lg"
    >
      <HelpCircle className="h-4 w-4" />
      {isId
        ? `Kuis sela dalam ${seconds} detik · ${count} soal`
        : `Checkpoint in ${seconds}s · ${count} question${count === 1 ? "" : "s"}`}
    </div>
  );
}

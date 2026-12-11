import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, HelpCircle, Loader2, RotateCcw, XCircle } from "lucide-react";
import { formatClock } from "@/lib/learning/interactive-video";
import type { InteractiveVideoQuestion } from "@/lib/learning/interactive-video.functions";

export type QuestionFeedback = { kind: "wrong" | "correct" | "error"; text: string } | null;

// ---- answers kept in this browser until sent (refresh mid-checkpoint, CATATAN 2dx)
const DRAFT_PREFIX = "baruna.vq-draft:";
type Draft = { sig: string; choices: Record<number, number>; index: number };
/** Short fingerprint of the questions shown, so answers are never restored onto other questions. */
function signature(items: Array<{ question: string; options: string[] }>): string {
  const text = items.map((q) => `${q.question}\u0001${q.options.join("\u0002")}`).join("\u0003");
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${items.length}:${h.toString(36)}`;
}
function readDraft(key: string, sig: string, total: number): Draft | null {
  try {
    const d = JSON.parse(window.localStorage.getItem(key) ?? "null") as Draft | null;
    if (!d || d.sig !== sig || typeof d.choices !== "object") return null;
    const choices: Record<number, number> = {};
    for (const [k, v] of Object.entries(d.choices)) {
      const i = Number(k);
      if (Number.isInteger(i) && i >= 0 && i < total && Number.isInteger(v) && v >= 0) choices[i] = v;
    }
    return { sig, choices, index: Math.min(Math.max(0, Number(d.index) || 0), Math.max(0, total - 1)) };
  } catch {
    return null;
  }
}
function writeDraft(key: string, d: Draft) {
  try {
    window.localStorage.setItem(key, JSON.stringify(d));
  } catch {
    // Private window or blocked storage: answers simply are not kept across a refresh.
  }
}
function removeDraft(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* see writeDraft */
  }
}
/** Forget the kept answers of a checkpoint once it has been passed. */
export function clearCheckpointDrafts(storageScope: string, checkpointId: string) {
  try {
    const prefix = `${DRAFT_PREFIX}${storageScope}:${checkpointId}:`;
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(prefix)) window.localStorage.removeItem(k);
    }
  } catch {
    /* see writeDraft */
  }
}

/** Hasil percobaan yang belum lulus, ditampilkan sampai peserta menekan tombolnya. */
export type CheckpointResult = { correct: number; total: number; rewindTo: number | null } | null;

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
  result = null,
  onAcknowledge,
  storageScope,
}: {
  /** e.g. the module id: answers of an attempt are kept in this browser until sent. */
  storageScope?: string;
  question: InteractiveVideoQuestion | null;
  loading: boolean;
  submitting: boolean;
  feedback: QuestionFeedback;
  isId: boolean;
  /** choices[i] = pilihan untuk soal tampil ke-i. */
  onSubmit: (choices: number[]) => void;
  /** Fetch the questions again (e.g. after a dropped connection). */
  onRetry: () => void;
  /** Hasil percobaan salah: layar hasil menggantikan soal. */
  result?: CheckpointResult;
  /** Peserta menekan "Tonton ulang" / "Coba lagi". */
  onAcknowledge?: () => void;
}) {
  const T = (id: string, en: string) => (isId ? id : en);
  const [choices, setChoicesState] = useState<Record<number, number>>({});
  const [index, setIndexState] = useState(0);
  const [shownFor, setShownFor] = useState<string>("");
  const items = question?.questions ?? [];
  // Each question starts at the top of the card (the card scrolls inside a short video area).
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [index, shownFor]);
  // A new checkpoint (or a reshuffled attempt) starts at question 1, unanswered, unless
  // this browser kept the answers of the same attempt (refresh mid-way, uji kantor 11 Des).
  const questionKey = question ? `${question.checkpointId}:${question.attempt}` : "";
  const draftKey = question && storageScope ? `${DRAFT_PREFIX}${storageScope}:${questionKey}` : null;
  const sig = signature(items);
  if (questionKey !== shownFor) {
    // Another attempt replaces the old one; a moment without questions (reloading) keeps it.
    if (shownFor && questionKey && storageScope) removeDraft(`${DRAFT_PREFIX}${storageScope}:${shownFor}`);
    setShownFor(questionKey);
    const saved = draftKey ? readDraft(draftKey, sig, items.length) : null;
    setChoicesState(saved?.choices ?? {});
    setIndexState(saved?.index ?? 0);
  }
  const persist = (nextChoices: Record<number, number>, nextIndex: number) => {
    if (draftKey) writeDraft(draftKey, { sig, choices: nextChoices, index: nextIndex });
  };
  const setChoices = (update: (c: Record<number, number>) => Record<number, number>) => {
    setChoicesState((c) => {
      const next = update(c);
      persist(next, index);
      return next;
    });
  };
  const setIndex = (update: number | ((i: number) => number)) => {
    setIndexState((i) => {
      const next = typeof update === "function" ? update(i) : update;
      persist(choices, next);
      return next;
    });
  };
  const total = items.length;
  const current = items[Math.min(index, Math.max(0, total - 1))];
  const answered = items.filter((_, i) => choices[i] !== undefined).length;
  const complete = total > 0 && answered === total;
  const isLast = index >= total - 1;
  const currentAnswered = choices[index] !== undefined;

  if (result) {
    const allOne = result.total === 1;
    return (
      <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/85 p-2 sm:p-6">
        <div role="alertdialog" aria-modal="true" aria-labelledby="checkpoint-result-title" className="w-full max-w-md rounded-2xl bg-card p-5 text-center shadow-2xl">
          <XCircle className="mx-auto h-10 w-10 text-amber-500" />
          <p id="checkpoint-result-title" className="mt-2 text-base font-extrabold text-navy">
            {allOne ? T("Jawaban belum tepat", "Not quite") : T(`Jawaban benar: ${result.correct} dari ${result.total}`, `Correct answers: ${result.correct} of ${result.total}`)}
          </p>
          {!allOne && (
            <div className="mx-auto mt-3 flex max-w-xs gap-1" aria-hidden>
              {Array.from({ length: result.total }, (_, i) => (
                <span key={i} className={`h-2 flex-1 rounded-full ${i < result.correct ? "bg-emerald-500" : "bg-amber-400"}`} />
              ))}
            </div>
          )}
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            {result.rewindTo !== null
              ? T(
                  `Semua soal harus benar untuk melanjutkan. Tonton ulang bagian video dari ${formatClock(result.rewindTo)}; soal akan muncul lagi dengan urutan soal dan pilihan yang berbeda.`,
                  `All questions must be correct to continue. Rewatch the video from ${formatClock(result.rewindTo)}; the questions will return in a different order.`,
                )
              : T(
                  "Semua soal harus benar untuk melanjutkan. Coba lagi; urutan soal dan pilihan akan diacak ulang.",
                  "All questions must be correct to continue. Try again; questions and options will be reshuffled.",
                )}
          </p>
          <button
            type="button"
            onClick={onAcknowledge}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {result.rewindTo !== null ? T(`Tonton ulang dari ${formatClock(result.rewindTo)}`, `Rewatch from ${formatClock(result.rewindTo)}`) : T("Coba lagi", "Try again")}
          </button>
        </div>
      </div>
    );
  }

  const LETTERS = "ABCDEF";
  const progressPct = total ? Math.round((answered / total) * 100) : 0;
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/80 p-2 backdrop-blur-[2px] sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkpoint-question-title"
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-card text-left shadow-2xl ring-1 ring-white/10"
      >
        {/* Header: what this is, where in the video, how many questions (redesign 11 Des). */}
        <div className="bg-gradient-to-r from-navy via-marine to-sky-600 px-4 pb-2.5 pt-2.5 text-white sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25">
                <HelpCircle className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <p id="checkpoint-question-title" className="text-sm font-extrabold tracking-wide sm:text-base">
                  {T("Kuis Sela", "Checkpoint Quiz")}
                </p>
                <p className="text-[11px] text-white/80">
                  {question ? T(`Menit ${formatClock(question.at)} · `, `At ${formatClock(question.at)} · `) : ""}
                  {total > 1
                    ? T(`${total} soal, semua harus benar untuk melanjutkan`, `${total} questions, all must be correct to continue`)
                    : T("jawab benar untuk melanjutkan video", "answer correctly to continue the video")}
                </p>
              </div>
            </div>
            {total > 1 && (
              <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold ring-1 ring-white/25">
                {T(`Soal ${index + 1}/${total}`, `Q ${index + 1}/${total}`)}
              </span>
            )}
          </div>
          {total > 1 && (
            <div className="mt-2 flex items-center gap-1.5" aria-hidden>
              {items.map((_, i) => {
                const done = choices[i] !== undefined;
                return (
                  <button
                    key={i}
                    type="button"
                    tabIndex={-1}
                    onClick={() => setIndex(i)}
                    className={`grid h-5 min-w-5 flex-1 place-items-center rounded-full text-[10px] font-bold transition ${
                      i === index
                        ? "bg-white text-navy shadow ring-2 ring-white/60"
                        : done
                          ? "bg-white/45 text-navy"
                          : "bg-white/15 text-white/80 hover:bg-white/25"
                    }`}
                  >
                    {done && i !== index ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
          {loading ? (
            <div className="space-y-3" aria-live="polite">
              <p className="flex items-center gap-2 text-sm font-semibold text-navy">
                <Loader2 className="h-4 w-4 animate-spin text-marine" /> {T("Memuat soal...", "Loading questions...")}
              </p>
              <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />
              {[0, 1, 2, 3].map((k) => <div key={k} className="h-10 animate-pulse rounded-xl bg-muted/70" />)}
            </div>
          ) : !current ? null : (
            <>
              <p className="text-sm font-bold leading-snug text-navy sm:text-[15px]">{current.question}</p>
              <div className="mt-2 space-y-1.5" role="radiogroup" aria-label={current.question}>
                {current.options.map((opt, i) => {
                  const picked = choices[index] === i;
                  return (
                    <label
                      key={`${questionKey}-${index}-${i}`}
                      className={`group flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-2.5 py-1.5 text-sm transition ${
                        picked ? "border-marine bg-marine/10 shadow-sm" : "border-border bg-white hover:border-marine/40 hover:bg-marine/5"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`checkpoint-${questionKey}-${index}`}
                        className="sr-only"
                        checked={picked}
                        disabled={submitting}
                        onChange={() => setChoices((c) => ({ ...c, [index]: i }))}
                      />
                      <span
                        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-extrabold transition ${
                          picked ? "bg-marine text-white" : "bg-muted text-navy group-hover:bg-marine/15"
                        }`}
                        aria-hidden
                      >
                        {LETTERS[i] ?? i + 1}
                      </span>
                      <span className={`flex-1 ${picked ? "font-semibold text-navy" : "text-foreground/90"}`}>{opt}</span>
                      {picked && <CheckCircle2 className="h-4 w-4 shrink-0 text-marine" />}
                    </label>
                  );
                })}
              </div>
            </>
          )}
          {feedback && (
            <p
              role="status"
              className={`mt-3 flex items-start gap-1.5 rounded-xl p-2.5 text-xs font-semibold ${
                feedback.kind === "correct"
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : feedback.kind === "wrong"
                    ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
                    : "bg-destructive/10 text-destructive"
              }`}
            >
              {feedback.kind === "correct" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
              <span>{feedback.text}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/30 px-4 py-2 sm:px-5">
          {total > 1 && question && (
            <div className="mr-auto flex min-w-[8rem] items-center gap-2">
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-marine transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <span className="text-[11px] font-semibold text-muted-foreground">
                {T(`${answered}/${total} dijawab`, `${answered}/${total} answered`)}
              </span>
            </div>
          )}
          {!question && !loading && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-4 py-2 text-xs font-bold text-navy hover:bg-muted"
            >
              <RotateCcw className="h-3.5 w-3.5" /> {T("Muat ulang soal", "Reload questions")}
            </button>
          )}
          {question && total > 1 && index > 0 && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-navy hover:bg-muted disabled:opacity-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {T("Sebelumnya", "Back")}
            </button>
          )}
          {question && !isLast ? (
            <button
              type="button"
              disabled={!currentAnswered || submitting}
              onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
              className="inline-flex items-center gap-1 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-navy disabled:opacity-50"
            >
              {T("Berikutnya", "Next")} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : question ? (
            <button
              type="button"
              disabled={!complete || submitting || loading}
              onClick={() => complete && onSubmit(items.map((_, i) => choices[i]))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:bg-marine/60"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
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

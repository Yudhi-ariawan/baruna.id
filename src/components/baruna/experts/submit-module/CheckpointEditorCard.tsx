import { useEffect, useState } from "react";
import { ClipboardPaste, ListPlus, Trash2 } from "lucide-react";
import { FieldError } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import {
  MAX_QUESTIONS_PER_CHECKPOINT,
  emptyQuestion,
  formatClock,
  parseClock,
  type VideoCheckpointDraft,
} from "@/lib/learning/interactive-video";
import { inp } from "./FormPrimitives";
import { QuestionEditor } from "./QuestionEditor";
import { CheckpointBulkPaste } from "./CheckpointBulkPaste";

/**
 * Satu titik kuis: menit berhentinya video dan 1–10 soal. Peserta harus menjawab
 * semua soal dengan benar untuk melanjutkan (urutan soal dan pilihan diacak).
 */
export function CheckpointEditorCard({
  cp,
  index,
  isId,
  errors,
  onChange,
  onRemove,
  onJump,
}: {
  cp: VideoCheckpointDraft;
  index: number;
  isId: boolean;
  errors: Record<string, string>;
  onChange: (next: VideoCheckpointDraft) => void;
  onRemove: () => void;
  onJump?: (seconds: number) => void;
}) {
  const T = (id: string, en: string) => (isId ? id : en);
  const [timeText, setTimeText] = useState(cp.at > 0 ? formatClock(cp.at) : "");
  useEffect(() => {
    // Keep the text in step when the time is set from the preview player. A half-typed
    // time ("2:", "2:3") is left alone: clearing it made the colon impossible to type
    // (manual test 10 Des).
    const typed = parseClock(timeText);
    if (cp.at === 0 && typed === null) return;
    if (typed !== cp.at) setTimeText(cp.at > 0 ? formatClock(cp.at) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cp.at]);
  const n = cp.questions.length;
  const [pasteOpen, setPasteOpen] = useState(false);

  return (
    <div className="rounded-xl border border-border bg-background p-3.5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-1.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-marine/10 text-[11px] font-bold text-marine">
          {index + 1}
        </span>
        <div data-field={`vcp-${cp.id}-at`} className="w-32">
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
            {T("Menit (m:dd)", "Time (m:ss)")}
          </label>
          <input
            value={timeText}
            onChange={(e) => {
              setTimeText(e.target.value);
              // Only a complete time (2:30, 1:02:05, or seconds) moves the checkpoint.
              const seconds = parseClock(e.target.value);
              if (seconds !== null) onChange({ ...cp, at: seconds });
            }}
            onBlur={() => {
              // Left half-typed or empty: no valid time (the form shows "Isi menit titik kuis").
              if (parseClock(timeText) === null && cp.at !== 0) onChange({ ...cp, at: 0 });
            }}
            placeholder="2:30"
            className={inp + fieldErrorCls(errors[`vcp-${cp.id}-at`])}
          />
          {onJump && cp.at > 0 && (
            <button type="button" onClick={() => onJump(cp.at)} className="mt-1 text-[10px] font-semibold text-marine hover:underline">
              {T("Lihat di pratinjau", "Show in preview")}
            </button>
          )}
        </div>
        <p className="mt-6 min-w-0 flex-1 text-[11px] leading-relaxed text-muted-foreground">
          {T(
            `${n} soal di titik ini. Peserta harus menjawab semuanya dengan benar untuk melanjutkan video; urutan soal dan pilihan diacak untuk tiap peserta.`,
            `${n} question${n === 1 ? "" : "s"} here. Participants must answer all correctly to continue; question and option order is shuffled per participant.`,
          )}
        </p>
        <button
          type="button"
          onClick={onRemove}
          className="mt-5 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label={T("Hapus titik kuis", "Remove checkpoint")}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <FieldError msg={errors[`vcp-${cp.id}-at`]} />

      <div className="mt-3 space-y-2 sm:pl-9" data-field={`vcp-${cp.id}-questions`}>
        {cp.questions.map((q, qi) => (
          <QuestionEditor
            key={q.id}
            q={q}
            index={qi}
            checkpointId={cp.id}
            isId={isId}
            errors={errors}
            canRemove={n > 1}
            onChange={(next) => onChange({ ...cp, questions: cp.questions.map((x) => (x.id === q.id ? next : x)) })}
            onRemove={() => onChange({ ...cp, questions: cp.questions.filter((x) => x.id !== q.id) })}
          />
        ))}
        <FieldError msg={errors[`vcp-${cp.id}-questions`]} />
        <div className="flex flex-wrap gap-2">
          {n < MAX_QUESTIONS_PER_CHECKPOINT && (
            <button
              type="button"
              onClick={() => onChange({ ...cp, questions: [...cp.questions, emptyQuestion()] })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-marine/40 px-2.5 py-1.5 text-[11px] font-semibold text-marine hover:bg-marine/5"
            >
              <ListPlus className="h-3.5 w-3.5" />
              {T(`Tambah soal di titik ini (${n}/${MAX_QUESTIONS_PER_CHECKPOINT})`, `Add a question here (${n}/${MAX_QUESTIONS_PER_CHECKPOINT})`)}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPasteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-navy hover:bg-muted"
          >
            <ClipboardPaste className="h-3.5 w-3.5" /> {T("Tempel Cepat dari Naskah", "Quick paste from text")}
          </button>
        </div>
        {pasteOpen && (
          <CheckpointBulkPaste
            isId={isId}
            existing={cp.questions}
            onInsert={(questions) => onChange({ ...cp, questions })}
            onClose={() => setPasteOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { FieldError } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import { formatClock, parseClock, type VideoCheckpointDraft } from "@/lib/learning/interactive-video";
import { inp } from "./FormPrimitives";

/** Satu titik kuis sela: menit, pertanyaan, 2–6 pilihan, satu jawaban benar. */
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
  const err = (f: string) => errors[`vcp-${cp.id}-${f}`];
  const [timeText, setTimeText] = useState(cp.at > 0 ? formatClock(cp.at) : "");
  useEffect(() => {
    // Keep the text in step when the time is set from the preview player.
    if (parseClock(timeText) !== cp.at) setTimeText(cp.at > 0 ? formatClock(cp.at) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cp.at]);

  const setOption = (i: number, value: string) => onChange({ ...cp, options: cp.options.map((o, j) => (j === i ? value : o)) });
  const removeOption = (i: number) =>
    onChange({
      ...cp,
      options: cp.options.filter((_, j) => j !== i),
      correctAnswer: cp.correctAnswer === i ? -1 : cp.correctAnswer > i ? cp.correctAnswer - 1 : cp.correctAnswer,
    });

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
              const s = parseClock(e.target.value);
              onChange({ ...cp, at: s ?? 0 });
            }}
            placeholder="2:30"
            className={inp + fieldErrorCls(err("at"))}
          />
          {onJump && cp.at > 0 && (
            <button type="button" onClick={() => onJump(cp.at)} className="mt-1 text-[10px] font-semibold text-marine hover:underline">
              {T("Lihat di pratinjau", "Show in preview")}
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1" data-field={`vcp-${cp.id}-question`}>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
            {T("Pertanyaan", "Question")}
          </label>
          <textarea
            value={cp.question}
            onChange={(e) => onChange({ ...cp, question: e.target.value })}
            rows={2}
            maxLength={500}
            className={inp + fieldErrorCls(err("question"))}
          />
          <FieldError msg={err("question")} />
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="mt-5 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label={T("Hapus titik kuis", "Remove checkpoint")}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <FieldError msg={err("at")} />

      <div className="mt-3 space-y-1.5 sm:pl-9" data-field={`vcp-${cp.id}-options`}>
        <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
          {T("Pilihan jawaban — tandai yang benar (urutan diacak untuk tiap peserta)", "Answer options — mark the correct one (order is shuffled per participant)")}
        </p>
        {cp.options.map((opt, i) => (
          <div key={i} className="flex items-center gap-2" data-field={i === 0 ? `vcp-${cp.id}-correct` : undefined}>
            <input
              type="radio"
              name={`correct-${cp.id}`}
              checked={cp.correctAnswer === i}
              onChange={() => onChange({ ...cp, correctAnswer: i })}
              className="accent-emerald-600"
              aria-label={T(`Pilihan ${i + 1} benar`, `Option ${i + 1} is correct`)}
            />
            <input
              value={opt}
              onChange={(e) => setOption(i, e.target.value)}
              maxLength={200}
              placeholder={T(`Pilihan ${i + 1}`, `Option ${i + 1}`)}
              className={`${inp} py-1.5 text-xs${cp.correctAnswer === i ? " border-emerald-400" : ""}${fieldErrorCls(err("options"))}`}
            />
            {cp.options.length > 2 && (
              <button
                type="button"
                onClick={() => removeOption(i)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted"
                aria-label={T("Hapus pilihan", "Remove option")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
        {cp.options.length < 6 && (
          <button
            type="button"
            onClick={() => onChange({ ...cp, options: [...cp.options, ""] })}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-marine hover:underline"
          >
            <Plus className="h-3 w-3" /> {T("Tambah pilihan", "Add option")}
          </button>
        )}
        <FieldError msg={err("options") ?? err("correct")} />
      </div>
    </div>
  );
}

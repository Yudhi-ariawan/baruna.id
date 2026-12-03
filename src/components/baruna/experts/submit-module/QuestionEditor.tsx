import { Plus, Trash2, X } from "lucide-react";
import { FieldError } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import type { VideoQuestionDraft } from "@/lib/learning/interactive-video";
import { inp } from "./FormPrimitives";

/** Satu soal di dalam titik kuis: pertanyaan, 2–6 pilihan, satu jawaban benar. */
export function QuestionEditor({
  q,
  index,
  checkpointId,
  isId,
  errors,
  canRemove,
  onChange,
  onRemove,
}: {
  q: VideoQuestionDraft;
  index: number;
  checkpointId: string;
  isId: boolean;
  errors: Record<string, string>;
  canRemove: boolean;
  onChange: (next: VideoQuestionDraft) => void;
  onRemove: () => void;
}) {
  const T = (id: string, en: string) => (isId ? id : en);
  const key = (f: string) => `vcp-${checkpointId}-q${index}-${f}`;
  const err = (f: string) => errors[key(f)];
  const setOption = (i: number, value: string) => onChange({ ...q, options: q.options.map((o, j) => (j === i ? value : o)) });
  const removeOption = (i: number) =>
    onChange({
      ...q,
      options: q.options.filter((_, j) => j !== i),
      correctAnswer: q.correctAnswer === i ? -1 : q.correctAnswer > i ? q.correctAnswer - 1 : q.correctAnswer,
    });

  return (
    <div className="rounded-lg border border-border/80 bg-muted/20 p-3">
      <div className="flex items-start gap-2" data-field={key("question")}>
        <span className="mt-2 shrink-0 text-[11px] font-bold text-marine">{T(`Soal ${index + 1}`, `Q${index + 1}`)}</span>
        <div className="min-w-0 flex-1">
          <textarea
            value={q.question}
            onChange={(e) => onChange({ ...q, question: e.target.value })}
            rows={2}
            maxLength={500}
            placeholder={T("Tulis pertanyaan…", "Write the question…")}
            className={inp + fieldErrorCls(err("question"))}
          />
          <FieldError msg={err("question")} />
        </div>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={T(`Hapus soal ${index + 1}`, `Remove question ${index + 1}`)}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="mt-2 space-y-1.5 sm:pl-12" data-field={key("options")}>
        {q.options.map((opt, i) => (
          <div key={i} className="flex items-center gap-2" data-field={i === 0 ? key("correct") : undefined}>
            <input
              type="radio"
              name={`correct-${checkpointId}-${q.id}`}
              checked={q.correctAnswer === i}
              onChange={() => onChange({ ...q, correctAnswer: i })}
              className="accent-emerald-600"
              aria-label={T(`Pilihan ${i + 1} benar`, `Option ${i + 1} is correct`)}
            />
            <input
              value={opt}
              onChange={(e) => setOption(i, e.target.value)}
              maxLength={200}
              placeholder={T(`Pilihan ${i + 1}`, `Option ${i + 1}`)}
              className={`${inp} py-1.5 text-xs${q.correctAnswer === i ? " border-emerald-400" : ""}${fieldErrorCls(err("options"))}`}
            />
            {q.options.length > 2 && (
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
        {q.options.length < 6 && (
          <button
            type="button"
            onClick={() => onChange({ ...q, options: [...q.options, ""] })}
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

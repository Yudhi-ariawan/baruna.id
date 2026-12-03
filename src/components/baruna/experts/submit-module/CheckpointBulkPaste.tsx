import { useState } from "react";
import { ClipboardPaste, X } from "lucide-react";
import { parseBulkQuiz } from "@/lib/experts/quiz-bulk-parse";
import { MAX_QUESTIONS_PER_CHECKPOINT, newQuestionId, type VideoQuestionDraft } from "@/lib/learning/interactive-video";

const EXAMPLE = `1. What does "vessel" mean?
A. Kapal
B. Pelabuhan
C. Jaring
D. Awak
Kunci: A

2. What is the front part of a ship called?
A. Stern
B. Bow
C. Hull
D. Deck
Kunci: B`;

/**
 * Tempel Cepat untuk satu titik kuis sela: format sama dengan kuis akhir langkah 2
 * (src/lib/experts/quiz-bulk-parse.ts), tetapi pilihan tidak dilengkapi "-" dan
 * jumlah soal mengikuti sisa kuota titik (maks. 10).
 */
export function CheckpointBulkPaste({
  isId,
  existing,
  onInsert,
  onClose,
}: {
  isId: boolean;
  /** Soal yang sudah ada di titik ini (soal kosong pertama akan diganti). */
  existing: VideoQuestionDraft[];
  onInsert: (questions: VideoQuestionDraft[]) => void;
  onClose: () => void;
}) {
  const T = (id: string, en: string) => (isId ? id : en);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  // A single untouched question (the one every new checkpoint starts with) is replaced.
  const blank = (q: VideoQuestionDraft) => !q.question.trim() && q.options.every((o) => !o.trim());
  const kept = existing.filter((q) => !blank(q));
  const room = MAX_QUESTIONS_PER_CHECKPOINT - kept.length;

  const insert = () => {
    const parsed = parseBulkQuiz(text, { padOptionsTo: 0 });
    if (!parsed.length) {
      setError(
        T(
          "Format tidak dikenali. Pastikan ada penomoran soal (1. ...), pilihan (A. ... B. ...), dan baris Kunci: A.",
          "Format not recognized. Use numbered questions (1. ...), options (A. ... B. ...), and a Kunci: A line.",
        ),
      );
      return;
    }
    if (parsed.length > room) {
      setError(
        T(
          `Titik ini hanya muat ${room} soal lagi (maks. ${MAX_QUESTIONS_PER_CHECKPOINT}), sedangkan teks berisi ${parsed.length} soal.`,
          `This checkpoint has room for ${room} more question(s) (max ${MAX_QUESTIONS_PER_CHECKPOINT}); the text has ${parsed.length}.`,
        ),
      );
      return;
    }
    onInsert([
      ...kept,
      ...parsed.map((p) => ({ id: newQuestionId(), question: p.question, options: p.options, correctAnswer: p.correctAnswer })),
    ]);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="cp-bulk-title">
      <div className="w-full max-w-2xl rounded-2xl bg-card p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p id="cp-bulk-title" className="flex items-center gap-1.5 text-sm font-bold text-navy">
              <ClipboardPaste className="h-4 w-4 text-marine" /> {T("Tempel Cepat soal untuk titik ini", "Quick paste questions for this checkpoint")}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {T(
                `Format sama dengan kuis akhir di langkah 2. Pilihan A–D, satu baris "Kunci: …" per soal. Sisa tempat: ${room} soal.`,
                `Same format as the final quiz in step 2. Options A–D, one "Kunci: …" line per question. Room left: ${room}.`,
              )}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-muted" aria-label={T("Tutup", "Close")}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          rows={12}
          placeholder={EXAMPLE}
          className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs leading-relaxed outline-none focus:border-marine focus:ring-1 focus:ring-marine"
        />
        {error && <p className="mt-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">{error}</p>}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted">
            {T("Batal", "Cancel")}
          </button>
          <button
            type="button"
            disabled={!text.trim()}
            onClick={insert}
            className="rounded-lg bg-marine px-3 py-1.5 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50"
          >
            {T("Proses & Masukkan Soal", "Parse & Insert Questions")}
          </button>
        </div>
      </div>
    </div>
  );
}

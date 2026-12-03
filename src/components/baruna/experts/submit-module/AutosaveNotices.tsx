import { History, Paperclip, X } from "lucide-react";
import type { ModuleFormSnapshot, PendingFile } from "@/lib/experts/module-form-autosave";
import { formatBytes } from "./config";

const when = (iso: string, isId: boolean) =>
  new Date(iso).toLocaleString(isId ? "id-ID" : "en-GB", { dateStyle: "medium", timeStyle: "short" });

/**
 * Pemberitahuan melayang di bawah layar: isian yang belum tersimpan sudah dipulihkan
 * otomatis. Melayang karena setelah muat ulang browser mengembalikan posisi gulir,
 * sehingga pemberitahuan di atas halaman bisa tidak terlihat.
 */
export function AutosaveRestoredNotice({
  isId,
  snapshot,
  onClose,
  onDiscard,
}: {
  isId: boolean;
  snapshot: ModuleFormSnapshot;
  onClose: () => void;
  onDiscard: () => void;
}) {
  const files = snapshot.pendingFiles;
  return (
    <div role="status" className="fixed inset-x-3 bottom-4 z-50 mx-auto max-w-xl rounded-2xl border border-emerald-300 bg-white p-4 text-sm text-navy shadow-2xl">
      <p className="flex items-center gap-2 font-bold text-emerald-800">
        <History className="h-4 w-4" />
        {isId ? "Isian Anda dipulihkan otomatis" : "Your entries were restored"}
      </p>
      <p className="mt-1 text-xs leading-relaxed">
        {isId
          ? `Dari simpanan otomatis ${when(snapshot.savedAt, true)}: ${snapshot.quiz.length} soal kuis akhir, ${snapshot.interactive.checkpoints.length} kuis sela video. Anda dikembalikan ke langkah ${snapshot.step}.`
          : `From the autosave of ${when(snapshot.savedAt, false)}: ${snapshot.quiz.length} final quiz questions, ${snapshot.interactive.checkpoints.length} video checkpoints. You are back at step ${snapshot.step}.`}
      </p>
      {files.length > 0 && (
        <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-950">
          <p className="flex items-center gap-1 font-semibold">
            <Paperclip className="h-3.5 w-3.5" />
            {isId ? "Pilih ulang berkas ini di langkah 3 (browser tidak menyimpan berkas):" : "Pick these files again in step 3 (browsers cannot keep files):"}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {files.map((f) => (
              <li key={`${f.slot}-${f.name}`}>{f.name} ({formatBytes(f.size)})</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onClose} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">
          {isId ? "Mengerti" : "Got it"}
        </button>
        <button type="button" onClick={onDiscard} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted">
          {isId ? "Buang isian yang dipulihkan" : "Discard restored entries"}
        </button>
      </div>
    </div>
  );
}

/** Setelah dipulihkan: berkas yang harus dipilih ulang (browser tidak menyimpan berkas). */
export function RepickFilesNotice({ isId, files, onClose }: { isId: boolean; files: PendingFile[]; onClose: () => void }) {
  if (!files.length) return null;
  return (
    <div className="rounded-2xl border border-marine/30 bg-marine/5 p-4 text-xs text-navy">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 font-bold">
          <Paperclip className="h-4 w-4" />
          {isId ? "Pilih ulang berkas berikut di langkah 3" : "Pick these files again in step 3"}
        </p>
        <button type="button" onClick={onClose} aria-label={isId ? "Tutup" : "Close"} className="rounded p-0.5 hover:bg-marine/10">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">
        {files.map((f) => (
          <li key={`${f.slot}-${f.name}`}>
            <span className="font-semibold">{f.slot}</span>: {f.name} ({formatBytes(f.size)})
          </li>
        ))}
      </ul>
      <p className="mt-2 text-muted-foreground">
        {isId
          ? "Browser tidak bisa menyimpan berkas. Unggahan video yang sempat terputus akan dilanjutkan dari bagian terakhir bila berkas yang sama dipilih."
          : "Browsers cannot keep files. An interrupted video upload resumes from the last part if the same file is picked."}
      </p>
    </div>
  );
}

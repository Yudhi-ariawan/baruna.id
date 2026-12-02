import { History, Paperclip, X } from "lucide-react";
import type { ModuleFormSnapshot, PendingFile } from "@/lib/experts/module-form-autosave";
import { formatBytes } from "./config";

const when = (iso: string, isId: boolean) =>
  new Date(iso).toLocaleString(isId ? "id-ID" : "en-GB", { dateStyle: "medium", timeStyle: "short" });

/** Tawaran memulihkan isian yang belum tersimpan dari kunjungan sebelumnya. */
export function AutosaveRestoreBanner({
  isId,
  snapshot,
  onRestore,
  onDiscard,
}: {
  isId: boolean;
  snapshot: ModuleFormSnapshot;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const title = snapshot.fields.title.trim();
  return (
    <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      <p className="flex items-center gap-2 font-bold">
        <History className="h-4 w-4" />
        {isId ? "Ada isian yang belum tersimpan di perangkat ini" : "Unsaved entries found on this device"}
      </p>
      <p className="mt-1 text-xs leading-relaxed">
        {isId
          ? `Tersimpan otomatis ${when(snapshot.savedAt, true)}${title ? ` — "${title}"` : ""}: ${snapshot.quiz.length} soal kuis akhir, ${snapshot.interactive.checkpoints.length} kuis sela video. Pulihkan untuk melanjutkan, atau buang untuk memakai draf yang tersimpan di server.`
          : `Autosaved ${when(snapshot.savedAt, false)}${title ? ` — "${title}"` : ""}: ${snapshot.quiz.length} final quiz questions, ${snapshot.interactive.checkpoints.length} video checkpoints. Restore to continue, or discard to use the draft saved on the server.`}
      </p>
      {snapshot.pendingFiles.length > 0 && (
        <p className="mt-1 text-xs">
          {isId
            ? `Berkas yang belum terunggah harus dipilih ulang setelah dipulihkan (${snapshot.pendingFiles.length} berkas).`
            : `Files that were not uploaded must be picked again after restoring (${snapshot.pendingFiles.length}).`}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onRestore} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700">
          {isId ? "Pulihkan isian" : "Restore entries"}
        </button>
        <button type="button" onClick={onDiscard} className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-bold hover:bg-amber-100">
          {isId ? "Buang" : "Discard"}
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

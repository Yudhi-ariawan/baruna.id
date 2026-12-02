// ============================================================================
// Simpan otomatis formulir Submit Module di browser trainer (localStorage).
// ----------------------------------------------------------------------------
// Isian (langkah 1–4, kuis akhir, tautan video, video interaktif dan kuis sela)
// disimpan per pengguna per draf, agar tidak hilang bila halaman tertutup atau
// dimuat ulang sebelum Simpan berhasil. Berkas (File) tidak bisa disimpan browser:
// hanya namanya dicatat agar trainer tahu berkas mana yang harus dipilih ulang.
// Database tetap sumber resmi: salinan ini hanya ditawarkan ("Pulihkan"), tidak
// pernah diterapkan diam-diam, dan dihapus setelah Simpan/Kirim berhasil.
// Hanya impor tipe (terhapus saat dijalankan), jadi bisa diuji langsung dengan Node.
// ============================================================================
import type { ModuleFormFields } from "@/components/baruna/experts/submit-module/config";
import type { CustomQuizQuestion } from "@/lib/learning/learning.functions";
import type { InteractiveVideoForm } from "@/components/baruna/experts/submit-module/interactive-video-form";

export const AUTOSAVE_VERSION = 1;
export const AUTOSAVE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const AUTOSAVE_DEBOUNCE_MS = 800;

export type SavedSubtitle = {
  key: string;
  lang: string;
  label: string;
  existing?: InteractiveVideoForm["subtitles"][number]["existing"];
};

export type ModuleFormContent = {
  fields: ModuleFormFields;
  quiz: CustomQuizQuestion[];
  videoUrl: string;
  interactive: Omit<InteractiveVideoForm, "subtitles"> & { subtitles: SavedSubtitle[] };
};

export type PendingFile = { slot: string; name: string; size: number };

export type ModuleFormSnapshot = ModuleFormContent & {
  v: typeof AUTOSAVE_VERSION;
  savedAt: string;
  draftId: string | null;
  step: number;
  /** Berkas yang dipilih tetapi belum terunggah: harus dipilih ulang setelah dipulihkan. */
  pendingFiles: PendingFile[];
};

export function autosaveKey(userId: string, draftId: string | null | undefined): string {
  return `baruna:module-form:${userId}:${draftId || "new"}`;
}

/** Isian formulir dalam bentuk yang bisa disimpan (tanpa objek File). */
export function formContent(input: {
  fields: ModuleFormFields;
  quiz: CustomQuizQuestion[];
  videoUrl: string;
  interactive: InteractiveVideoForm;
}): ModuleFormContent {
  return {
    fields: input.fields,
    quiz: input.quiz,
    videoUrl: input.videoUrl,
    interactive: {
      enabled: input.interactive.enabled,
      onWrong: input.interactive.onWrong,
      durationSeconds: input.interactive.durationSeconds,
      checkpoints: input.interactive.checkpoints,
      subtitles: input.interactive.subtitles.map((s) => ({
        key: s.key,
        lang: s.lang,
        label: s.label,
        ...(s.existing ? { existing: s.existing } : {}),
      })),
    },
  };
}

/** Berkas yang belum terunggah (slot lampiran + subtitle baru). */
export function pendingFilesOf(
  attachedFiles: Record<string, { name: string; size: number }>,
  interactive: InteractiveVideoForm,
): PendingFile[] {
  const out: PendingFile[] = Object.entries(attachedFiles).map(([slot, f]) => ({ slot, name: f.name, size: f.size }));
  for (const s of interactive.subtitles) {
    if (s.file) out.push({ slot: `Subtitle ${s.lang || "?"}`, name: s.file.name, size: s.file.size });
  }
  return out;
}

/** Perbandingan isi (tanpa waktu simpan, langkah, dan daftar berkas). */
export function comparableJson(content: ModuleFormContent): string {
  return JSON.stringify({
    fields: content.fields,
    quiz: content.quiz,
    videoUrl: content.videoUrl.trim(),
    interactive: content.interactive,
  });
}

/** Ada isian yang layak disimpan? (formulir kosong tidak perlu ditawarkan untuk dipulihkan) */
export function hasMeaningfulContent(content: ModuleFormContent, pendingFiles: PendingFile[] = []): boolean {
  const f = content.fields;
  return Boolean(
    f.title.trim() ||
      f.summary.trim() ||
      f.objectives.trim() ||
      f.topic.trim() ||
      f.targetParticipants.trim() ||
      content.quiz.length ||
      content.videoUrl.trim() ||
      content.interactive.checkpoints.length ||
      pendingFiles.length,
  );
}

export function buildSnapshot(
  content: ModuleFormContent,
  meta: { draftId: string | null; step: number; pendingFiles: PendingFile[]; now?: Date },
): ModuleFormSnapshot {
  return {
    v: AUTOSAVE_VERSION,
    savedAt: (meta.now ?? new Date()).toISOString(),
    draftId: meta.draftId,
    step: meta.step,
    pendingFiles: meta.pendingFiles,
    ...content,
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x);

/** Membaca salinan tersimpan; null bila rusak, versi lain, atau lebih dari 7 hari. */
export function parseSnapshot(raw: string | null, nowMs = Date.now()): ModuleFormSnapshot | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Record<string, unknown>;
    if (!isObj(s) || s.v !== AUTOSAVE_VERSION) return null;
    const savedAt = Date.parse(String(s.savedAt));
    if (!Number.isFinite(savedAt) || nowMs - savedAt > AUTOSAVE_MAX_AGE_MS || savedAt - nowMs > 60_000) return null;
    if (!isObj(s.fields) || typeof (s.fields as Record<string, unknown>).title !== "string") return null;
    if (!Array.isArray(s.quiz) || typeof s.videoUrl !== "string" || !isObj(s.interactive)) return null;
    const vi = s.interactive as Record<string, unknown>;
    if (!Array.isArray(vi.checkpoints) || !Array.isArray(vi.subtitles)) return null;
    return {
      ...(s as unknown as ModuleFormSnapshot),
      step: Number.isInteger(s.step) && (s.step as number) >= 1 && (s.step as number) <= 4 ? (s.step as number) : 1,
      pendingFiles: Array.isArray(s.pendingFiles) ? (s.pendingFiles as PendingFile[]) : [],
    };
  } catch {
    return null;
  }
}

/**
 * Tawarkan pemulihan? Ya bila salinan berisi sesuatu, berbeda dari draf di server,
 * dan tidak lebih tua dari draf server (draf yang disimpan dari perangkat lain
 * sesudahnya lebih baru dan tidak boleh ditimpa).
 */
export function shouldOfferRestore(
  snapshot: ModuleFormSnapshot | null,
  server: { updatedAt?: string | null; comparable?: string | null },
): boolean {
  if (!snapshot || !hasMeaningfulContent(snapshot, snapshot.pendingFiles)) return false;
  if (server.comparable && server.comparable === comparableJson(snapshot) && snapshot.pendingFiles.length === 0) return false;
  const serverAt = server.updatedAt ? Date.parse(server.updatedAt) : NaN;
  if (Number.isFinite(serverAt) && Date.parse(snapshot.savedAt) < serverAt) return false;
  return true;
}

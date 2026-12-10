// Formulir video interaktif di Submit Module (langkah 3): status, baca dari draf,
// dan bentuk payload. Aturan isian ada di src/lib/learning/interactive-video.ts.
import {
  formatClock,
  normalizeCheckpoints,
  videoCheckpointErrors,
  isLanguageCode,
  toCheckpointDraft,
  type OnWrongRule,
  type SubtitleTrack,
  type VideoCheckpointDraft,
} from "@/lib/learning/interactive-video";

export const LEARNING_VIDEO_RESOURCE = "Learning video (optional but strongly encouraged)";

export type SubtitleDraft = {
  key: string;
  lang: string;
  label: string;
  file?: File;
  existing?: SubtitleTrack;
};

export type InteractiveVideoForm = {
  enabled: boolean;
  onWrong: OnWrongRule;
  durationSeconds: number | null;
  checkpoints: VideoCheckpointDraft[];
  subtitles: SubtitleDraft[];
};

export const EMPTY_INTERACTIVE_VIDEO: InteractiveVideoForm = {
  enabled: false,
  onWrong: "rewind",
  durationSeconds: null,
  checkpoints: [],
  subtitles: [],
};

export function parseInteractiveVideo(payload: unknown): InteractiveVideoForm {
  const meta = ((payload as Record<string, unknown>)?.metadata as Record<string, unknown>) ?? {};
  const vi = meta.video_interactive as Record<string, unknown> | undefined;
  if (!vi || typeof vi !== "object") return EMPTY_INTERACTIVE_VIDEO;
  const cps = Array.isArray(meta.video_checkpoints) ? (meta.video_checkpoints as Array<Record<string, unknown>>) : [];
  const subs = Array.isArray(vi.subtitles) ? (vi.subtitles as SubtitleTrack[]) : [];
  const duration = Number(vi.duration_seconds);
  return {
    enabled: true,
    onWrong: vi.on_wrong === "retry" ? "retry" : "rewind",
    durationSeconds: Number.isFinite(duration) && duration > 0 ? duration : null,
    // Old drafts (2 Des) held one question per checkpoint; read them as one question.
    checkpoints: cps.map(toCheckpointDraft),
    subtitles: subs.map((s, i) => ({ key: `existing-${i}-${s.lang}`, lang: s.lang, label: s.label, existing: s })),
  };
}

/** Kesalahan langkah 3 untuk ringkasan kesalahan formulir. */
export function interactiveVideoErrors(
  form: InteractiveVideoForm,
  /** "upload" = berkas di BARUNA, "youtube" = tautan YouTube (CATATAN 2dt), null = belum ada sumber. */
  source: "upload" | "youtube" | null,
  isId: boolean,
): Record<string, string> {
  if (!form.enabled) return {};
  const t = (id: string, en: string) => (isId ? id : en);
  const errors: Record<string, string> = {};
  if (!source) {
    errors["vcp-general"] = t(
      "Video interaktif membutuhkan berkas video yang diunggah ke BARUNA atau tautan YouTube (bukan Google Drive/Vimeo).",
      "An interactive video needs a video file uploaded to BARUNA or a YouTube link (not Google Drive/Vimeo).",
    );
  } else if (!form.durationSeconds) {
    errors["vcp-general"] = t(
      "Durasi video belum terbaca. Tunggu pratinjau video termuat (untuk YouTube, pastikan video Public/Unlisted dan boleh disematkan).",
      "The video duration has not been read yet. Wait for the preview (for YouTube, the video must be Public/Unlisted and embeddable).",
    );
  }
  Object.assign(errors, videoCheckpointErrors(form.checkpoints, form.durationSeconds, isId));
  // YouTube videos use YouTube's own captions; uploaded subtitles are not used.
  if (source === "youtube") return errors;
  form.subtitles.forEach((s) => {
    if (!isLanguageCode(s.lang)) errors[`vsub-${s.key}-lang`] = t("Kode bahasa (contoh: en, id).", "Language code (e.g. en, id).");
    if (!s.label.trim()) errors[`vsub-${s.key}-label`] = t("Isi nama bahasa.", "Enter the language name.");
    if (!s.file && !s.existing) errors[`vsub-${s.key}-file`] = t("Pilih berkas .vtt atau .srt.", "Pick a .vtt or .srt file.");
  });
  if (new Set(form.subtitles.map((s) => s.lang)).size !== form.subtitles.length) {
    errors["vsub-general"] = t("Satu bahasa hanya boleh satu subtitle.", "One subtitle per language.");
  }
  return errors;
}

/** Label tiap kunci kesalahan untuk ringkasan (klik menuju isian). */
export function interactiveVideoLabels(form: InteractiveVideoForm, isId: boolean): Record<string, string> {
  const labels: Record<string, string> = {
    "vcp-general": isId ? "Video interaktif" : "Interactive video",
    "vsub-general": "Subtitle",
  };
  form.checkpoints.forEach((cp) => {
    const name = `${isId ? "Kuis sela" : "Checkpoint"} ${cp.at > 0 ? formatClock(cp.at) : "?"}`;
    labels[`vcp-${cp.id}-at`] = `${name} — ${isId ? "menit" : "time"}`;
    labels[`vcp-${cp.id}-questions`] = `${name} — ${isId ? "jumlah soal" : "questions"}`;
    cp.questions.forEach((_, qi) => {
      const q = `${name}, ${isId ? "soal" : "Q"} ${qi + 1}`;
      labels[`vcp-${cp.id}-q${qi}-question`] = `${q} — ${isId ? "pertanyaan" : "question"}`;
      labels[`vcp-${cp.id}-q${qi}-options`] = `${q} — ${isId ? "pilihan" : "options"}`;
      labels[`vcp-${cp.id}-q${qi}-correct`] = `${q} — ${isId ? "jawaban benar" : "correct answer"}`;
    });
  });
  form.subtitles.forEach((s) => {
    labels[`vsub-${s.key}-lang`] = `Subtitle — ${isId ? "kode bahasa" : "language code"}`;
    labels[`vsub-${s.key}-label`] = `Subtitle — ${isId ? "nama bahasa" : "language name"}`;
    labels[`vsub-${s.key}-file`] = `Subtitle — ${isId ? "berkas" : "file"}`;
  });
  return labels;
}

/** Potongan payload modul (metadata) untuk video interaktif; null = tidak dipakai. */
export function interactiveVideoPayload(
  form: InteractiveVideoForm,
  videoPath: string | undefined,
  subtitles: SubtitleTrack[],
): { video_interactive: Record<string, unknown>; video_checkpoints: VideoCheckpointDraft[] } | null {
  // videoPath: a stored file, or "youtube:<id>" (CATATAN 2dt); never a web link.
  if (!form.enabled || !videoPath || /^https?:\/\//i.test(videoPath)) return null;
  return {
    video_interactive: {
      video_path: videoPath,
      duration_seconds: form.durationSeconds ? Math.round(form.durationSeconds * 10) / 10 : null,
      on_wrong: form.onWrong,
      subtitles,
    },
    video_checkpoints: normalizeCheckpoints(form.checkpoints),
  };
}

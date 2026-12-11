// ============================================================================
// Video interaktif modul — aturan bersama (browser dan server, tanpa impor @/).
// ----------------------------------------------------------------------------
// Rancangan disimpan trainer di payload modul:
//   metadata.video_interactive = { video_path, duration_seconds, on_wrong, subtitles[] }
//   metadata.video_checkpoints = [{ id, at, question, options[], correctAnswer }]
// Kunci jawaban dipindah database ke module_video_answer_keys saat modul tayang
// (migrasi 20261202010000). Aturan maju/lompat/selesai ada di database; berkas ini
// hanya validasi formulir, format waktu, subtitle, dan perilaku pemutar.
// ============================================================================

/** Laporan posisi ke server saat video berjalan. */
export const VIDEO_HEARTBEAT_MS = 10_000;

/**
 * Time limits of the player's calls (uji kantor 11 Des, CATATAN 2dx): one hanging report
 * held the whole queue, so the questions stayed on "Memuat soal…" and the recorded
 * position stopped. A report that takes longer is let go (the next one carries the
 * position; the server credits real time anyway).
 */
export const VIDEO_BEAT_TIMEOUT_MS = 12_000;
export const VIDEO_QUESTION_TIMEOUT_MS = 15_000;
export const VIDEO_ANSWER_TIMEOUT_MS = 20_000;
export const VIDEO_TIMEOUT_TEXT = {
  id: "Koneksi ke server lambat. Periksa Wi-Fi, lalu coba lagi.",
  en: "The connection to the server is slow. Check the Wi-Fi, then try again.",
};

/** Rejects with `message` when `p` has not settled within `ms` (the call itself is not cancelled). */
export function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}
/** Jarak minimal antar titik kuis, agar peserta tidak ditanya beruntun. */
export const CHECKPOINT_MIN_GAP_SECONDS = 15;
export const MAX_CHECKPOINTS = 30;
/** Soal per titik kuis (migrasi 20261203010000). */
export const MAX_QUESTIONS_PER_CHECKPOINT = 10;
export const MAX_SUBTITLES = 3;
export const SUBTITLE_MAX_BYTES = 1024 * 1024;
/** Durasi video terpanjang yang diterima formulir (3 jam). */
export const MAX_VIDEO_SECONDS = 3 * 3600;
/** Pemutar berhenti sedikit sebelum titik kuis (timeupdate tidak tepat per detik). */
const GATE_EARLY_SECONDS = 0.25;
/** Posisi lokal yang lebih jauh dari ini di depan catatan server ditarik kembali. */
export const RESYNC_TOLERANCE_SECONDS = 20;

export type OnWrongRule = "rewind" | "retry";

/**
 * Video interaktif dari YouTube (CATATAN 2dt): video_path = "youtube:<id 11 karakter>".
 * Aturan maju/kuis/selesai di database tidak berubah (berlaku untuk kunci apa pun);
 * pemutar mengendalikan YouTube lewat YouTube IFrame Player API.
 */
const YOUTUBE_KEY = /^youtube:([A-Za-z0-9_-]{11})$/;
export const youtubeVideoKey = (videoId: string) => `youtube:${videoId}`;
export function youtubeIdFromKey(key?: string | null): string | null {
  const m = typeof key === "string" ? key.trim().match(YOUTUBE_KEY) : null;
  return m ? m[1] : null;
}

/** Pesan kesalahan fungsi database video (dipakai server dan dikenali pemutar). */
export const VIDEO_ERROR_TEXT = {
  accessDenied: "Ruang belajar hanya tersedia bagi peserta yang pendaftarannya telah disetujui Administrator.",
  changed: "Video modul ini baru saja diperbarui oleh trainer. Muat ulang halaman untuk menonton versi terbaru.",
  notInteractive: "Video modul ini tidak lagi memakai kuis sela. Muat ulang halaman.",
  notReached: "Server belum mencatat Anda sampai di titik kuis ini.",
  notFound: "Titik kuis ini tidak ditemukan. Muat ulang halaman.",
  stale: "Soal sudah berganti (mungkin dijawab di tab atau perangkat lain). Soal terbaru dimuat ulang.",
  invalidChoice: "Pilih salah satu jawaban.",
  migration: "Fitur video interaktif membutuhkan migrasi database 20261202010000. Jalankan supabase/check_migrations.sql.",
} as const;

const VIDEO_ERROR_PATTERNS: Array<[RegExp, string]> = [
  [/module_access_denied/, VIDEO_ERROR_TEXT.accessDenied],
  [/video_changed/, VIDEO_ERROR_TEXT.changed],
  [/video_not_interactive/, VIDEO_ERROR_TEXT.notInteractive],
  [/checkpoint_not_reached/, VIDEO_ERROR_TEXT.notReached],
  [/checkpoint_not_found/, VIDEO_ERROR_TEXT.notFound],
  [/stale_question/, VIDEO_ERROR_TEXT.stale],
  [/invalid_choice/, VIDEO_ERROR_TEXT.invalidChoice],
  [/Could not find the function|schema cache|does not exist/, VIDEO_ERROR_TEXT.migration],
];

export function toFriendlyVideoError(message: string): string {
  for (const [pattern, text] of VIDEO_ERROR_PATTERNS) if (pattern.test(message)) return text;
  return `Gagal memproses video: ${message}`;
}

/** Kesalahan yang hanya selesai dengan memuat ulang sesi pemutar. */
export function isReloadVideoError(message: string): boolean {
  return message.includes(VIDEO_ERROR_TEXT.changed) || message.includes(VIDEO_ERROR_TEXT.notInteractive);
}

export type VideoQuestionDraft = {
  id: string;
  question: string;
  options: string[];
  correctAnswer: number;
};

/** Satu titik kuis: video berhenti di `at` dan SEMUA soal harus dijawab benar. */
export type VideoCheckpointDraft = {
  id: string;
  at: number;
  questions: VideoQuestionDraft[];
};

export type SubtitleTrack = {
  lang: string;
  label: string;
  path: string;
  bucket: string;
  fileName?: string;
};

export type VideoInteractiveSettings = {
  video_path: string;
  duration_seconds: number;
  on_wrong: OnWrongRule;
  subtitles: SubtitleTrack[];
};

/** Keadaan dari server (module_video_session / heartbeat). */
export type VideoSessionState = {
  enabled: boolean;
  videoKey?: string;
  duration?: number;
  onWrong?: OnWrongRule;
  furthest?: number;
  resumeAt?: number;
  completed?: boolean;
  completedAt?: string | null;
  checkpoints?: Array<{ id: string; at: number; passed: boolean; wrongAttempts: number; questionCount?: number }>;
};

function newId(prefix: string): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return `${prefix}-${c.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
export const newCheckpointId = () => newId("cp");
export const newQuestionId = () => newId("q");

export function emptyQuestion(): VideoQuestionDraft {
  return { id: newQuestionId(), question: "", options: ["", "", "", ""], correctAnswer: -1 };
}

/**
 * Titik kuis dari data tersimpan, termasuk bentuk lama 2 Des (satu soal langsung di
 * titik: { id, at, question, options, correctAnswer }), yang dibaca sebagai satu soal.
 */
export function toCheckpointDraft(raw: unknown): VideoCheckpointDraft {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const question = (q: Record<string, unknown>, i: number): VideoQuestionDraft => ({
    id: typeof q.id === "string" && q.id ? q.id : `q-${i + 1}`,
    question: String(q.question ?? ""),
    options: Array.isArray(q.options) ? q.options.map((o) => String(o ?? "")) : ["", ""],
    correctAnswer: Number.isInteger(q.correctAnswer) ? Number(q.correctAnswer) : -1,
  });
  const questions = Array.isArray(c.questions)
    ? (c.questions as unknown[]).map((q, i) => question((q && typeof q === "object" ? q : {}) as Record<string, unknown>, i))
    : [question(c, 0)];
  return { id: String(c.id ?? ""), at: Number(c.at ?? 0), questions };
}

/** 75 -> "1:15", 3725 -> "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** "1:15" / "01:02:05" / "90" -> detik; null bila tidak terbaca. */
export function parseClock(text: string): number | null {
  const t = String(text ?? "").trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1] ?? 0), min = Number(m[2]), sec = Number(m[3]);
  if (sec >= 60 || (m[1] !== undefined && min >= 60)) return null;
  return h * 3600 + min * 60 + sec;
}

/**
 * Kesalahan isian video interaktif, dengan kunci per isian
 * (`vcp-<id>-at`, `vcp-<id>-questions`, `vcp-<id>-q<n>-question|options|correct`,
 * `vcp-general`). Kosong = valid.
 */
export function videoCheckpointErrors(
  checkpoints: VideoCheckpointDraft[],
  durationSeconds: number | null,
  isId = true,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const T = (id: string, en: string) => (isId ? id : en);
  if (checkpoints.length > MAX_CHECKPOINTS) {
    errors["vcp-general"] = T(`Paling banyak ${MAX_CHECKPOINTS} titik kuis.`, `At most ${MAX_CHECKPOINTS} checkpoints.`);
  }
  if (checkpoints.length > 0 && !(durationSeconds && durationSeconds > 0)) {
    errors["vcp-general"] = T(
      "Durasi video belum terbaca. Pilih ulang berkas video agar durasinya terbaca otomatis.",
      "The video duration could not be read. Pick the video file again.",
    );
  }
  const seen = new Set<string>();
  const sorted = [...checkpoints].sort((a, b) => a.at - b.at);
  sorted.forEach((cp, i) => {
    const k = (f: string) => `vcp-${cp.id}-${f}`;
    if (!cp.id || seen.has(cp.id)) errors[k("at")] = T("Titik kuis ganda.", "Duplicate checkpoint.");
    seen.add(cp.id);
    if (!Number.isFinite(cp.at) || cp.at <= 0) {
      errors[k("at")] = T("Isi menit titik kuis (contoh 2:30).", "Enter the checkpoint time (e.g. 2:30).");
    } else if (durationSeconds && cp.at >= durationSeconds - 1) {
      errors[k("at")] = T(
        `Titik kuis harus sebelum akhir video (${formatClock(durationSeconds)}).`,
        `The checkpoint must be before the end of the video (${formatClock(durationSeconds)}).`,
      );
    } else if (i > 0 && cp.at - sorted[i - 1].at < CHECKPOINT_MIN_GAP_SECONDS) {
      errors[k("at")] = T(
        `Jarak antar titik kuis minimal ${CHECKPOINT_MIN_GAP_SECONDS} detik.`,
        `Checkpoints must be at least ${CHECKPOINT_MIN_GAP_SECONDS} seconds apart.`,
      );
    }
    const questions = cp.questions ?? [];
    if (questions.length < 1 || questions.length > MAX_QUESTIONS_PER_CHECKPOINT) {
      errors[k("questions")] = T(
        `Isi 1–${MAX_QUESTIONS_PER_CHECKPOINT} soal di titik ini.`,
        `Add 1–${MAX_QUESTIONS_PER_CHECKPOINT} questions at this checkpoint.`,
      );
    }
    questions.forEach((q, qi) => {
      const kq = (f: string) => `vcp-${cp.id}-q${qi}-${f}`;
      const text = (q.question ?? "").trim();
      if (text.length < 3 || text.length > 500) {
        errors[kq("question")] = T("Pertanyaan wajib diisi (3–500 karakter).", "Question is required (3–500 characters).");
      }
      const opts = (q.options ?? []).map((o) => String(o ?? "").trim());
      if (opts.length < 2 || opts.length > 6 || opts.some((o) => !o || o.length > 200)) {
        errors[kq("options")] = T("Isi 2–6 pilihan jawaban (masing-masing maks. 200 karakter).", "Provide 2–6 answer options (max 200 characters each).");
      } else if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) {
        errors[kq("options")] = T("Pilihan jawaban tidak boleh sama.", "Answer options must be different.");
      }
      if (!Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer >= opts.length) {
        errors[kq("correct")] = T("Tandai satu jawaban yang benar.", "Mark the correct answer.");
      }
    });
  });
  return errors;
}

/** Bentuk payload yang disimpan (pilihan dirapikan, urut menurut waktu). */
export function normalizeCheckpoints(checkpoints: VideoCheckpointDraft[]): VideoCheckpointDraft[] {
  return [...checkpoints]
    .sort((a, b) => a.at - b.at)
    .map((cp) => ({
      id: cp.id,
      at: Math.round(cp.at * 10) / 10,
      questions: cp.questions.map((q) => ({
        id: q.id,
        question: q.question.trim(),
        options: q.options.map((o) => String(o ?? "").trim()),
        correctAnswer: q.correctAnswer,
      })),
    }));
}

export function isLanguageCode(code: string): boolean {
  return /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(code);
}

/** Byte order mark di awal berkas teks (sering ada pada .srt dari Windows). */
const BOM = new RegExp(`^${String.fromCharCode(0xfeff)}`);

/** Subtitle .srt -> WebVTT (pemutar browser hanya membaca WebVTT). */
export function srtToVtt(srt: string): string {
  const body = String(srt ?? "")
    .replace(BOM, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${body}\n`;
}

export function looksLikeVtt(text: string): boolean {
  return String(text ?? "").replace(BOM, "").startsWith("WEBVTT");
}

/** Isi subtitle siap unggah (WebVTT), atau pesan kesalahan. */
export function subtitleToVtt(fileName: string, text: string): { vtt: string } | { error: string } {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".vtt")) {
    return looksLikeVtt(text) ? { vtt: text } : { error: "Berkas .vtt harus diawali baris WEBVTT." };
  }
  if (lower.endsWith(".srt")) {
    if (!/\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}/.test(text)) {
      return { error: "Berkas .srt tidak berisi baris waktu (00:00:01,000 --> 00:00:04,000)." };
    }
    return { vtt: srtToVtt(text) };
  }
  return { error: "Subtitle harus berformat .vtt atau .srt." };
}

/**
 * Pemeriksaan server atas payload modul (browser tidak dipercaya). Mengembalikan
 * pesan kesalahan pertama, atau null. Draf boleh belum lengkap; kiriman tidak.
 */
export function videoInteractivePayloadError(payload: Record<string, unknown>, submit: boolean): string | null {
  const meta = (payload.metadata as Record<string, unknown>) ?? {};
  const vi = meta.video_interactive as Record<string, unknown> | undefined;
  const cps = meta.video_checkpoints;
  if (vi === undefined || vi === null) {
    return Array.isArray(cps) && cps.length > 0 ? "Kuis sela video membutuhkan video yang diunggah ke BARUNA." : null;
  }
  if (typeof vi !== "object" || Array.isArray(vi)) return "Pengaturan video interaktif tidak valid.";
  const path = typeof vi.video_path === "string" ? vi.video_path.trim() : "";
  const youtube = youtubeIdFromKey(path);
  if (!path || (!youtube && /^https?:\/\/|^youtube:/i.test(path))) {
    return "Video interaktif harus berupa berkas yang diunggah ke BARUNA atau tautan video YouTube.";
  }
  const attached = Array.isArray(meta.attached_resources) ? (meta.attached_resources as Array<Record<string, unknown>>) : [];
  if (!youtube && !attached.some((a) => a && a.path === path)) return "Berkas video interaktif tidak ada di daftar lampiran modul.";
  const duration = Number(vi.duration_seconds);
  if (submit && (!Number.isFinite(duration) || duration <= 0 || duration > MAX_VIDEO_SECONDS)) {
    return "Durasi video tidak terbaca. Pilih ulang berkas video.";
  }
  if (vi.on_wrong !== "rewind" && vi.on_wrong !== "retry") return "Aturan jawaban salah tidak valid.";
  const subs = Array.isArray(vi.subtitles) ? (vi.subtitles as Array<Record<string, unknown>>) : [];
  if (youtube && subs.length > 0) return "Video YouTube memakai subtitle bawaan YouTube; hapus subtitle unggahan.";
  if (subs.length > MAX_SUBTITLES) return `Paling banyak ${MAX_SUBTITLES} subtitle.`;
  for (const s of subs) {
    if (!s || typeof s.path !== "string" || !s.path || /^https?:\/\//i.test(s.path)) return "Berkas subtitle belum terunggah.";
    if (typeof s.lang !== "string" || !isLanguageCode(s.lang)) return "Kode bahasa subtitle tidak valid (contoh: en, id).";
    if (typeof s.label !== "string" || !s.label.trim()) return "Nama bahasa subtitle wajib diisi.";
  }
  if (new Set(subs.map((s) => s.lang)).size !== subs.length) return "Satu bahasa hanya boleh satu subtitle.";
  if (cps !== undefined && !Array.isArray(cps)) return "Daftar kuis sela tidak valid.";
  const list = (Array.isArray(cps) ? cps : []).map(toCheckpointDraft);
  if (!submit) return list.length > MAX_CHECKPOINTS ? `Paling banyak ${MAX_CHECKPOINTS} titik kuis.` : null;
  const errors = videoCheckpointErrors(list, duration, true);
  const first = Object.values(errors)[0];
  return first ? `Kuis sela video: ${first}` : null;
}

// ------------------------------------------------------------ perilaku pemutar

/** Titik kuis pertama yang belum lulus. */
export function nextGate(state: VideoSessionState): { id: string; at: number } | null {
  const pending = (state.checkpoints ?? []).filter((c) => !c.passed).sort((a, b) => a.at - b.at);
  return pending[0] ? { id: pending[0].id, at: pending[0].at } : null;
}

/** Pemutar harus berhenti dan menampilkan soal? */
export function reachedGate(currentTime: number, gate: { at: number } | null): boolean {
  return Boolean(gate) && currentTime >= (gate as { at: number }).at - GATE_EARLY_SECONDS;
}

/**
 * Batas maju di pemutar: posisi terjauh yang sudah ditonton (lokal atau server),
 * tidak melewati titik kuis yang belum dijawab.
 */
export function seekLimit(furthest: number, localWatched: number, gate: { at: number } | null): number {
  const limit = Math.max(furthest, localWatched);
  return gate ? Math.min(limit, gate.at) : limit;
}

/** Ke mana pemutar boleh berpindah bila peserta menggeser ke `target`. */
export function clampSeek(target: number, limit: number): number {
  if (!Number.isFinite(target) || target < 0) return 0;
  return Math.min(target, limit);
}

/** Persentase progres untuk tampilan. */
export function watchedPercent(furthest: number, duration: number): number {
  if (!(duration > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((furthest / duration) * 100)));
}

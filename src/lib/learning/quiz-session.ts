// ============================================================================
// Sesi kuis akhir modul (migrasi 20261209010000) - bagian yang dipakai browser dan
// server. Tanpa impor, jadi bisa diuji langsung dengan Node (test:quiz-session).
// ----------------------------------------------------------------------------
// Aturan yang mengikat ada di database (module_quiz_session_*): tenggat dihitung
// dari jam server, jawaban sesudah tenggat ditolak. Browser hanya menampilkan
// sisa waktu dengan mengoreksi selisih jamnya terhadap jam server.
// ============================================================================

/** Batas waktu kuis yang boleh diisi trainer (menit). Sama dengan aturan database. */
export const QUIZ_TIME_LIMIT_MAX_MINUTES = 300;

/** Batas waktu dari assessment_approach.time_limit_minutes; null = tanpa batas. */
export function parseQuizTimeLimit(raw: unknown): number | null {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= QUIZ_TIME_LIMIT_MAX_MINUTES ? n : null;
}

/** Pesan validasi isian trainer (0 atau kosong = tanpa batas). */
export function quizTimeLimitError(value: unknown, isId: boolean): string | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > QUIZ_TIME_LIMIT_MAX_MINUTES) {
    return isId
      ? `Batas waktu 0–${QUIZ_TIME_LIMIT_MAX_MINUTES} menit (bilangan bulat; 0 = tanpa batas).`
      : `Time limit must be 0–${QUIZ_TIME_LIMIT_MAX_MINUTES} minutes (whole number; 0 = no limit).`;
  }
  return undefined;
}

/** Batas percobaan yang boleh diisi trainer. Sama dengan aturan database (20261209020000). */
export const QUIZ_MAX_ATTEMPTS_LIMIT = 10;

/** Batas percobaan dari assessment_approach.max_attempts; null = tanpa batas. */
export function parseQuizMaxAttempts(raw: unknown): number | null {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!/^\d{1,2}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= QUIZ_MAX_ATTEMPTS_LIMIT ? n : null;
}

/** Pesan validasi isian trainer (0 atau kosong = tanpa batas). */
export function quizMaxAttemptsError(value: unknown, isId: boolean): string | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > QUIZ_MAX_ATTEMPTS_LIMIT) {
    return isId
      ? `Batas percobaan 0–${QUIZ_MAX_ATTEMPTS_LIMIT} (0 = tanpa batas).`
      : `Attempt limit must be 0–${QUIZ_MAX_ATTEMPTS_LIMIT} (0 = no limit).`;
  }
  return undefined;
}

/** Pembahasan (kunci jawaban) setelah lulus; bawaan ditampilkan, kecuali trainer mematikannya. */
export function parseShowReview(raw: unknown): boolean {
  return raw !== false && raw !== "false";
}

export type QuizSessionState = {
  id: string;
  questionCount: number;
  timeLimitMinutes: number | null;
  startedAt: string;
  deadlineAt: string | null;
  serverNow: string;
  /** Posisi soal tampil (string) -> pilihan tampil yang dipilih. */
  answers: Record<string, number>;
  currentIndex: number;
};

/** Membaca jsonb dari module_quiz_session_get/open; null bila kosong atau rusak. */
export function normalizeQuizSession(raw: unknown): QuizSessionState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.serverNow !== "string" || typeof r.startedAt !== "string") return null;
  const count = Number(r.questionCount);
  if (!Number.isInteger(count) || count < 1) return null;
  const answers: Record<string, number> = {};
  if (r.answers && typeof r.answers === "object") {
    for (const [k, v] of Object.entries(r.answers as Record<string, unknown>)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && idx < count && Number.isInteger(v) && (v as number) >= 0) {
        answers[String(idx)] = v as number;
      }
    }
  }
  const current = Number(r.currentIndex);
  return {
    id: r.id,
    questionCount: count,
    timeLimitMinutes: parseQuizTimeLimit(r.timeLimitMinutes),
    startedAt: r.startedAt,
    deadlineAt: typeof r.deadlineAt === "string" ? r.deadlineAt : null,
    serverNow: r.serverNow,
    answers,
    currentIndex: Number.isInteger(current) ? Math.min(Math.max(current, 0), count - 1) : 0,
  };
}

/** Jadwal buka-tutup kuis dari Admin/Operator (migrasi 20261209030000). */
export type QuizSchedule = { opensAt: string | null; closesAt: string | null };

export type QuizStatus = {
  attemptsUsed: number;
  /** null = tanpa batas. */
  maxAttempts: number | null;
  passed: boolean;
  /** null = tanpa jadwal (kuis bisa dimulai kapan saja). */
  schedule: QuizSchedule | null;
  /** Jam server saat status dibaca (untuk hitung mundur jadwal). */
  serverNow: string | null;
  /** Sesi yang bisa dilanjutkan; null bila belum mulai atau kesempatan habis. */
  session: QuizSessionState | null;
  /** Nilai peserta sendiri dari percobaan yang tercatat server; null bila belum ada. */
  scores?: QuizOwnScores | null;
};

export type QuizOwnScores = { last: number; best: number; passingAttempt: boolean };

const isoOrNull = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

export function normalizeQuizSchedule(raw: unknown): QuizSchedule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const s = { opensAt: isoOrNull(r.opensAt), closesAt: isoOrNull(r.closesAt) };
  return s.opensAt || s.closesAt ? s : null;
}

/** Membaca jsonb dari module_quiz_status. */
export function normalizeQuizStatus(raw: unknown): QuizStatus {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const used = Number(r.attemptsUsed);
  return {
    attemptsUsed: Number.isInteger(used) && used >= 0 ? used : 0,
    maxAttempts: parseQuizMaxAttempts(r.maxAttempts),
    passed: r.passed === true,
    schedule: normalizeQuizSchedule(r.schedule),
    serverNow: isoOrNull(r.serverNow),
    session: normalizeQuizSession(r.session),
  };
}

/** Posisi saat ini terhadap jadwal (memakai jam server: clientNow - skew). */
export function scheduleState(schedule: QuizSchedule | null, serverNowMs: number): "none" | "before" | "open" | "closed" {
  if (!schedule) return "none";
  if (schedule.opensAt && serverNowMs < Date.parse(schedule.opensAt)) return "before";
  if (schedule.closesAt && serverNowMs >= Date.parse(schedule.closesAt)) return "closed";
  return "open";
}

/** Isian <input type="datetime-local"> dibaca sebagai WIB: "2026-12-10T09:00" -> ISO +07:00. */
export function wibInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const iso = `${value}:00+07:00`;
  return Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString() : null;
}

/** ISO -> isian datetime-local dalam WIB (kebalikan wibInputToIso). */
export function isoToWibInput(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t + 7 * 3600_000).toISOString().slice(0, 16);
}

const WIB_LABEL = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});
/** "Kam, 10 Des 2026 09.00 WIB". */
export function formatWib(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isFinite(t) ? `${WIB_LABEL.format(new Date(t)).replace(",", "")} WIB` : "";
}

/** Kesempatan tersisa; null = tanpa batas. */
export function attemptsLeft(status: Pick<QuizStatus, "attemptsUsed" | "maxAttempts">): number | null {
  return status.maxAttempts === null ? null : Math.max(0, status.maxAttempts - status.attemptsUsed);
}

/**
 * Selisih jam browser terhadap jam server (ms), diukur saat jawaban server diterima.
 * Jam laptop peserta yang salah beberapa menit tidak boleh menambah atau memotong waktu.
 */
export function clockSkewMs(serverNowIso: string, receivedAtMs: number): number {
  const server = Date.parse(serverNowIso);
  return Number.isFinite(server) ? receivedAtMs - server : 0;
}

/** Sisa detik sampai tenggat (dibulatkan ke atas, tidak negatif); null = tanpa batas. */
export function remainingSeconds(deadlineIso: string | null, skewMs: number, clientNowMs: number): number | null {
  if (!deadlineIso) return null;
  const deadline = Date.parse(deadlineIso);
  if (!Number.isFinite(deadline)) return null;
  return Math.max(0, Math.ceil((deadline - (clientNowMs - skewMs)) / 1000));
}

/** "mm:ss" (atau "j:mm:ss" bila satu jam atau lebih). */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** Jawaban per posisi tampil, panjang = jumlah soal; null = belum dijawab. */
export function answersToArray(answers: Record<string, number>, count: number): Array<number | null> {
  return Array.from({ length: count }, (_, i) => (Number.isInteger(answers[String(i)]) ? answers[String(i)] : null));
}

/**
 * Jawaban yang dinilai server setelah sesi ditutup:
 *   * terlambat lebih dari 60 detik  -> hanya jawaban tersimpan (kiriman browser diabaikan);
 *   * waktu habis                     -> kiriman browser, soal kosong diisi dari yang tersimpan;
 *   * selain itu                      -> kiriman browser apa adanya (semua soal wajib terjawab).
 */
export function answersForGrading(
  sent: Array<number | null>,
  stored: Record<string, number>,
  count: number,
  flags: { timeUp: boolean; late: boolean },
): Array<number | null> {
  const saved = answersToArray(stored, count);
  if (flags.late) return saved;
  const base = Array.from({ length: count }, (_, i) => (Number.isInteger(sent[i]) ? (sent[i] as number) : null));
  return flags.timeUp ? base.map((a, i) => (a === null ? saved[i] : a)) : base;
}

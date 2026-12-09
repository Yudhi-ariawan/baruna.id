// Sesi kuis akhir di ruang belajar: mulai/lanjutkan dari server, simpan tiap jawaban,
// hitung mundur dari tenggat server, dan kirim otomatis saat waktu habis.
// Aturan yang mengikat ada di database (migrasi 20261209010000); di sini hanya tampilan.
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getModuleQuizStatus,
  saveModuleQuizAnswer,
  startModuleQuizSession,
} from "@/lib/learning/quiz-session.functions";
import {
  answersToArray,
  clockSkewMs,
  remainingSeconds,
  type QuizOwnScores,
  type QuizSchedule,
  type QuizSessionState,
} from "@/lib/learning/quiz-session";

export type QuizAttempts = { used: number; max: number | null };

export type SaveStatus = "idle" | "saving" | "saved" | "error";

export type QuizSessionController = {
  /** True while the open session (if any) is being looked up. */
  loading: boolean;
  loadError: string | null;
  session: QuizSessionState | null;
  /** Attempts used and the trainer's limit (null = no limit). */
  attempts: QuizAttempts;
  /** Open/close schedule from the Konsol (null = none). */
  schedule: QuizSchedule | null;
  /** The participant's own recorded scores (null = none yet). */
  scores: QuizOwnScores | null;
  /** Current time on the server clock (browser clock corrected), ms. */
  serverNowMs: number;
  answers: Array<number | null>;
  current: number;
  /** Seconds left; null = no time limit or no session. */
  secondsLeft: number | null;
  saveStatus: SaveStatus;
  starting: boolean;
  start: () => Promise<void>;
  choose: (index: number, choice: number) => void;
  goTo: (index: number) => void;
  /** Forget the local session after it was submitted. */
  reset: () => void;
  reload: () => void;
};

export function useModuleQuizSession(opts: {
  moduleId: string;
  questionCount: number;
  /** False while the quiz must not start (no official quiz, video not finished, already passed). */
  enabled: boolean;
  onTimeUp: (answers: Array<number | null>) => void;
  onError: (message: string) => void;
}): QuizSessionController {
  const { moduleId, questionCount, enabled } = opts;
  const getFn = useServerFn(getModuleQuizStatus);
  const startFn = useServerFn(startModuleQuizSession);
  const saveFn = useServerFn(saveModuleQuizAnswer);

  const [loading, setLoading] = useState(enabled);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [session, setSession] = useState<QuizSessionState | null>(null);
  const [attempts, setAttempts] = useState<QuizAttempts>({ used: 0, max: null });
  const [schedule, setSchedule] = useState<QuizSchedule | null>(null);
  const [scores, setScores] = useState<QuizOwnScores | null>(null);
  const [answers, setAnswers] = useState<Array<number | null>>(() => Array(questionCount).fill(null));
  const [current, setCurrent] = useState(0);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [starting, setStarting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Latest values for callbacks that outlive a render (timer, save queue).
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const handlers = useRef({ onTimeUp: opts.onTimeUp, onError: opts.onError });
  handlers.current = { onTimeUp: opts.onTimeUp, onError: opts.onError };
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timeUpFired = useRef(false);

  const adopt = useCallback(
    (s: QuizSessionState | null, receivedAt: number) => {
      setSession(s);
      timeUpFired.current = false;
      if (!s) return;
      setSkew(clockSkewMs(s.serverNow, receivedAt));
      setAnswers(answersToArray(s.answers, questionCount));
      setCurrent(Math.min(s.currentIndex, questionCount - 1));
      setSaveStatus(Object.keys(s.answers).length ? "saved" : "idle");
    },
    [questionCount],
  );

  // Attempts left and an open session to resume (after reload / on another device).
  // Never starts the clock.
  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    getFn({ data: { moduleId } })
      .then((status) => {
        if (cancelled) return;
        setAttempts({ used: status.attemptsUsed, max: status.maxAttempts });
        setSchedule(status.schedule);
        setScores(status.scores ?? null);
        if (status.serverNow) setSkew(clockSkewMs(status.serverNow, Date.now()));
        const s = status.session;
        adopt(s && s.questionCount === questionCount ? s : null, Date.now());
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Gagal memuat sesi kuis.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, moduleId, questionCount, getFn, adopt, reloadKey]);

  // One tick per second while a timed session is open, or for the schedule countdown.
  const timed = Boolean(session?.deadlineAt) || Boolean(schedule);
  useEffect(() => {
    if (!timed) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timed]);

  const secondsLeft = session ? remainingSeconds(session.deadlineAt, skew, now) : null;

  /** A newer deadline from the server (the admin added time, or moved the closing time). */
  const applyDeadline = useCallback((sessionId: string, deadlineAt: string | null, serverNow: string | null | undefined) => {
    if (serverNow) setSkew(clockSkewMs(serverNow, Date.now()));
    setSession((cur) => (cur && cur.id === sessionId && cur.deadlineAt !== deadlineAt ? { ...cur, deadlineAt } : cur));
  }, []);

  // The admin may add time during the test (migration 20261209040000): read the deadline
  // again every 30 s, so every screen follows without a reload.
  const sessionId = session?.id ?? null;
  useEffect(() => {
    if (!sessionId) return;
    const id = window.setInterval(() => {
      getFn({ data: { moduleId } })
        .then((status) => {
          const s = status.session;
          if (s && s.id === sessionId) applyDeadline(sessionId, s.deadlineAt, s.serverNow);
        })
        .catch(() => undefined);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [sessionId, moduleId, getFn, applyDeadline]);

  // Time looks up: ask the server first (time may have just been added), then submit.
  useEffect(() => {
    if (secondsLeft === 0 && session && !timeUpFired.current) {
      timeUpFired.current = true;
      const id = session.id;
      getFn({ data: { moduleId } })
        .then((status) => {
          const s = status.session;
          const left = s ? remainingSeconds(s.deadlineAt, s.serverNow ? clockSkewMs(s.serverNow, Date.now()) : 0, Date.now()) : null;
          // Still running on the server: more time, or no deadline any more (schedule removed).
          if (s && s.id === id && (s.deadlineAt === null || (left !== null && left > 5))) {
            applyDeadline(id, s.deadlineAt, s.serverNow);
            timeUpFired.current = false;
            return;
          }
          handlers.current.onTimeUp(answersRef.current);
        })
        .catch(() => handlers.current.onTimeUp(answersRef.current));
    }
  }, [secondsLeft, session, getFn, moduleId, applyDeadline]);

  /**
   * Saves run one after another so the server sees them in the order they were made.
   * A save only sets one question's answer, so it is safe to repeat: a short Wi-Fi drop
   * is retried (3 tries) instead of leaving the server copy behind the screen.
   */
  const enqueueSave = useCallback(
    (index: number | null, choice: number | null, currentIndex: number) => {
      setSaveStatus("saving");
      const payload = { moduleId, index, choice, currentIndex };
      const saveWithRetry = async () => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await saveFn({ data: payload });
          } catch (err) {
            if (attempt >= 2) throw err;
            await new Promise((r) => window.setTimeout(r, 1500 * (attempt + 1)));
          }
        }
      };
      queue.current = queue.current
        .catch(() => undefined)
        .then(saveWithRetry)
        .then((res) => {
          const sid = sessionRef.current?.id;
          if (sid && res.deadlineAt !== undefined) applyDeadline(sid, res.deadlineAt, res.serverNow);
          if (res.saved) {
            setSaveStatus("saved");
          } else if (res.reason === "time_up" && !timeUpFired.current) {
            timeUpFired.current = true;
            handlers.current.onTimeUp(answersRef.current);
          } else if (res.reason === "no_session") {
            setSaveStatus("error");
            handlers.current.onError("Sesi kuis sudah berakhir atau dikirim dari tab lain. Muat ulang halaman.");
          }
        })
        .catch(() => setSaveStatus("error"));
    },
    [moduleId, saveFn, applyDeadline],
  );

  const start = useCallback(async () => {
    if (starting) return;
    setStarting(true);
    try {
      const s = await startFn({ data: { moduleId } });
      adopt(s, Date.now());
    } catch (err) {
      handlers.current.onError(err instanceof Error ? err.message : "Gagal memulai kuis.");
    } finally {
      setStarting(false);
    }
  }, [adopt, moduleId, startFn, starting]);

  const choose = useCallback(
    (index: number, choice: number) => {
      if (!session || secondsLeft === 0) return;
      setAnswers((prev) => {
        const next = prev.slice();
        next[index] = choice;
        return next;
      });
      enqueueSave(index, choice, index);
    },
    [enqueueSave, secondsLeft, session],
  );

  const goTo = useCallback(
    (index: number) => {
      if (!session) return;
      const target = Math.min(Math.max(index, 0), questionCount - 1);
      setCurrent(target);
      // Remember the position too, so a reload opens the same question.
      enqueueSave(null, null, target);
    },
    [enqueueSave, questionCount, session],
  );

  const reset = useCallback(() => {
    setSession(null);
    setAnswers(Array(questionCount).fill(null));
    setCurrent(0);
    setSaveStatus("idle");
    timeUpFired.current = false;
  }, [questionCount]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  return {
    loading,
    loadError,
    session,
    attempts,
    schedule,
    scores,
    serverNowMs: now - skew,
    answers,
    current,
    secondsLeft,
    saveStatus,
    starting,
    start,
    choose,
    goTo,
    reset,
    reload,
  };
}

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, CloudOff, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import {
  answerInteractiveVideoCheckpoint,
  getInteractiveVideoQuestion,
  getInteractiveVideoSession,
  reportInteractiveVideoProgress,
  type InteractiveVideoQuestion,
  type InteractiveVideoSession,
} from "@/lib/learning/interactive-video.functions";
import {
  RESYNC_TOLERANCE_SECONDS,
  VIDEO_ANSWER_TIMEOUT_MS,
  VIDEO_BEAT_TIMEOUT_MS,
  VIDEO_ERROR_TEXT,
  VIDEO_HEARTBEAT_MS,
  VIDEO_QUESTION_TIMEOUT_MS,
  VIDEO_TIMEOUT_TEXT,
  withTimeout,
  clampSeek,
  formatClock,
  isReloadVideoError,
  nextGate,
  reachedGate,
  seekLimit,
  watchedPercent,
  type VideoSessionState,
} from "@/lib/learning/interactive-video";
import { CheckpointQuestion, clearCheckpointDrafts, type CheckpointResult, type QuestionFeedback } from "./CheckpointQuestion";
import { CheckpointCountdown, CheckpointList } from "./CheckpointList";
import { VideoControls } from "./VideoControls";
import { useVideoSubtitles } from "./useVideoSubtitles";
import { YouTubeSurface } from "./YouTubeSurface";
import { useCopyGuard } from "../module-quiz/useCopyGuard";
import { barunaToast } from "@/lib/downloads";
import { youtubeErrorText, type MediaEvents, type MediaLike } from "./youtube-media";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Video modul yang tidak bisa dipercepat atau dilompati, dengan kuis sela yang
 * harus dijawab benar. Progres (posisi dan kuis yang lulus) disimpan di server;
 * server pula yang memutuskan berapa jauh tontonan diakui. Modul tanpa video
 * interaktif menampilkan `fallback` (pemutar lama).
 */
export function InteractiveVideoPlayer({
  moduleId,
  fallback,
  onStatus,
}: {
  moduleId: string;
  fallback: ReactNode;
  onStatus?: (status: { enabled: boolean; completed: boolean }) => void;
}) {
  const { language } = useLanguage();
  const isId = language === "id";
  const T = (id: string, en: string) => (isId ? id : en);

  const startFn = useServerFn(getInteractiveVideoSession);
  const beatFn = useServerFn(reportInteractiveVideoProgress);
  const questionFn = useServerFn(getInteractiveVideoQuestion);
  const answerFn = useServerFn(answerInteractiveVideoCheckpoint);

  const [session, setSession] = useState<InteractiveVideoSession | null>(null);
  const [server, setServer] = useState<VideoSessionState>({ enabled: false });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [activeSubtitle, setActiveSubtitle] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const [gateOpen, setGateOpen] = useState(false);
  const [question, setQuestion] = useState<InteractiveVideoQuestion | null>(null);
  const [questionLoading, setQuestionLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<QuestionFeedback>(null);
  const [result, setResult] = useState<CheckpointResult>(null);

  // The media: the <video> element, or YouTubeMedia (YouTube IFrame API, CATATAN 2dt).
  const mediaRef = useRef<MediaLike | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const [ytStarted, setYtStarted] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const serverRef = useRef<VideoSessionState>({ enabled: false });
  const localWatchedRef = useRef(0);
  const lastTimeRef = useRef(0);
  const gateOpenRef = useRef(false);
  const resumedRef = useRef(false);
  const beatChain = useRef<Promise<void>>(Promise.resolve());
  const lastPosRef = useRef(0);
  const lastMediaErrorAt = useRef(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;

  const subtitles = useVideoSubtitles(session?.subtitles);

  const applyState = useCallback((s: VideoSessionState) => {
    serverRef.current = { ...serverRef.current, ...s };
    setServer(serverRef.current);
    try {
      onStatusRef.current?.({ enabled: true, completed: Boolean(serverRef.current.completed) });
    } catch {
      // A parent bookkeeping error must never stop the player or look like "offline".
    }
  }, []);

  // ------------------------------------------------------------ session start
  useEffect(() => {
    let cancelled = false;
    setSession(null);
    setLoadError(null);
    setFatal(null);
    resumedRef.current = false;
    startFn({ data: { moduleId } })
      .then((s) => {
        if (cancelled) return;
        setSession(s);
        if (!s.enabled) {
          try {
            onStatusRef.current?.({ enabled: false, completed: false });
          } catch {
            /* see applyState */
          }
          return;
        }
        localWatchedRef.current = s.furthest ?? 0;
        applyState(s);
      })
      .catch((e) => !cancelled && setLoadError(errText(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleId, reloadKey]);

  const limitNow = () => {
    const st = serverRef.current;
    if (st.completed) return st.duration ?? Infinity;
    return seekLimit(st.furthest ?? 0, localWatchedRef.current, nextGate(st));
  };

  // ------------------------------------------------------------ heartbeat
  const sendBeat = useCallback(
    (position: number) => {
      const key = serverRef.current.videoKey;
      if (!key) return beatChain.current;
      beatChain.current = beatChain.current.then(async () => {
        try {
          // Time-limited: a hanging report must not hold the next ones (CATATAN 2dx).
          const s = await withTimeout(
            beatFn({ data: { moduleId, videoKey: key, position: Math.max(0, position) } }),
            VIDEO_BEAT_TIMEOUT_MS,
            T(VIDEO_TIMEOUT_TEXT.id, VIDEO_TIMEOUT_TEXT.en),
          );
          setOffline(false);
          applyState(s);
          const v = mediaRef.current;
          const furthest = s.furthest ?? 0;
          if (v && !s.completed && !gateOpenRef.current && v.currentTime > furthest + RESYNC_TOLERANCE_SECONDS) {
            v.currentTime = furthest;
            localWatchedRef.current = furthest;
            setNotice(
              T(
                `Sebagian tontonan belum tercatat server (koneksi sempat terputus). Video kembali ke ${formatClock(furthest)}, posisi terakhir yang tercatat.`,
                `Part of your viewing was not recorded (connection lost). The video returned to ${formatClock(furthest)}, the last recorded position.`,
              ),
            );
          }
        } catch (e) {
          const msg = errText(e);
          if (isReloadVideoError(msg)) {
            mediaRef.current?.pause();
            setFatal(msg);
          } else {
            setOffline(true);
          }
        }
      });
      return beatChain.current;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [moduleId, beatFn, applyState, isId],
  );

  // Leaving Tab 1 (or the page) unmounts the player: send the last position first.
  useEffect(
    () => () => {
      const key = serverRef.current.videoKey;
      if (key && lastPosRef.current > 0 && !serverRef.current.completed) {
        void beatFn({ data: { moduleId, videoKey: key, position: lastPosRef.current } }).catch(() => undefined);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [moduleId],
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      const v = mediaRef.current;
      if (v && !v.paused && !v.ended) void sendBeat(v.currentTime);
    }, VIDEO_HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [sendBeat]);

  // Leaving the page pauses the video (the time away is not counted as watching).
  useEffect(() => {
    const onHide = () => {
      const v = mediaRef.current;
      if (document.visibilityState === "hidden" && v && !v.paused) {
        v.pause();
        setNotice(T("Video dijeda karena Anda meninggalkan halaman ini.", "The video was paused because you left this page."));
      }
    };
    document.addEventListener("visibilitychange", onHide);
    const onFs = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      document.removeEventListener("fullscreenchange", onFs);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isId]);

  // ------------------------------------------------------------ checkpoints
  const loadQuestion = async (checkpointId: string, canWait = true): Promise<void> => {
    const key = serverRef.current.videoKey;
    if (!key) return;
    setQuestionLoading(true);
    try {
      const q = await withTimeout(
        questionFn({ data: { moduleId, videoKey: key, checkpointId } }),
        VIDEO_QUESTION_TIMEOUT_MS,
        T(VIDEO_TIMEOUT_TEXT.id, VIDEO_TIMEOUT_TEXT.en),
      );
      if (q.passed) {
        // Answered on another device: refresh the state and continue.
        await sendBeat(mediaRef.current?.currentTime ?? q.at);
        closeGate(true);
        return;
      }
      setQuestion(q);
    } catch (e) {
      const msg = errText(e);
      if (msg.includes(VIDEO_ERROR_TEXT.notReached)) {
        const back = serverRef.current.furthest ?? 0;
        const gateAt = serverRef.current.checkpoints?.find((c) => c.id === checkpointId)?.at;
        const gap = gateAt !== undefined ? gateAt - back : Infinity;
        if (canWait && gateAt !== undefined && gap > 0 && gap <= RESYNC_TOLERANCE_SECONDS) {
          // A report slowed by busy Wi-Fi reached the server late, so it credited a few
          // seconds less than was watched. The server credits real time, so waiting out
          // the gap counts the same as watching it again, without the jump back
          // (30-viewer simulation 10 Des, CATATAN 2du).
          setNotice(T("Menyelaraskan posisi tonton dengan server, tunggu sebentar…", "Syncing your viewing position with the server, one moment…"));
          await new Promise((r) => window.setTimeout(r, (gap + 1.5) * 1000));
          if (!gateOpenRef.current) return;
          await sendBeat(gateAt);
          setNotice(null);
          return loadQuestion(checkpointId, false);
        }
        closeGate(false);
        if (mediaRef.current) mediaRef.current.currentTime = back;
        localWatchedRef.current = back;
        setNotice(
          T(
            `${msg} Video kembali ke ${formatClock(back)}; lanjutkan menonton sampai titik kuis.`,
            `The server has not recorded you reaching this checkpoint. The video returned to ${formatClock(back)}.`,
          ),
        );
      } else if (isReloadVideoError(msg)) {
        setFatal(msg);
      } else {
        setFeedback({ kind: "error", text: msg });
      }
    } finally {
      setQuestionLoading(false);
    }
  };

  const openGate = async (gate: { id: string; at: number }) => {
    const v = mediaRef.current;
    gateOpenRef.current = true;
    setGateOpen(true);
    setQuestion(null);
    setFeedback(null);
    setResult(null);
    setQuestionLoading(true);
    if (v) {
      v.pause();
      if (v.currentTime > gate.at) v.currentTime = gate.at;
      const iosVideo = htmlVideoRef.current as
        | (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean; webkitExitFullscreen?: () => void })
        | null;
      if (iosVideo?.webkitDisplayingFullscreen) iosVideo.webkitExitFullscreen?.();
    }
    await sendBeat(gate.at); // the server must have credited the gate before it hands out the question
    await loadQuestion(gate.id);
  };

  function closeGate(resume: boolean) {
    gateOpenRef.current = false;
    setGateOpen(false);
    setResult(null);
    setQuestion(null);
    setFeedback(null);
    if (resume) void mediaRef.current?.play().catch(() => undefined);
  }

  const submitAnswer = async (choices: number[]) => {
    const key = serverRef.current.videoKey;
    if (!question || !key || submitting) return;
    setSubmitting(true);
    try {
      const r = await withTimeout(
        answerFn({ data: { moduleId, videoKey: key, checkpointId: question.checkpointId, attempt: question.attempt, choices } }),
        VIDEO_ANSWER_TIMEOUT_MS,
        T(VIDEO_TIMEOUT_TEXT.id, VIDEO_TIMEOUT_TEXT.en),
      );
      applyState(r.state);
      // How many were wrong, never which one (that would hand out the keys).
      const wrongText =
        r.total > 1
          ? T(`${r.wrongCount} dari ${r.total} jawaban belum tepat.`, `${r.wrongCount} of ${r.total} answers are not correct.`)
          : T("Jawaban belum tepat.", "Not quite.");
      if (r.correct) {
        clearCheckpointDrafts(moduleId, question.checkpointId);
        setFeedback({
          kind: "correct",
          text: r.total > 1 ? T(`Semua ${r.total} jawaban benar! Video dilanjutkan.`, `All ${r.total} answers correct! The video continues.`) : T("Benar! Video dilanjutkan.", "Correct! The video continues."),
        });
        window.setTimeout(() => closeGate(true), 900);
      } else {
        // Show the score on the question card (a notice above the video went unseen,
        // manual test 3 Des); the rewind or the reshuffle happens when the participant
        // presses the button. The server has already recorded the attempt.
        setResult({
          correct: r.total - r.wrongCount,
          total: r.total,
          rewindTo: r.rewindTo !== null && r.rewindTo !== undefined ? Number(r.rewindTo) : null,
        });
        setNotice(wrongText);
      }
    } catch (e) {
      const msg = errText(e);
      if (msg.includes(VIDEO_ERROR_TEXT.stale)) {
        await loadQuestion(question.checkpointId);
        setFeedback({ kind: "error", text: msg });
      } else if (isReloadVideoError(msg)) {
        setFatal(msg);
      } else {
        setFeedback({ kind: "error", text: msg });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ------------------------------------------------------------ video events
  const onLoadedMetadata = () => {
    const v = mediaRef.current;
    if (!v || resumedRef.current) return;
    resumedRef.current = true;
    const st = serverRef.current;
    const start = st.completed ? 0 : Math.min(st.resumeAt ?? 0, limitNow());
    if (start > 1) {
      v.currentTime = start;
      setNotice(T(`Melanjutkan dari ${formatClock(start)} (tersimpan di server).`, `Resuming from ${formatClock(start)} (saved on the server).`));
    }
    lastTimeRef.current = start;
  };

  const onTimeUpdate = () => {
    const v = mediaRef.current;
    if (!v) return;
    const t = v.currentTime;
    setCurrent(t);
    lastPosRef.current = t;
    const st = serverRef.current;
    if (!st.completed) {
      const gate = nextGate(st);
      if (gate && reachedGate(t, gate) && !gateOpenRef.current) {
        void openGate(gate);
        return;
      }
      // Normal playback (small steps) extends what was watched; seeks do not.
      if (!v.seeking && t >= lastTimeRef.current && t - lastTimeRef.current < 1.5) {
        localWatchedRef.current = Math.max(localWatchedRef.current, Math.min(t, gate ? gate.at : t));
      }
    }
    lastTimeRef.current = t;
  };

  const onSeeking = () => {
    const v = mediaRef.current;
    if (!v || serverRef.current.completed) return;
    const limit = limitNow();
    if (v.currentTime > limit + 0.5) {
      v.currentTime = limit;
      setNotice(T("Bagian yang belum ditonton tidak bisa dilompati.", "You cannot skip ahead to a part you have not watched."));
    }
  };

  const onRateChange = () => {
    const v = mediaRef.current;
    if (v && (v.playbackRate !== 1 || v.defaultPlaybackRate !== 1)) {
      v.playbackRate = 1;
      v.defaultPlaybackRate = 1;
      setNotice(T("Kecepatan video dikunci 1x.", "Playback speed is locked at 1x."));
    }
  };

  /**
   * The signed video link lives 4 hours; a page left open longer (or a dropped
   * connection) makes the browser fail on the next range request. Fetch a fresh
   * session once (it resumes from the server position); a second failure within a
   * minute is shown, e.g. a format this browser cannot play.
   */
  const onMediaError = () => {
    const now = Date.now();
    if (now - lastMediaErrorAt.current > 60_000) {
      lastMediaErrorAt.current = now;
      const pos = lastPosRef.current;
      if (pos > 0 && serverRef.current.videoKey) void sendBeat(pos);
      setNotice(T("Sambungan video diperbarui; melanjutkan dari posisi terakhir yang tersimpan.", "Video connection refreshed; resuming from the last saved position."));
      setReloadKey((k) => k + 1);
      return;
    }
    setMediaError(
      T(
        "Video tidak dapat diputar di browser ini (koneksi terputus atau format tidak didukung). Coba muat ulang halaman, atau gunakan Chrome/Edge/Safari terbaru.",
        "The video cannot be played in this browser (connection lost or unsupported format). Reload the page or use a recent Chrome/Edge/Safari.",
      ),
    );
  };

  const onPlayEvent = () => {
    if (gateOpenRef.current) mediaRef.current?.pause();
    else {
      setPlaying(true);
      setYtStarted(true);
    }
  };
  const onPauseEvent = () => {
    setPlaying(false);
    if (mediaRef.current && !gateOpenRef.current) void sendBeat(mediaRef.current.currentTime);
  };
  const onEndedEvent = () => {
    setPlaying(false);
    void sendBeat(serverRef.current.duration ?? 0);
  };

  // YouTube calls these through YouTubeMedia; a ref keeps the latest handlers.
  const mediaEvents = useRef<MediaEvents | null>(null);
  mediaEvents.current = {
    onLoadedMetadata,
    onTimeUpdate,
    onSeeking,
    onPlay: onPlayEvent,
    onPause: onPauseEvent,
    onEnded: onEndedEvent,
    onRateChange,
    onVolumeChange: () => setMuted(Boolean(mediaRef.current?.muted)),
    onError: (code) => {
      mediaRef.current?.pause();
      setMediaError(youtubeErrorText(code, isId));
    },
  };

  // Checkpoint questions cannot be copied, cut, dragged or printed while shown (same guard
  // as the final quiz; manual test on the office laptop 10 Des).
  const onCopyBlocked = useCallback(
    () => barunaToast(T("Soal kuis sela tidak dapat disalin.", "Checkpoint questions cannot be copied.")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isId],
  );
  useCopyGuard(containerRef, gateOpen, onCopyBlocked);

  const togglePlay = () => {
    const v = mediaRef.current;
    if (!v || gateOpenRef.current) return;
    if (v.paused) {
      setNotice(null);
      void v.play().catch(() => undefined);
      // iPhone/iPad: Safari may refuse the very first YouTube play started from outside the
      // video (BARUNA's button). Tapping the video itself once starts it.
      if (session?.youtubeId && !ytStarted) {
        window.setTimeout(() => {
          if (mediaRef.current?.paused && !gateOpenRef.current) {
            setNotice(T("Ketuk gambar video sekali untuk mulai memutar (diperlukan di sebagian iPhone/iPad).", "Tap the video picture once to start playback (needed on some iPhones/iPads)."));
          }
        }, 2000);
      }
    } else v.pause();
  };

  const seekTo = (target: number) => {
    const v = mediaRef.current;
    if (!v || gateOpenRef.current) return;
    const limit = limitNow();
    if (target > limit + 0.5) {
      setNotice(T("Bagian yang belum ditonton tidak bisa dilompati.", "You cannot skip ahead to a part you have not watched."));
    }
    v.currentTime = clampSeek(target, limit);
    lastTimeRef.current = v.currentTime;
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    const v = htmlVideoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    // iPhone has no fullscreen for a page element, only for a <video> (not YouTube).
    const noFullscreen = () =>
      setNotice(T("Layar penuh tidak tersedia untuk video ini di perangkat ini. Putar HP ke posisi mendatar untuk tampilan lebih besar.", "Fullscreen is not available for this video on this device. Turn the phone sideways for a larger view."));
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (el?.requestFullscreen) await el.requestFullscreen();
      else if (v?.webkitEnterFullscreen) v.webkitEnterFullscreen();
      else noFullscreen();
    } catch {
      if (v?.webkitEnterFullscreen) v.webkitEnterFullscreen();
      else noFullscreen();
    }
  };

  useEffect(() => {
    const v = htmlVideoRef.current;
    if (!v) return;
    for (const track of Array.from(v.textTracks)) {
      track.mode = track.language === activeSubtitle ? "showing" : "disabled";
    }
  }, [activeSubtitle, subtitles]);

  // ------------------------------------------------------------ render
  if (loadError) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
        <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> {loadError}</p>
        <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-bold">
          <RefreshCw className="h-3.5 w-3.5" /> {T("Coba lagi", "Try again")}
        </button>
      </div>
    );
  }
  if (!session) {
    return (
      <div className="grid aspect-video w-full place-items-center rounded-xl bg-slate-950 text-slate-300">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }
  if (!session.enabled) return <>{fallback}</>;
  if (fatal) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">{fatal}</p>
        <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white">
          <RefreshCw className="h-3.5 w-3.5" /> {T("Muat ulang video", "Reload video")}
        </button>
      </div>
    );
  }
  if (!session.videoUrl && !session.youtubeId) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
        {T("Berkas video tidak dapat dibuka. Hubungi admin BARUNA.", "The video file cannot be opened. Contact the BARUNA admin.")}
      </div>
    );
  }

  const duration = server.duration ?? 0;
  const checkpoints = server.checkpoints ?? [];
  const upcomingGate = server.completed ? null : nextGate(server);
  const limit = server.completed ? duration : seekLimit(server.furthest ?? 0, localWatchedRef.current, upcomingGate);
  // A heads-up a few seconds before the video stops for a checkpoint.
  const secondsToGate = upcomingGate ? upcomingGate.at - current : Infinity;
  const countdown =
    upcomingGate && playing && !gateOpen && secondsToGate > 0 && secondsToGate <= 5
      ? { seconds: Math.ceil(secondsToGate), count: checkpoints.find((c) => c.id === upcomingGate.id)?.questionCount ?? 1 }
      : null;

  return (
    <div className="space-y-3">
      {notice && (
        <p role="status" className="rounded-lg border border-marine/30 bg-marine/5 px-3 py-2 text-xs text-navy">{notice}</p>
      )}
      {mediaError && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{mediaError}</p>
      )}
      <div
        ref={containerRef}
        className={`relative w-full select-none overflow-hidden bg-black print:hidden ${fullscreen ? "flex h-screen flex-col" : "aspect-video rounded-xl"}${
          // The video is paused at a checkpoint: give the question card room on small screens.
          gateOpen && !fullscreen ? " min-h-[26rem]" : ""
        }`}
        onContextMenu={(e) => e.preventDefault()}
      >
        {session.youtubeId ? (
          <>
            <YouTubeSurface
              videoId={session.youtubeId}
              startAt={session.completed ? 0 : Math.min(session.resumeAt ?? 0, session.furthest ?? 0)}
              controls={false}
              events={mediaEvents}
              onMedia={(m) => {
                mediaRef.current = m;
              }}
              className="h-full w-full flex-1"
            />
            {/* After the first Play, clicks go to BARUNA's controls, never to YouTube's own UI or links. */}
            {ytStarted && <div className="absolute inset-0" onClick={togglePlay} aria-hidden />}
          </>
        ) : (
          <video
            ref={(el) => {
              htmlVideoRef.current = el;
              mediaRef.current = el;
            }}
            src={session.videoUrl ?? undefined}
            preload="metadata"
            playsInline
            disablePictureInPicture
            controlsList="nodownload noplaybackrate noremoteplayback"
            className="h-full w-full flex-1 object-contain"
            onClick={togglePlay}
            onLoadedMetadata={onLoadedMetadata}
            onTimeUpdate={onTimeUpdate}
            onSeeking={onSeeking}
            onRateChange={onRateChange}
            onPlay={onPlayEvent}
            onPause={onPauseEvent}
            onEnded={onEndedEvent}
            onVolumeChange={() => setMuted(Boolean(mediaRef.current?.muted))}
            onError={onMediaError}
          >
            {subtitles.map((s) => (
              <track key={s.lang} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label} />
            ))}
          </video>
        )}
        {gateOpen && (
          <CheckpointQuestion
            storageScope={moduleId}
            question={question}
            loading={questionLoading}
            submitting={submitting}
            feedback={feedback}
            isId={isId}
            onSubmit={submitAnswer}
            result={result}
            onAcknowledge={() => {
              const r = result;
              setResult(null);
              if (!r) return;
              if (r.rewindTo !== null) {
                // Rewatch from the previous checkpoint (the server already moved the position back).
                localWatchedRef.current = r.rewindTo;
                closeGate(false);
                if (mediaRef.current) {
                  mediaRef.current.currentTime = r.rewindTo;
                  lastTimeRef.current = r.rewindTo;
                  void mediaRef.current.play().catch(() => undefined);
                }
                setNotice(
                  T(
                    `Menonton ulang dari ${formatClock(r.rewindTo)}. Soal muncul lagi di titik yang sama dengan urutan berbeda.`,
                    `Rewatching from ${formatClock(r.rewindTo)}. The questions return at the same point in a different order.`,
                  ),
                );
              } else {
                setFeedback(null);
                void loadQuestion(question?.checkpointId ?? "");
              }
            }}
            onRetry={() => {
              const gate = nextGate(serverRef.current);
              if (gate) {
                setFeedback(null);
                void sendBeat(gate.at).then(() => loadQuestion(gate.id));
              }
            }}
          />
        )}
        {countdown && <CheckpointCountdown isId={isId} seconds={countdown.seconds} count={countdown.count} />}
        <div className="absolute inset-x-0 bottom-0 z-10">
          <VideoControls
            isId={isId}
            playing={playing}
            current={current}
            duration={duration}
            limit={limit}
            markers={checkpoints}
            muted={muted}
            fullscreen={fullscreen}
            subtitles={subtitles}
            activeSubtitle={activeSubtitle}
            disabled={gateOpen}
            onTogglePlay={togglePlay}
            onSeek={seekTo}
            onBack={() => seekTo(Math.max(0, (mediaRef.current?.currentTime ?? 0) - 10))}
            onToggleMute={() => {
              if (mediaRef.current) mediaRef.current.muted = !mediaRef.current.muted;
            }}
            onToggleFullscreen={toggleFullscreen}
            onSubtitle={setActiveSubtitle}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {server.completed ? (
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> {T("Video selesai ditonton — boleh diulang bagian mana pun.", "Video completed — you may rewatch any part.")}
          </span>
        ) : (
          <span>
            {T("Ditonton", "Watched")}: <strong className="text-navy">{watchedPercent(server.furthest ?? 0, duration)}%</strong>
          </span>
        )}
        {offline && (
          <span className="inline-flex items-center gap-1 text-amber-700">
            <CloudOff className="h-3.5 w-3.5" /> {T("Koneksi terputus — progres dikirim ulang otomatis.", "Offline — progress will be resent automatically.")}
          </span>
        )}
      </div>
      <CheckpointList isId={isId} checkpoints={checkpoints} nextId={upcomingGate?.id ?? null} />
      <p className="flex items-start gap-1.5 rounded-lg bg-muted/40 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-marine" />
        {T(
          "Aturan video ini: kecepatan dikunci 1x, bagian yang belum ditonton tidak bisa dilompati, video berhenti saat Anda meninggalkan halaman, dan kuis sela harus dijawab benar untuk melanjutkan. Progres dan kuis yang sudah benar tersimpan di server, jadi bisa dilanjutkan dari perangkat lain tanpa mengulang. Kuis akhir terbuka setelah video selesai.",
          "Rules: speed is locked at 1x, unwatched parts cannot be skipped, the video pauses when you leave the page, and checkpoint questions must be answered correctly to continue. Progress and correct answers are saved on the server, so you can continue on another device without repeating. The final quiz opens after the video.",
        )}
      </p>
    </div>
  );
}

import { Captions, Lock, Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { formatClock } from "@/lib/learning/interactive-video";

type Marker = { id: string; at: number; passed: boolean; questionCount?: number };

/**
 * Kontrol pemutar sendiri (tanpa kontrol bawaan browser, yang punya menu
 * kecepatan). Penggeser hanya bisa maju sampai batas yang sudah ditonton.
 */
export function VideoControls({
  isId,
  playing,
  current,
  duration,
  limit,
  markers,
  muted,
  fullscreen,
  subtitles,
  activeSubtitle,
  disabled,
  onTogglePlay,
  onSeek,
  onBack,
  onToggleMute,
  onToggleFullscreen,
  onSubtitle,
}: {
  isId: boolean;
  playing: boolean;
  current: number;
  duration: number;
  limit: number;
  markers: Marker[];
  muted: boolean;
  fullscreen: boolean;
  subtitles: Array<{ lang: string; label: string }>;
  activeSubtitle: string;
  disabled: boolean;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onBack: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onSubtitle: (lang: string) => void;
}) {
  const pct = (s: number) => (duration > 0 ? Math.max(0, Math.min(100, (s / duration) * 100)) : 0);
  const btn = "grid h-8 w-8 place-items-center rounded-lg text-white hover:bg-white/15 disabled:opacity-40";

  return (
    <div className="bg-gradient-to-t from-black/90 to-black/40 px-3 pb-2 pt-3 text-white">
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-2 h-1.5 rounded-full bg-white/20" />
        <div className="absolute top-2 h-1.5 rounded-full bg-white/40" style={{ width: `${pct(limit)}%` }} />
        <div className="absolute top-2 h-1.5 rounded-full bg-marine" style={{ width: `${pct(current)}%` }} />
        {markers.map((m) => (
          <span
            key={m.id}
            title={`${isId ? "Kuis sela" : "Checkpoint"} ${formatClock(m.at)} · ${m.questionCount ?? 1} ${isId ? "soal" : "question(s)"}${m.passed ? (isId ? " (lulus)" : " (passed)") : ""}`}
            className={`absolute top-0.5 h-4 w-2 -translate-x-1/2 rounded-sm ring-2 ring-black/60 ${m.passed ? "bg-emerald-400" : "bg-amber-400"}`}
            style={{ left: `${pct(m.at)}%` }}
          />
        ))}
        <input
          type="range"
          min={0}
          max={Math.max(duration, 1)}
          step={1}
          value={Math.min(current, duration)}
          disabled={disabled}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label={isId ? "Posisi video (hanya sampai bagian yang sudah ditonton)" : "Video position (up to the part already watched)"}
          className="absolute inset-0 h-5 w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="mt-1 flex items-center gap-1">
        <button type="button" className={btn} onClick={onTogglePlay} disabled={disabled} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <button type="button" className={btn} onClick={onBack} disabled={disabled} aria-label={isId ? "Mundur 10 detik" : "Back 10 seconds"}>
          <RotateCcw className="h-4 w-4" />
        </button>
        <button type="button" className={btn} onClick={onToggleMute} aria-label={muted ? "Unmute" : "Mute"}>
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <span className="ml-1 font-mono text-[11px] tabular-nums">
          {formatClock(current)} / {formatClock(duration)}
        </span>
        <span
          className="ml-2 hidden items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold sm:inline-flex"
          title={isId ? "Kecepatan putar dikunci 1x" : "Playback speed is locked at 1x"}
        >
          <Lock className="h-3 w-3" /> 1x
        </span>
        <div className="ml-auto flex items-center gap-1">
          {subtitles.length > 0 && (
            <label className="flex items-center gap-1 rounded-lg px-1.5 text-[11px] hover:bg-white/15">
              <Captions className="h-4 w-4" />
              <select
                value={activeSubtitle}
                onChange={(e) => onSubtitle(e.target.value)}
                className="bg-transparent py-1 text-[11px] text-white focus:outline-hidden [&>option]:text-black"
                aria-label={isId ? "Subtitle" : "Subtitles"}
              >
                <option value="">{isId ? "Tanpa subtitle" : "Off"}</option>
                {subtitles.map((s) => (
                  <option key={s.lang} value={s.lang}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className={btn} onClick={onToggleFullscreen} aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}>
            {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}

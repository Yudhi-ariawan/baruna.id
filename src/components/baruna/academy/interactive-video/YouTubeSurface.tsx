// Iframe YouTube yang dikendalikan lewat YouTube IFrame Player API (CATATAN 2dt).
// Dipakai pemutar interaktif peserta (tanpa kendali YouTube) dan pratinjau trainer
// (dengan kendali YouTube, untuk menentukan menit kuis sela).
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Loader2 } from "lucide-react";
import { createYouTubeMedia, type MediaEvents, type YouTubeMedia } from "./youtube-media";

const NOOP_EVENTS: MediaEvents = {
  onLoadedMetadata: () => undefined,
  onTimeUpdate: () => undefined,
  onSeeking: () => undefined,
  onPlay: () => undefined,
  onPause: () => undefined,
  onEnded: () => undefined,
  onRateChange: () => undefined,
  onVolumeChange: () => undefined,
  onError: () => undefined,
};

export function YouTubeSurface({
  videoId,
  startAt = 0,
  controls,
  events,
  onMedia,
  className,
}: {
  videoId: string;
  /** Only read when the player is created (resume position). */
  startAt?: number;
  controls: boolean;
  events?: MutableRefObject<MediaEvents | null>;
  onMedia?: (media: YouTubeMedia | null) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const startRef = useRef(startAt);
  const onMediaRef = useRef(onMedia);
  onMediaRef.current = onMedia;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let media: YouTubeMedia | null = null;
    setReady(false);
    setLoadError(null);
    createYouTubeMedia({
      container,
      videoId,
      startAt: startRef.current,
      controls,
      events: () => events?.current ?? NOOP_EVENTS,
    })
      .then((m) => {
        if (cancelled) {
          m.destroy();
          return;
        }
        media = m;
        setReady(true);
        onMediaRef.current?.(m);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      onMediaRef.current?.(null);
      media?.destroy();
      container.replaceChildren();
    };
    // The player is rebuilt only for another video.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, controls]);

  return (
    <div className={`relative bg-black ${className ?? ""}`}>
      <div ref={containerRef} className="absolute inset-0" />
      {!ready && !loadError && (
        <div className="absolute inset-0 grid place-items-center text-slate-300">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}
      {loadError && (
        <div className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-amber-200">{loadError}</div>
      )}
    </div>
  );
}

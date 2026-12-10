// YouTube sebagai sumber video interaktif (CATATAN 2dt).
// ----------------------------------------------------------------------------
// Browser memisahkan halaman BARUNA dari iframe YouTube; satu-satunya jalan resmi
// untuk mengendalikannya adalah YouTube IFrame Player API (play, pause, seekTo,
// getCurrentTime, event status). YouTubeMedia membungkus API itu dalam bentuk yang
// sama dengan bagian HTMLVideoElement yang dipakai InteractiveVideoPlayer, sehingga
// aturan pemutar (titik kuis, tidak bisa melompat, kecepatan 1x, heartbeat) tetap satu.
// Server tetap memutuskan berapa jauh tontonan diakui (waktu nyata), jadi angka dari
// browser tidak dipercaya begitu saja.

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  destroy(): void;
};
type YTEvent = { target: YTPlayer; data: number };
type YTNamespace = {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YT_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

/** Bagian HTMLVideoElement yang dipakai pemutar interaktif (dipenuhi <video> dan YouTubeMedia). */
export type MediaLike = {
  currentTime: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly seeking: boolean;
  muted: boolean;
  playbackRate: number;
  defaultPlaybackRate: number;
  play(): Promise<void>;
  pause(): void;
};

export type MediaEvents = {
  onLoadedMetadata: () => void;
  onTimeUpdate: () => void;
  onSeeking: () => void;
  onPlay: () => void;
  onPause: () => void;
  onEnded: () => void;
  onRateChange: () => void;
  onVolumeChange: () => void;
  /** Kode galat YouTube: 2 id tidak sah, 5 HTML5, 100 tidak ada/privat, 101/150 penyematan dilarang. */
  onError: (code: number) => void;
};

let apiPromise: Promise<YTNamespace> | null = null;

/** Memuat https://www.youtube.com/iframe_api sekali per halaman. */
export function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") return Promise.reject(new Error("YouTube hanya berjalan di browser."));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT?.Player) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Pemutar YouTube tidak bisa dimuat. Periksa koneksi internet, lalu muat ulang halaman."));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

/** Lompatan posisi lebih dari ini di antara dua ketukan dianggap menggeser (bukan menonton). */
const JUMP_SECONDS = 1.5;
const TICK_MS = 250;

export class YouTubeMedia implements MediaLike {
  private lastTime = 0;
  private started = false;
  private pendingTime: number | null = null;
  private timer: number | null = null;
  private seekingNow = false;

  constructor(
    private readonly player: YTPlayer,
    private readonly events: () => MediaEvents,
    startAt: number,
  ) {
    this.lastTime = startAt;
  }

  get duration(): number {
    try {
      return this.player.getDuration() || 0;
    } catch {
      return 0;
    }
  }

  get currentTime(): number {
    if (!this.started && this.pendingTime !== null) return this.pendingTime;
    try {
      return this.player.getCurrentTime() || 0;
    } catch {
      return this.lastTime;
    }
  }

  set currentTime(t: number) {
    const target = Math.max(0, Number.isFinite(t) ? t : 0);
    this.lastTime = target;
    // Before the first Play, seekTo would start playback: remember it instead (the player
    // is also created with start = the resume position).
    if (!this.started) {
      this.pendingTime = target;
      return;
    }
    this.player.seekTo(target, true);
    window.setTimeout(() => this.events().onTimeUpdate(), TICK_MS);
  }

  private get state(): number {
    try {
      return this.player.getPlayerState();
    } catch {
      return YT_STATE.UNSTARTED;
    }
  }

  get paused(): boolean {
    const s = this.state;
    return s !== YT_STATE.PLAYING && s !== YT_STATE.BUFFERING;
  }

  get ended(): boolean {
    return this.state === YT_STATE.ENDED;
  }

  get seeking(): boolean {
    return this.seekingNow;
  }

  get muted(): boolean {
    try {
      return this.player.isMuted();
    } catch {
      return false;
    }
  }

  set muted(m: boolean) {
    if (m) this.player.mute();
    else this.player.unMute();
    window.setTimeout(() => this.events().onVolumeChange(), 50);
  }

  get playbackRate(): number {
    try {
      return this.player.getPlaybackRate() || 1;
    } catch {
      return 1;
    }
  }

  set playbackRate(r: number) {
    this.player.setPlaybackRate(r);
  }

  get defaultPlaybackRate(): number {
    return this.playbackRate;
  }

  set defaultPlaybackRate(r: number) {
    this.player.setPlaybackRate(r);
  }

  /** Trainer preview only: move the YouTube player directly (no participant rules). */
  seek(seconds: number): void {
    this.player.seekTo(Math.max(0, seconds), true);
  }

  play(): Promise<void> {
    this.player.playVideo();
    return Promise.resolve();
  }

  pause(): void {
    this.player.pauseVideo();
  }

  /** onStateChange dari YouTube -> event seperti <video>. */
  handleState(state: number): void {
    const ev = this.events();
    if (state === YT_STATE.PLAYING) {
      if (!this.started) {
        this.started = true;
        const pending = this.pendingTime;
        this.pendingTime = null;
        if (pending !== null && Math.abs(this.currentTime - pending) > 1) this.player.seekTo(pending, true);
      }
      this.startTicking();
      ev.onPlay();
    } else if (state === YT_STATE.PAUSED) {
      this.stopTicking();
      this.tick();
      ev.onPause();
    } else if (state === YT_STATE.ENDED) {
      this.stopTicking();
      this.tick();
      ev.onEnded();
    }
  }

  private tick(): void {
    const t = this.currentTime;
    const ev = this.events();
    // A jump (YouTube keyboard / click on its own UI) is handled like a <video> seek:
    // the player clamps it to what was watched.
    if (Math.abs(t - this.lastTime) > JUMP_SECONDS) {
      this.seekingNow = true;
      try {
        ev.onSeeking();
      } finally {
        this.seekingNow = false;
      }
    }
    ev.onTimeUpdate();
    this.lastTime = this.currentTime;
  }

  private startTicking(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  private stopTicking(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  destroy(): void {
    this.stopTicking();
    try {
      this.player.destroy();
    } catch {
      /* already gone */
    }
  }
}

/**
 * Membuat pemutar YouTube di dalam `host` (div kosong yang dibuat sendiri, bukan milik
 * React, karena API mengganti elemennya dengan iframe).
 * controls=false: kendali hanya lewat tombol BARUNA (keyboard YouTube dimatikan).
 */
export async function createYouTubeMedia(opts: {
  container: HTMLElement;
  videoId: string;
  startAt: number;
  controls: boolean;
  events: () => MediaEvents;
}): Promise<YouTubeMedia> {
  const YT = await loadYouTubeApi();
  const host = document.createElement("div");
  opts.container.replaceChildren(host);
  let media: YouTubeMedia | null = null;
  return new Promise<YouTubeMedia>((resolve) => {
    // eslint-disable-next-line no-new
    new YT.Player(host, {
      videoId: opts.videoId,
      width: "100%",
      height: "100%",
      playerVars: {
        controls: opts.controls ? 1 : 0,
        disablekb: opts.controls ? 0 : 1,
        fs: 0,
        rel: 0,
        modestbranding: 1,
        iv_load_policy: 3,
        playsinline: 1,
        enablejsapi: 1,
        start: Math.max(0, Math.floor(opts.startAt)),
        origin: window.location.origin,
      },
      events: {
        onReady: (e: YTEvent) => {
          media = new YouTubeMedia(e.target, opts.events, opts.startAt);
          const iframe = opts.container.querySelector("iframe");
          if (iframe) {
            iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
            iframe.style.width = "100%";
            iframe.style.height = "100%";
          }
          resolve(media);
          opts.events().onLoadedMetadata();
        },
        onStateChange: (e: YTEvent) => media?.handleState(e.data),
        onPlaybackRateChange: () => opts.events().onRateChange(),
        onError: (e: YTEvent) => opts.events().onError(e.data),
      },
    });
  });
}

/** Pesan untuk kode galat YouTube. */
export function youtubeErrorText(code: number, isId: boolean): string {
  if (code === 101 || code === 150) {
    return isId
      ? "Pemilik video tidak mengizinkan video ini diputar di situs lain. Trainer perlu mengaktifkan \"Izinkan penyematan\" di YouTube Studio."
      : "The video owner does not allow this video to be played on other sites. The trainer must enable \"Allow embedding\" in YouTube Studio.";
  }
  if (code === 100) {
    return isId
      ? "Video YouTube tidak ditemukan atau diatur Private. Gunakan status Public atau Unlisted."
      : "The YouTube video was not found or is Private. Use Public or Unlisted.";
  }
  return isId
    ? "Video YouTube tidak bisa diputar di browser ini. Muat ulang halaman atau coba Chrome/Edge terbaru."
    : "The YouTube video cannot be played in this browser. Reload the page or use a recent Chrome/Edge.";
}

// ============================================================================
// Video interaktif modul — server functions untuk pemutar peserta.
// ----------------------------------------------------------------------------
// Aturan (hak akses, batas maju, titik kuis, kunci jawaban, pengacakan pilihan)
// ada di fungsi database migrasi 20261202010000 yang hanya boleh dipanggil
// service role; id pengguna selalu dari sesi (requireSupabaseAuth), tidak pernah
// dari browser.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { toFriendlyVideoError, youtubeIdFromKey, type SubtitleTrack, type VideoSessionState } from "./interactive-video";

/** Tautan video harus bertahan selama menonton (permintaan Range berulang). */
const VIDEO_LINK_TTL_SECONDS = 4 * 60 * 60;
/** Subtitle langsung diambil isinya oleh pemutar. */
const SUBTITLE_LINK_TTL_SECONDS = 10 * 60;

/**
 * Safe to repeat when the network to Supabase drops for a moment: they read, or
 * credit watching time from the clock. module_video_answer is not here (it counts
 * wrong attempts; a lost reply is answered "stale_question" on a repeat).
 */
const RETRY_ON_NETWORK = new Set(["module_video_session", "module_video_heartbeat", "module_video_question"]);

async function callVideoRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { rpcWithNetworkRetry } = await import("@/lib/supabase-rpc-retry.server");
  const { data, error } = await rpcWithNetworkRetry(supabaseAdmin, fn, args, RETRY_ON_NETWORK.has(fn) ? 3 : 1);
  if (error) {
    throw new Error(toFriendlyVideoError(String(error.message ?? "")));
  }
  return data as T;
}

export type InteractiveVideoSession = VideoSessionState & {
  videoUrl?: string | null;
  /** Set when the interactive video is a YouTube video (played through the YouTube IFrame API). */
  youtubeId?: string | null;
  subtitles?: Array<{ lang: string; label: string; url: string }>;
};

/**
 * Membuka pemutar: keadaan progres dari server (sesi baru) plus tautan video dan
 * subtitle bertanda tangan. enabled=false bila modul tidak memakai video interaktif.
 */
export const getInteractiveVideoSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ moduleId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<InteractiveVideoSession> => {
    const state = await callVideoRpc<VideoSessionState>("module_video_session", {
      _uid: context.userId,
      _module_id: data.moduleId,
    });
    if (!state?.enabled || !state.videoKey) return { enabled: false };
    // YouTube (migrasi 20261210010000): streamed by YouTube, nothing to sign, no subtitles of ours.
    const youtubeId = youtubeIdFromKey(state.videoKey);
    if (youtubeId) return { ...state, youtubeId, videoUrl: null, subtitles: [] };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { MODULE_ATTACHMENTS_BUCKET } = await import("@/lib/experts/module-attachments");
    const { data: mod } = await supabaseAdmin
      .from("module_registry")
      .select("metadata")
      .eq("id", data.moduleId)
      .maybeSingle();
    const vi = (((mod?.metadata as Record<string, unknown>) ?? {}).video_interactive ?? {}) as {
      subtitles?: SubtitleTrack[];
    };

    const storage = supabaseAdmin.storage.from(MODULE_ATTACHMENTS_BUCKET);
    const { data: signedVideo } = await storage.createSignedUrl(state.videoKey, VIDEO_LINK_TTL_SECONDS);
    const subtitles = (
      await Promise.all(
        (Array.isArray(vi.subtitles) ? vi.subtitles : []).map(async (s) => {
          if (!s?.path) return null;
          const { data: signed } = await supabaseAdmin.storage
            .from(s.bucket || MODULE_ATTACHMENTS_BUCKET)
            .createSignedUrl(s.path, SUBTITLE_LINK_TTL_SECONDS);
          return signed?.signedUrl ? { lang: s.lang, label: s.label, url: signed.signedUrl } : null;
        }),
      )
    ).filter((s): s is { lang: string; label: string; url: string } => Boolean(s));

    return { ...state, videoUrl: signedVideo?.signedUrl ?? null, subtitles };
  });

const VideoRef = z.object({
  moduleId: z.string().uuid(),
  videoKey: z.string().min(1).max(1024),
});

/** Laporan posisi (berkala, saat jeda, saat selesai). Server menentukan yang diakui. */
export const reportInteractiveVideoProgress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => VideoRef.extend({ position: z.number().min(0).max(36_000) }).parse(d))
  .handler(async ({ data, context }): Promise<VideoSessionState> =>
    callVideoRpc<VideoSessionState>("module_video_heartbeat", {
      _uid: context.userId,
      _module_id: data.moduleId,
      _video_key: data.videoKey,
      _position: data.position,
    }),
  );

export type InteractiveVideoQuestion = {
  checkpointId: string;
  at: number;
  /** Semua soal di titik ini; urutan soal dan pilihan acak untuk peserta ini pada percobaan ini. */
  questions: Array<{ question: string; options: string[] }>;
  attempt: number;
  passed: boolean;
};

export const getInteractiveVideoQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => VideoRef.extend({ checkpointId: z.string().min(1).max(100) }).parse(d))
  .handler(async ({ data, context }): Promise<InteractiveVideoQuestion> =>
    callVideoRpc<InteractiveVideoQuestion>("module_video_question", {
      _uid: context.userId,
      _module_id: data.moduleId,
      _video_key: data.videoKey,
      _checkpoint_id: data.checkpointId,
    }),
  );

export type InteractiveVideoAnswer = {
  /** True hanya bila semua soal di titik ini benar. */
  correct: boolean;
  alreadyPassed: boolean;
  /** Jumlah soal yang salah (tidak disebut soal yang mana). */
  wrongCount: number;
  total: number;
  /** Detik tujuan mundur bila salah dan aturannya "ulang tonton". */
  rewindTo: number | null;
  state: VideoSessionState;
};

export const answerInteractiveVideoCheckpoint = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    VideoRef.extend({
      checkpointId: z.string().min(1).max(100),
      attempt: z.number().int().min(0).max(10_000),
      /** Satu pilihan per soal, dalam urutan soal yang ditampilkan. */
      choices: z.array(z.number().int().min(0).max(5)).min(1).max(10),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<InteractiveVideoAnswer> =>
    callVideoRpc<InteractiveVideoAnswer>("module_video_answer", {
      _uid: context.userId,
      _module_id: data.moduleId,
      _video_key: data.videoKey,
      _checkpoint_id: data.checkpointId,
      _attempt: data.attempt,
      _choices: data.choices,
    }),
  );

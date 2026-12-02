import { useEffect, useRef, useState } from "react";
import { Clapperboard, Info, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { FieldError } from "@/components/baruna/forms/FieldError";
import { MODULE_ATTACHMENTS_BUCKET } from "@/lib/experts/module-attachments";
import {
  CHECKPOINT_MIN_GAP_SECONDS,
  MAX_CHECKPOINTS,
  formatClock,
  newCheckpointId,
  type VideoCheckpointDraft,
} from "@/lib/learning/interactive-video";
import { CheckpointEditorCard } from "./CheckpointEditorCard";
import { SubtitleEditor } from "./SubtitleEditor";
import type { ExistingResource } from "./config";
import type { InteractiveVideoForm } from "./interactive-video-form";

/**
 * Langkah 3 Submit Module: menjadikan video unggahan "video interaktif" —
 * tidak bisa dipercepat/dilompati peserta, dengan kuis sela yang wajib benar.
 */
export function InteractiveVideoEditor({
  isId,
  form,
  setForm,
  videoFile,
  existingVideo,
  hasOnlineLink,
  errors,
  setError,
}: {
  isId: boolean;
  form: InteractiveVideoForm;
  setForm: React.Dispatch<React.SetStateAction<InteractiveVideoForm>>;
  videoFile?: File;
  existingVideo?: ExistingResource;
  hasOnlineLink: boolean;
  errors: Record<string, string>;
  setError: (msg: string | null) => void;
}) {
  const T = (id: string, en: string) => (isId ? id : en);
  const previewRef = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const existingPath = existingVideo?.path && !existingVideo.path.startsWith("http") ? existingVideo.path : undefined;
  const hasUploadedVideo = Boolean(videoFile || existingPath) && !hasOnlineLink;

  useEffect(() => {
    let revoke: string | null = null;
    let cancelled = false;
    setSrc(null);
    if (!form.enabled || hasOnlineLink) return;
    if (videoFile) {
      revoke = URL.createObjectURL(videoFile);
      setSrc(revoke);
      // A different file: its duration must be read again.
      setForm((f) => ({ ...f, durationSeconds: null }));
    } else if (existingPath) {
      supabase.storage
        .from(existingVideo?.bucket || MODULE_ATTACHMENTS_BUCKET)
        .createSignedUrl(existingPath, 3600)
        .then(({ data }) => !cancelled && setSrc(data?.signedUrl ?? null));
    }
    return () => {
      cancelled = true;
      if (revoke) URL.revokeObjectURL(revoke);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.enabled, videoFile, existingPath, hasOnlineLink]);

  const setCheckpoint = (id: string, next: VideoCheckpointDraft) =>
    setForm((f) => ({ ...f, checkpoints: f.checkpoints.map((c) => (c.id === id ? next : c)) }));

  const addCheckpoint = (at?: number) => {
    setForm((f) => {
      const last = f.checkpoints.reduce((m, c) => Math.max(m, c.at), 0);
      const when = at !== undefined ? Math.floor(at) : last + 60;
      return {
        ...f,
        checkpoints: [
          ...f.checkpoints,
          { id: newCheckpointId(), at: when, question: "", options: ["", "", "", ""], correctAnswer: -1 },
        ].sort((a, b) => a.at - b.at),
      };
    });
  };

  const jump = (seconds: number) => {
    const v = previewRef.current;
    if (!v) return;
    v.currentTime = seconds;
    v.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="rounded-xl border border-amber-300/70 bg-amber-50/40 p-4" data-field="vcp-general">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-navy">
          <Clapperboard className="h-4 w-4 text-amber-600" />
          {T("Video interaktif: tidak bisa dipercepat + kuis sela", "Interactive video: no speed-up + checkpoint quizzes")}
        </p>
        <label className={`inline-flex items-center gap-2 text-xs font-semibold ${hasUploadedVideo ? "cursor-pointer" : "opacity-60"}`}>
          <input
            type="checkbox"
            checked={form.enabled}
            disabled={!hasUploadedVideo && !form.enabled}
            onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
            className="h-4 w-4 accent-marine"
          />
          {T("Aktifkan", "Enable")}
        </label>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
        {T(
          "Peserta tidak bisa mempercepat atau melompati video, video berhenti di menit yang Anda tentukan dan soal harus dijawab benar untuk melanjutkan. Kunci jawaban disimpan di server dan pilihan diacak untuk tiap peserta. Progres tersimpan di server.",
          "Participants cannot speed up or skip; the video stops at the times you set and the question must be answered correctly to continue. Answer keys stay on the server and options are shuffled per participant. Progress is saved on the server.",
        )}
      </p>
      {!hasUploadedVideo && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-white/70 p-2 text-[11px] text-amber-900">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {hasOnlineLink
            ? T("Hapus tautan YouTube/Vimeo dan unggah berkas video (MP4/WebM, maks. 50 MB) untuk memakai fitur ini.", "Remove the YouTube/Vimeo link and upload a video file (MP4/WebM, max 50 MB) to use this.")
            : T("Unggah berkas \"Learning video\" di daftar bawah (MP4/WebM, maks. 50 MB) untuk memakai fitur ini.", "Upload a \"Learning video\" file below (MP4/WebM, max 50 MB) to use this.")}
        </p>
      )}
      <FieldError msg={errors["vcp-general"]} />

      {form.enabled && hasUploadedVideo && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_1fr]">
            <div>
              {src ? (
                <video
                  ref={previewRef}
                  src={src}
                  controls
                  preload="metadata"
                  playsInline
                  className="aspect-video w-full rounded-lg bg-black"
                  onLoadedMetadata={(e) => {
                    setPreviewError(null);
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setForm((f) => ({ ...f, durationSeconds: Math.round(d * 10) / 10 }));
                  }}
                  onError={() =>
                    setPreviewError(
                      T(
                        "Browser tidak bisa memutar berkas ini, jadi durasinya tidak terbaca (sering terjadi pada .mov atau HEVC dari iPhone). Peserta juga tidak akan bisa memutarnya. Ubah ke MP4 (H.264) lalu unggah ulang.",
                        "The browser cannot play this file, so its duration cannot be read (common for .mov or HEVC from iPhones). Participants could not play it either. Convert to MP4 (H.264) and upload again.",
                      ),
                    )
                  }
                />
              ) : (
                <div className="grid aspect-video w-full place-items-center rounded-lg bg-slate-900 text-xs text-slate-300">
                  {T("Memuat pratinjau video...", "Loading video preview...")}
                </div>
              )}
              <FieldError msg={previewError ?? undefined} />
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span>
                  {T("Durasi", "Duration")}: <strong className="text-navy">{form.durationSeconds ? formatClock(form.durationSeconds) : "—"}</strong>
                </span>
                <button
                  type="button"
                  disabled={!src || form.checkpoints.length >= MAX_CHECKPOINTS}
                  onClick={() => addCheckpoint(previewRef.current?.currentTime ?? 0)}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg bg-marine px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-marine/90 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" /> {T("Tambah kuis di menit pratinjau", "Add a checkpoint at the preview time")}
                </button>
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-xs font-bold text-navy">{T("Jika jawaban salah", "When the answer is wrong")}</p>
                {(
                  [
                    ["rewind", T("Mundur ke titik kuis sebelumnya dan tonton ulang bagian itu (disarankan, menekan tebak-tebakan)", "Go back to the previous checkpoint and rewatch that part (recommended, discourages guessing)")],
                    ["retry", T("Langsung coba lagi, pilihan diacak ulang", "Try again right away, options reshuffled")],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="mt-1.5 flex cursor-pointer items-start gap-2 text-[11px] text-foreground/85">
                    <input
                      type="radio"
                      name="on-wrong"
                      checked={form.onWrong === value}
                      onChange={() => setForm((f) => ({ ...f, onWrong: value }))}
                      className="mt-0.5 accent-marine"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <p className="rounded-lg bg-white/70 p-2 text-[11px] leading-relaxed text-muted-foreground">
                {T(
                  `Video dan kuis sela tidak memengaruhi nilai kelulusan; kuis akhir (Langkah 2) baru terbuka setelah video selesai. Jarak antar titik kuis minimal ${CHECKPOINT_MIN_GAP_SECONDS} detik. Mengganti video setelah modul tayang membuat progres peserta di video lama tidak berlaku.`,
                  `The video and checkpoints do not affect the passing score; the final quiz (Step 2) opens after the video. Checkpoints must be at least ${CHECKPOINT_MIN_GAP_SECONDS} seconds apart. Replacing the video after publication resets participants' progress on it.`,
                )}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-navy">
              {T("Kuis sela", "Checkpoint quizzes")} ({form.checkpoints.length}/{MAX_CHECKPOINTS})
            </p>
            {form.checkpoints.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                {T("Belum ada. Putar pratinjau sampai menit yang diinginkan lalu tekan \"Tambah kuis di menit pratinjau\".", "None yet. Play the preview to the desired time and press \"Add a checkpoint at the preview time\".")}
              </p>
            )}
            {form.checkpoints.map((cp, i) => (
              <CheckpointEditorCard
                key={cp.id}
                cp={cp}
                index={i}
                isId={isId}
                errors={errors}
                onChange={(next) => setCheckpoint(cp.id, next)}
                onRemove={() => setForm((f) => ({ ...f, checkpoints: f.checkpoints.filter((c) => c.id !== cp.id) }))}
                onJump={src ? jump : undefined}
              />
            ))}
            {form.checkpoints.length < MAX_CHECKPOINTS && (
              <button type="button" onClick={() => addCheckpoint()} className="inline-flex items-center gap-1 text-[11px] font-semibold text-marine hover:underline">
                <Plus className="h-3 w-3" /> {T("Tambah kuis (isi menit manual)", "Add checkpoint (enter time manually)")}
              </button>
            )}
          </div>

          <SubtitleEditor
            isId={isId}
            subtitles={form.subtitles}
            errors={errors}
            onChange={(subtitles) => setForm((f) => ({ ...f, subtitles }))}
            setError={setError}
          />
        </div>
      )}
    </div>
  );
}

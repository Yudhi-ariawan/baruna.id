import { supabase } from "@/integrations/supabase/client";
import { resolveFileContentType } from "@/lib/storage/mime";
import { MODULE_ATTACHMENTS_BUCKET } from "@/lib/experts/module-attachments";
import { uploadResumable } from "@/lib/storage/resumable-upload";
import { subtitleToVtt, SUBTITLE_MAX_BYTES, type SubtitleTrack } from "@/lib/learning/interactive-video";
import type {
  ExistingResource,
  ModuleResource,
} from "@/components/baruna/experts/submit-module/config";

/**
 * Files already uploaded in this page session. Pressing Save again after a failed
 * save (validation, lost connection after the upload) reuses the stored object
 * instead of uploading a 50 MB video again to a new path and leaving the first
 * copy behind in storage.
 */
const uploadedFiles = new WeakMap<File, string>();
const uploadedSubtitles = new WeakMap<File, SubtitleTrack>();

type UploadArgs = {
  uid: string | undefined;
  /** Folder segment under users/<uid>/modules/. */
  draftKey: string | number;
  attachedFiles: Record<string, File>;
  existingFiles: Record<string, ExistingResource>;
  videoUrl: string;
  isId: boolean;
  onProgress: (message: string) => void;
};

/**
 * Uploads newly picked files and merges them with the untouched existing ones.
 * A failed upload throws: storing only the file name would publish a "phantom"
 * attachment nobody can open.
 */
export async function uploadModuleAttachments({
  uid,
  draftKey,
  attachedFiles,
  existingFiles,
  videoUrl,
  isId,
  onProgress,
}: UploadArgs): Promise<ModuleResource[]> {
  let uploadedResources: ModuleResource[] = [];

  // Keep existing attached files that weren't replaced
  for (const [type, ex] of Object.entries(existingFiles)) {
    if (!attachedFiles[type]) {
      uploadedResources.push({
        type,
        name: ex.fileName || ex.name || "Berkas",
        fileName: ex.fileName || ex.name || "Berkas",
        fileSize: ex.fileSize || 0,
        fileType: ex.fileType || "application/octet-stream",
        path: ex.path,
        bucket: ex.bucket || (ex.path?.includes("/modules/") ? MODULE_ATTACHMENTS_BUCKET : "expert-applications"),
        uploadedAt: ex.uploadedAt || new Date().toISOString(),
      });
    }
  }

  const newEntries = Object.entries(attachedFiles);
  if (newEntries.length > 0) {
    onProgress(isId ? `Mengunggah ${newEntries.length} berkas...` : `Uploading ${newEntries.length} files...`);
  }

  if (newEntries.length > 0 && !uid) {
    throw new Error(
      isId
        ? "Sesi login berakhir. Silakan masuk kembali sebelum mengunggah berkas."
        : "Your session has expired. Please sign in again before uploading files.",
    );
  }

  let completedCount = 0;
  const newUploaded = await Promise.all(
    newEntries.map(async ([type, f]) => {
      const contentType = resolveFileContentType(f.name, f.type);
      const safeName = f.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
      const storagePath = `users/${uid}/modules/${draftKey}/${Date.now()}-${safeName}`;

      // Single official bucket. Videos use the resumable (TUS) upload: a dropped
      // connection continues from the last 6 MB part instead of starting over.
      let finalPath = uploadedFiles.get(f) ?? storagePath;
      if (uploadedFiles.has(f)) {
        // Already stored during an earlier attempt in this session.
      } else if (contentType.startsWith("video/")) {
        try {
          const res = await uploadResumable({
            bucket: MODULE_ATTACHMENTS_BUCKET,
            path: storagePath,
            file: f,
            contentType,
            onProgress: (pct) =>
              onProgress(isId ? `Mengunggah video ${pct}% (bisa dilanjutkan bila koneksi putus)...` : `Uploading video ${pct}% (resumable)...`),
          });
          finalPath = res.path;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          throw new Error(
            isId
              ? `Gagal mengunggah video "${f.name}": ${message}. Tekan Simpan lagi untuk melanjutkan unggahan dari bagian terakhir.`
              : `Failed to upload video "${f.name}": ${message}. Press Save again to resume from the last part.`,
          );
        }
      } else {
        const { error: upErr } = await supabase.storage
          .from(MODULE_ATTACHMENTS_BUCKET)
          .upload(storagePath, f, { contentType, upsert: true });
        if (upErr) {
          throw new Error(
            isId
              ? `Gagal mengunggah "${f.name}": ${upErr.message}. Tidak ada data yang dikirim; silakan coba lagi.`
              : `Failed to upload "${f.name}": ${upErr.message}. Nothing was submitted; please try again.`,
          );
        }
      }

      uploadedFiles.set(f, finalPath);
      completedCount++;
      onProgress(
        isId
          ? `Mengunggah (${completedCount}/${newEntries.length}) berkas...`
          : `Uploading (${completedCount}/${newEntries.length}) files...`,
      );

      return {
        type,
        name: f.name,
        fileName: f.name,
        fileSize: f.size,
        fileType: contentType,
        path: finalPath,
        bucket: MODULE_ATTACHMENTS_BUCKET,
        uploadedAt: new Date().toISOString(),
      };
    }),
  );

  uploadedResources.push(...newUploaded);

  // An online video link replaces any uploaded video resource.
  if (videoUrl.trim()) {
    const nonVideoResources = uploadedResources.filter((r) => !r.type.toLowerCase().includes("video"));
    nonVideoResources.push({
      type: "Learning video (optional but strongly encouraged)",
      name: isId ? "Video Pembelajaran (Tautan Online)" : "Learning Video (Online URL)",
      fileName: videoUrl.trim(),
      fileSize: 0,
      fileType: "video/online-stream",
      path: videoUrl.trim(),
      uploadedAt: new Date().toISOString(),
    });
    uploadedResources = nonVideoResources;
  }

  return uploadedResources;
}

/** Public URL of the uploaded cover image, if any. */
export function resolveCoverImageUrl(resources: ModuleResource[]): string | undefined {
  const coverRes = resources.find(
    (r) =>
      r.type.toLowerCase().includes("cover") ||
      r.type === "Course cover image" ||
      (r.type.toLowerCase().includes("image") && /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(r.name || r.fileName || "")),
  );
  if (!coverRes?.path) return undefined;
  if (coverRes.path.startsWith("http")) return coverRes.path;
  const primaryBucket = coverRes.bucket || MODULE_ATTACHMENTS_BUCKET;
  const { data: pub1 } = supabase.storage.from(primaryBucket).getPublicUrl(coverRes.path);
  if (pub1?.publicUrl) return pub1.publicUrl;
  const { data: pub2 } = supabase.storage.from("expert-applications").getPublicUrl(coverRes.path);
  return pub2?.publicUrl || undefined;
}

/** Subtitle baru diubah ke WebVTT lalu diunggah; yang lama dipertahankan. */
export async function uploadSubtitles({
  uid,
  draftKey,
  subtitles,
  isId,
}: {
  uid: string | undefined;
  draftKey: string | number;
  subtitles: Array<{ lang: string; label: string; file?: File; existing?: SubtitleTrack }>;
  isId: boolean;
}): Promise<SubtitleTrack[]> {
  const out: SubtitleTrack[] = [];
  for (const s of subtitles) {
    if (!s.file) {
      if (s.existing?.path) out.push({ ...s.existing, lang: s.lang, label: s.label.trim() });
      continue;
    }
    const done = uploadedSubtitles.get(s.file);
    if (done) {
      out.push({ ...done, lang: s.lang, label: s.label.trim() });
      continue;
    }
    if (!uid) throw new Error(isId ? "Sesi login berakhir. Silakan masuk kembali." : "Your session has expired.");
    if (s.file.size > SUBTITLE_MAX_BYTES) {
      throw new Error(isId ? `Subtitle "${s.file.name}" melebihi 1 MB.` : `Subtitle "${s.file.name}" exceeds 1 MB.`);
    }
    const converted = subtitleToVtt(s.file.name, await s.file.text());
    if ("error" in converted) throw new Error(`${s.file.name}: ${converted.error}`);
    const path = `users/${uid}/modules/${draftKey}/subtitles/${Date.now()}-${s.lang}.vtt`;
    const { error } = await supabase.storage
      .from(MODULE_ATTACHMENTS_BUCKET)
      .upload(path, new Blob([converted.vtt], { type: "text/vtt" }), { contentType: "text/vtt", upsert: true });
    if (error) {
      throw new Error(isId ? `Gagal mengunggah subtitle "${s.file.name}": ${error.message}` : `Failed to upload subtitle "${s.file.name}": ${error.message}`);
    }
    const track = { lang: s.lang, label: s.label.trim(), path, bucket: MODULE_ATTACHMENTS_BUCKET, fileName: s.file.name };
    uploadedSubtitles.set(s.file, track);
    out.push(track);
  }
  return out;
}

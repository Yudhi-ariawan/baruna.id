// ============================================================================
// Unggahan yang bisa dilanjutkan (protokol TUS Supabase Storage) — browser.
// ----------------------------------------------------------------------------
// Dipakai untuk video modul. Berkas dikirim per potongan 6 MB (ukuran yang
// diwajibkan Supabase). Bila koneksi putus, unggahan dicoba ulang otomatis; bila
// tetap gagal atau halaman dimuat ulang, menekan Simpan lagi melanjutkan dari
// potongan terakhir yang diterima (jejaknya disimpan tus-js-client di
// localStorage, berlaku 24 jam di sisi Supabase).
// Batas ukuran TIDAK berubah: batas proyek tetap berlaku (lihat upload-limits).
// ============================================================================
import { Upload } from "tus-js-client";
import { supabase } from "@/integrations/supabase/client";

const CHUNK_SIZE = 6 * 1024 * 1024;

function storageEndpoint(): string {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  if (!url) throw new Error("Alamat Supabase tidak tersedia untuk unggahan.");
  // Direct storage hostname is recommended for large files.
  const parsed = new URL(url);
  if (parsed.hostname.endsWith(".supabase.co") && !parsed.hostname.includes(".storage.")) {
    parsed.hostname = parsed.hostname.replace(".supabase.co", ".storage.supabase.co");
  }
  return `${parsed.origin}/storage/v1/upload/resumable`;
}

export type ResumableUploadResult = { path: string; resumed: boolean };

/**
 * Mengunggah `file` ke `bucket/path`. Bila unggahan berkas yang sama pernah
 * terputus, dilanjutkan ke path lamanya (dikembalikan di hasil).
 */
export async function uploadResumable({
  bucket,
  path,
  file,
  contentType,
  onProgress,
}: {
  bucket: string;
  path: string;
  file: File;
  contentType: string;
  onProgress?: (percent: number) => void;
}): Promise<ResumableUploadResult> {
  const apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  const endpoint = storageEndpoint();
  let objectName = path;
  let resumed = false;

  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint,
      chunkSize: CHUNK_SIZE,
      retryDelays: [0, 3000, 5000, 10000, 20000, 30000],
      removeFingerprintOnSuccess: true,
      uploadDataDuringCreation: true,
      metadata: { bucketName: bucket, objectName: path, contentType, cacheControl: "3600" },
      // Fresh token per request: a slow upload can outlive the one-hour session token.
      onBeforeRequest: async (req) => {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error("Sesi login berakhir. Silakan masuk kembali lalu tekan Simpan lagi.");
        req.setHeader("authorization", `Bearer ${token}`);
        if (apiKey) req.setHeader("apikey", apiKey);
        req.setHeader("x-upsert", "true");
      },
      onProgress: (sent, total) => onProgress?.(total > 0 ? Math.floor((sent / total) * 100) : 0),
      onError: (err) => {
        const body = (err as { originalResponse?: { getBody?: () => string } }).originalResponse?.getBody?.() ?? "";
        const tooLarge = /maximum allowed size|Maximum size exceeded|Payload too large|413/i.test(`${err.message} ${body}`);
        reject(new Error(tooLarge ? "Berkas melebihi batas unggah proyek (50 MB)." : err.message));
      },
      onSuccess: () => resolve(),
    });

    upload
      .findPreviousUploads()
      .then((previous) => {
        // Same file, same bucket, interrupted earlier: continue where it stopped.
        const match = previous.find((p) => p.metadata?.bucketName === bucket && p.metadata?.objectName);
        if (match) {
          objectName = match.metadata.objectName;
          resumed = true;
          upload.resumeFromPreviousUpload(match);
        }
        upload.start();
      })
      .catch(() => upload.start());
  });

  return { path: objectName, resumed };
}

// Status of the trainer's online video link (Submit Module, step 3): says what the
// learning room will do with it, so a link that cannot play is caught here instead of
// showing participants a black player. Google Drive needs public sharing and is
// limited by Google for very popular files, so YouTube (Unlisted) is suggested for
// many viewers at once.
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { videoLinkKind } from "@/lib/knowledge-hub/video-utils";

export function VideoLinkStatus({ url, isId }: { url: string; isId: boolean }) {
  const kind = videoLinkKind(url);
  if (kind === "empty") return null;

  if (kind === "unsupported" || kind === "drive_folder") {
    return (
      <p className="mt-2 flex items-start gap-1 text-[11px] font-semibold text-destructive">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {kind === "drive_folder"
          ? isId
            ? "Ini tautan folder Google Drive. Buka videonya di Drive, pilih Bagikan → Salin link, lalu tempel tautan berkas video itu (berisi /file/d/…)."
            : "This is a Google Drive folder link. Open the video in Drive, choose Share → Copy link, and paste that file link (containing /file/d/…)."
          : isId
            ? "Tautan ini tidak bisa diputar di Ruang Belajar. Gunakan tautan YouTube, Vimeo, berkas Google Drive, atau berkas .mp4/.webm."
            : "This link cannot be played in the learning room. Use a YouTube, Vimeo, Google Drive file, or .mp4/.webm link."}
      </p>
    );
  }

  return (
    <div className="mt-2 space-y-1">
      <p className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600">
        <CheckCircle2 className="h-3.5 w-3.5" />{" "}
        {isId
          ? `Tautan ${kind === "drive" ? "Google Drive" : kind === "youtube" ? "YouTube" : kind === "vimeo" ? "Vimeo" : "video"} dikenali. Akan otomatis disematkan di Ruang Belajar.`
          : `${kind === "drive" ? "Google Drive" : kind === "youtube" ? "YouTube" : kind === "vimeo" ? "Vimeo" : "Video"} link recognised. It will be embedded in the learning room.`}
      </p>
      {kind === "drive" && (
        <p className="flex items-start gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {isId
            ? "Pastikan berkas dibagikan \"Siapa saja yang memiliki link\" (Bagikan → Akses umum), bila tidak peserta diminta masuk Google. Google membatasi berkas Drive yang ditonton banyak orang bersamaan; untuk puluhan penonton serentak, YouTube \"Unlisted\" lebih stabil."
            : "Make sure the file is shared as \"Anyone with the link\" (Share → General access), otherwise participants are asked to sign in to Google. Google limits Drive files watched by many people at once; for dozens of simultaneous viewers, an Unlisted YouTube video is more reliable."}
        </p>
      )}
    </div>
  );
}

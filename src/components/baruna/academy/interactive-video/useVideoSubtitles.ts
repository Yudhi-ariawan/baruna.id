import { useEffect, useState } from "react";

export type LoadedSubtitle = { lang: string; label: string; src: string };

/**
 * Subtitle diambil isinya lalu dipasang sebagai blob: URL. Blob se-asal dengan
 * halaman, jadi <track> tidak butuh pengaturan CORS dari penyimpanan.
 */
export function useVideoSubtitles(subtitles: Array<{ lang: string; label: string; url: string }> | undefined) {
  const [loaded, setLoaded] = useState<LoadedSubtitle[]>([]);
  const key = (subtitles ?? []).map((s) => s.lang).join(",");

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    (async () => {
      const out: LoadedSubtitle[] = [];
      for (const s of subtitles ?? []) {
        try {
          const res = await fetch(s.url);
          if (!res.ok) continue;
          const text = await res.text();
          const src = URL.createObjectURL(new Blob([text], { type: "text/vtt" }));
          created.push(src);
          out.push({ lang: s.lang, label: s.label, src });
        } catch {
          // A missing subtitle must not stop the video.
        }
      }
      if (!cancelled) setLoaded(out);
    })();
    return () => {
      cancelled = true;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return loaded;
}

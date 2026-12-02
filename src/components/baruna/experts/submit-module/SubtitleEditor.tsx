import { Captions, Plus, Trash2 } from "lucide-react";
import { FieldError } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import { MAX_SUBTITLES, SUBTITLE_MAX_BYTES } from "@/lib/learning/interactive-video";
import { inp } from "./FormPrimitives";
import type { SubtitleDraft } from "./interactive-video-form";

const PRESETS: Array<{ lang: string; label: string }> = [
  { lang: "en", label: "English" },
  { lang: "id", label: "Bahasa Indonesia" },
];

/** Subtitle video (.vtt atau .srt; .srt diubah otomatis ke WebVTT saat disimpan). */
export function SubtitleEditor({
  isId,
  subtitles,
  errors,
  onChange,
  setError,
}: {
  isId: boolean;
  subtitles: SubtitleDraft[];
  errors: Record<string, string>;
  onChange: (next: SubtitleDraft[]) => void;
  setError: (msg: string | null) => void;
}) {
  const T = (id: string, en: string) => (isId ? id : en);
  const update = (key: string, patch: Partial<SubtitleDraft>) =>
    onChange(subtitles.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const add = () => {
    const used = new Set(subtitles.map((s) => s.lang));
    const preset = PRESETS.find((p) => !used.has(p.lang)) ?? { lang: "", label: "" };
    onChange([...subtitles, { key: `new-${Date.now()}`, ...preset }]);
  };

  return (
    <div className="space-y-2" data-field="vsub-general">
      <p className="flex items-center gap-1.5 text-xs font-bold text-navy">
        <Captions className="h-4 w-4 text-marine" /> {T("Subtitle (opsional, maks. 3 bahasa)", "Subtitles (optional, up to 3 languages)")}
      </p>
      <p className="text-[11px] text-muted-foreground">
        {T(
          "Format .vtt atau .srt, maks. 1 MB. Berkas .srt diubah otomatis ke WebVTT. Waktu subtitle harus sesuai dengan video ini.",
          "Format .vtt or .srt, max 1 MB. .srt files are converted to WebVTT automatically. Timings must match this video.",
        )}
      </p>
      {subtitles.map((s) => {
        const err = (f: string) => errors[`vsub-${s.key}-${f}`];
        return (
          <div key={s.key} className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-background p-2.5 sm:grid-cols-[90px_1fr_1.4fr_auto] sm:items-start">
            <div data-field={`vsub-${s.key}-lang`}>
              <input
                value={s.lang}
                onChange={(e) => update(s.key, { lang: e.target.value.trim().toLowerCase() })}
                placeholder="en"
                maxLength={10}
                aria-label={T("Kode bahasa", "Language code")}
                className={`${inp} py-1.5 text-xs${fieldErrorCls(err("lang"))}`}
              />
              <FieldError msg={err("lang")} />
            </div>
            <div data-field={`vsub-${s.key}-label`}>
              <input
                value={s.label}
                onChange={(e) => update(s.key, { label: e.target.value })}
                placeholder="English"
                maxLength={60}
                aria-label={T("Nama bahasa", "Language name")}
                className={`${inp} py-1.5 text-xs${fieldErrorCls(err("label"))}`}
              />
              <FieldError msg={err("label")} />
            </div>
            <div data-field={`vsub-${s.key}-file`} className="min-w-0">
              <input
                type="file"
                accept=".vtt,.srt,text/vtt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (!/\.(vtt|srt)$/i.test(f.name)) return setError(T("Subtitle harus .vtt atau .srt.", "Subtitles must be .vtt or .srt."));
                  if (f.size > SUBTITLE_MAX_BYTES) return setError(T(`${f.name}: subtitle maks. 1 MB.`, `${f.name}: subtitles max 1 MB.`));
                  setError(null);
                  update(s.key, { file: f });
                }}
                className="w-full text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-marine/10 file:px-2 file:py-1 file:text-[11px] file:font-bold file:text-marine"
              />
              <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                {s.file ? `${s.file.name} ${T("[Baru]", "[New]")}` : s.existing ? `${s.existing.fileName ?? s.existing.path.split("/").pop()} ${T("[Tersimpan]", "[Saved]")}` : ""}
              </p>
              <FieldError msg={err("file")} />
            </div>
            <button
              type="button"
              onClick={() => onChange(subtitles.filter((x) => x.key !== s.key))}
              className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              aria-label={T("Hapus subtitle", "Remove subtitle")}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        );
      })}
      <FieldError msg={errors["vsub-general"]} />
      {subtitles.length < MAX_SUBTITLES && (
        <button type="button" onClick={add} className="inline-flex items-center gap-1 text-[11px] font-semibold text-marine hover:underline">
          <Plus className="h-3 w-3" /> {T("Tambah subtitle", "Add subtitle")}
        </button>
      )}
    </div>
  );
}

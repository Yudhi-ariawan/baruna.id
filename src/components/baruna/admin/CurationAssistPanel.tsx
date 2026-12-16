// Saran kurasi Knowledge Hub (kurikulum 4.1 hari 5, CATATAN 2ek): suggestions only.
// Nothing is saved; the curator may copy them or put them in the decision note.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardCopy, FileInput, Loader2, FileSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { suggestKnowledgeCuration, type CurationAssistResult } from "@/lib/curation/curation-assist.functions";
import { suggestionAsText } from "@/lib/curation/curation-assist";

type Props = {
  subjectId: string;
  currentTopic: string | null;
  currentKeywords: string[];
  /** Given only while a decision form is open; puts the text into its note. */
  onInsertNote?: (text: string) => void;
  /** The viewer may decide (shows where the insert button appears). */
  canDecide?: boolean;
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export function CurationAssistPanel({ subjectId, currentTopic, currentKeywords, onInsertNote, canDecide }: Props) {
  const suggestFn = useServerFn(suggestKnowledgeCuration);
  const [copied, setCopied] = useState(false);
  const m = useMutation({ mutationFn: () => suggestFn({ data: { subjectId } }) });
  const r: CurationAssistResult | undefined = m.data;
  const text = r ? suggestionAsText(r.suggestion, r.ruleChecks) : "";
  const haveKw = new Set(currentKeywords.map(norm));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="rounded-xl border border-marine/25 bg-marine/5 p-4 space-y-3" aria-label="Saran kurasi">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-navy">
            <FileSearch className="h-4 w-4 text-marine" /> Saran untuk Kurator
          </h4>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Disusun dari judul, abstrak, kata kunci, dan isian formulir; isi berkas tidak dibaca. Saran tidak disimpan
            dan tidak mengubah pengajuan. Keputusan tetap pada kurator.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={m.isPending}
          onClick={() => m.mutate()}
          className="shrink-0 gap-1.5 text-xs font-semibold text-navy"
        >
          {m.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5 text-marine" />}
          {m.isPending ? "Menyusun saran…" : r ? "Minta saran ulang" : "Minta saran"}
        </Button>
      </div>

      {m.error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
          {m.error instanceof Error ? m.error.message : "Saran tidak dapat diminta."}
        </p>
      ) : null}

      {r ? (
        <div className="space-y-3 text-xs">
          <p className="text-[11px] text-muted-foreground">
            {r.mode === "ai" ? "Disusun oleh AI" : "Disusun tanpa AI"}
            {r.remaining !== null ? ` · sisa jatah AI hari ini: ${r.remaining}` : ""}
          </p>
          {r.notice ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">{r.notice}</p>
          ) : null}

          <div>
            <p className="font-semibold text-navy">Ringkasan</p>
            <p className="mt-0.5 leading-relaxed text-foreground/90">
              {r.suggestion.summary || "Belum ada teks yang bisa diringkas (abstrak kosong)."}
            </p>
          </div>

          <div>
            <p className="font-semibold text-navy">Saran topik (dari Data Master)</p>
            {r.suggestion.topics.length ? (
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {r.suggestion.topics.map((t) => (
                  <li key={t} className="rounded-md border border-slate-300 bg-white px-2 py-0.5">
                    {t}
                    {currentTopic && norm(currentTopic) === norm(t) ? (
                      <span className="text-muted-foreground"> (sama dengan pilihan pengaju)</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-muted-foreground">Tidak ada topik aktif yang cocok.</p>
            )}
          </div>

          <div>
            <p className="font-semibold text-navy">Saran kata kunci</p>
            {r.suggestion.keywords.length ? (
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {r.suggestion.keywords.map((k) => (
                  <li key={k} className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                    {k}
                    {haveKw.has(norm(k)) ? <span className="text-muted-foreground"> (sudah ada)</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-muted-foreground">Tidak ada saran kata kunci tambahan.</p>
            )}
          </div>

          {r.ruleChecks.length || r.suggestion.checks.length ? (
            <div>
              <p className="font-semibold text-navy">Perlu diperiksa</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {r.ruleChecks.map((c) => <li key={`r-${c}`}>{c}</li>)}
                {r.suggestion.checks.map((c) => <li key={`a-${c}`}>{c} <span className="text-muted-foreground">(saran AI)</span></li>)}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={copy} className="gap-1.5 text-xs">
              <ClipboardCopy className="h-3.5 w-3.5" /> {copied ? "Tersalin" : "Salin saran"}
            </Button>
            {onInsertNote ? (
              <Button size="sm" variant="outline" onClick={() => onInsertNote(text)} className="gap-1.5 text-xs">
                <FileInput className="h-3.5 w-3.5" /> Sisipkan ke catatan keputusan
              </Button>
            ) : canDecide ? (
              <span className="self-center text-[11px] text-muted-foreground">
                Tombol sisipkan ke catatan muncul setelah Anda memilih keputusan di bawah.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

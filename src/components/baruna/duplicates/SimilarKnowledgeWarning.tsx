// Duplicate Check for Knowledge Hub (Slide 31 "Duplicate Check -> Sudah ada resource
// serupa? -> Link ke Resource existing"; FB-05). Contributors see published resources
// with a similar title or the same link before they send; curators also see similar
// submissions still in the queue. Advisory only: the database still refuses a second
// active publication with the same DOI, ISBN or link.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { useDebounced } from "@/hooks/use-debounced";
import { checkKnowledgeSimilar } from "@/lib/duplicates/duplicate-check.functions";

type Props = {
  title: string;
  externalUrl?: string | null;
  /** The submission being edited or reviewed, so it never matches itself. */
  excludeSubjectId?: string | null;
  enabled: boolean;
  /** "contributor": warning before sending; "curator": the check inside the review. */
  mode?: "contributor" | "curator";
};

export function SimilarKnowledgeWarning({ title, externalUrl = null, excludeSubjectId = null, enabled, mode = "contributor" }: Props) {
  const t = useDebounced(title.trim(), 600);
  const u = useDebounced((externalUrl ?? "").trim(), 600);
  const fn = useServerFn(checkKnowledgeSimilar);
  const ready = enabled && (t.length >= 3 || /^https?:\/\/\S+\.\S+/i.test(u));
  const q = useQuery({
    queryKey: ["duplicates", "knowledge", t, u, excludeSubjectId],
    queryFn: () => fn({ data: { title: t, externalUrl: u || null, excludeSubjectId } }),
    enabled: ready,
    staleTime: 60_000,
  });
  const d = q.data;
  if (!ready || !d) return null;
  const sameLink = d.published.filter((p) => p.match === "url");
  const similar = d.published.filter((p) => p.match === "title");
  if (!d.published.length && !d.inQueue.length && !(mode === "contributor" && d.inQueueCount)) {
    return mode === "curator" ? <p className="text-xs text-emerald-800">Cek duplikat: tidak ada publikasi tayang atau pengajuan lain yang mirip.</p> : null;
  }
  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950" role="status">
      <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" /> {mode === "curator" ? "Cek duplikat (Slide 31)" : "Mungkin sudah ada di Knowledge Hub"}</p>
      {sameLink.length ? (
        <p>
          <b>Tautan yang sama</b> sudah dipakai publikasi tayang:{" "}
          {sameLink.map((p) => <ResourceLink key={p.id} id={p.id} title={p.title} />)}.
          {mode === "contributor" ? " Pengajuan dengan tautan ini akan ditolak; perbarui publikasi itu bila Anda pemiliknya." : ""}
        </p>
      ) : null}
      {similar.length ? (
        <div>
          <p>Publikasi tayang dengan judul mirip{mode === "contributor" ? ". Periksa dulu agar tidak mengirim yang sama:" : ":"}</p>
          <ul className="mt-1 space-y-0.5">
            {similar.map((p) => (
              <li key={p.id}><ResourceLink id={p.id} title={p.title} /> <span className="text-amber-900/70">({Math.round(p.similarity * 100)}% mirip)</span></li>
            ))}
          </ul>
        </div>
      ) : null}
      {d.inQueue.length ? (
        <div>
          <p>Pengajuan lain yang masih dalam antrean kurasi dengan judul mirip:</p>
          <ul className="mt-1 list-disc pl-4">
            {d.inQueue.map((s) => <li key={s.id}>{s.title} ({Math.round(s.similarity * 100)}% mirip)</li>)}
          </ul>
        </div>
      ) : mode === "contributor" && d.inQueueCount ? (
        <p>Ada {d.inQueueCount} pengajuan lain dengan judul mirip yang sedang dikurasi.</p>
      ) : null}
    </div>
  );
}

function ResourceLink({ id, title }: { id: string; title: string }) {
  return (
    <Link to="/knowledge-hub/resource/$id" params={{ id }} target="_blank" className="inline-flex items-center gap-0.5 font-semibold text-marine underline">
      {title} <ExternalLink className="h-3 w-3" />
    </Link>
  );
}

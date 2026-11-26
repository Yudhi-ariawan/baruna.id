// Pick open Request a Training submissions to group into a TNA ("Kelompokkan
// kebutuhan", Slide 25). The list comes from tna_candidate_requests: open requests that
// are not in another TNA, most similar to the search text / TNA title first.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search } from "lucide-react";
import { useDebounced } from "@/hooks/use-debounced";
import { getTnaCandidates, type TnaRequest } from "@/lib/governance/tna.functions";
import { REQUEST_STATUS_LABEL, tnaField } from "./labels";

type Props = {
  analysisId: string | null;
  initialSearch?: string;
  selected: string[];
  onChange: (ids: string[]) => void;
  /** Hide the requests already in this TNA (when adding to an existing one). */
  hideInThis?: boolean;
};

export function TnaRequestPicker({ analysisId, initialSearch = "", selected, onChange, hideInThis }: Props) {
  const fetchCandidates = useServerFn(getTnaCandidates);
  const [search, setSearch] = useState(initialSearch);
  const term = useDebounced(search.trim(), 400);
  const q = useQuery({
    queryKey: ["governance", "tna", "candidates", analysisId, term],
    queryFn: () => fetchCandidates({ data: { analysisId, search: term || undefined } }),
    staleTime: 15_000,
  });
  const rows = (q.data ?? []).filter((r) => !(hideInThis && r.inThis));
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="space-y-2">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          maxLength={200}
          placeholder="Cari topik permintaan (permintaan serupa tampil paling atas)"
          className={`${tnaField} mt-0 pl-9`}
        />
      </label>
      {q.isLoading ? (
        <p className="text-xs text-muted-foreground">Memuat permintaan…</p>
      ) : q.isError ? (
        <p className="text-xs text-destructive">{(q.error as Error).message}</p>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
          Tidak ada permintaan terbuka yang belum masuk TNA.
        </p>
      ) : (
        <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {rows.map((r) => (
            <li key={r.id}>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-white p-2.5 text-xs hover:border-marine/40">
                <input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} className="mt-0.5" />
                <RequestLine request={r} />
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function RequestLine({ request: r }: { request: TnaRequest }) {
  const reviewed = r.status === "decision_pending" && !r.hasOpenRevision;
  return (
    <span className="min-w-0 flex-1">
      <span className="block font-semibold text-navy">{r.title}</span>
      <span className="block text-muted-foreground">
        {r.reference}
        {r.organization ? ` · ${r.organization}` : ""}
        {r.country ? ` (${r.country})` : ""}
        {r.participants ? ` · ${r.participants} peserta` : ""}
      </span>
      <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${reviewed ? "bg-marine/10 text-marine" : "bg-amber-100 text-amber-900"}`}>
        {r.hasOpenRevision ? "Menunggu revisi pemohon" : (REQUEST_STATUS_LABEL[r.status] ?? r.status)}
        {r.reviews.submitted > 0 ? ` · ${r.reviews.approve}/${r.reviews.submitted} reviewer merekomendasikan` : ""}
      </span>
      {typeof r.similarity === "number" && r.similarity >= 0.3 && !r.inThis ? (
        <span className="ml-1 inline-block rounded-full bg-navy/10 px-2 py-0.5 text-[10px] font-semibold text-navy">
          mirip {Math.round(r.similarity * 100)}%
        </span>
      ) : null}
    </span>
  );
}

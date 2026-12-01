import { RotateCcw, ShieldCheck } from "lucide-react";
import type { FacetOptions, SearchFilters as Filters } from "@/lib/search/search-index";

type Props = {
  facets: FacetOptions;
  filters: Filters;
  language: string;
  onChange: (next: Filters) => void;
};

/** Advanced filters of /search (Feature Gap Matrix A10): one row above the results. */
export function SearchFilters({ facets, filters, language, onChange }: Props) {
  const id = language === "id";
  const selects: Array<{ key: "type" | "topic" | "language" | "year" | "country"; label: string; all: string }> = [
    { key: "type", label: id ? "Jenis" : "Type", all: id ? "Semua jenis" : "All types" },
    { key: "topic", label: id ? "Topik" : "Topic", all: id ? "Semua topik" : "All topics" },
    { key: "language", label: id ? "Bahasa" : "Language", all: id ? "Semua bahasa" : "All languages" },
    { key: "year", label: id ? "Tahun" : "Year", all: id ? "Semua tahun" : "All years" },
    { key: "country", label: id ? "Negara" : "Country", all: id ? "Semua negara" : "All countries" },
  ];
  const active = Boolean(filters.type || filters.topic || filters.language || filters.year || filters.country || filters.verified);

  return (
    <div className="space-y-2 rounded-2xl border border-border bg-card p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {selects.map((s) => {
          const value = s.key === "year" ? (filters.year ? String(filters.year) : "") : (filters[s.key] as string | undefined) ?? "";
          const options = facets[s.key];
          // Keep the chosen value listed even when no hit has it any more.
          const list = value && !options.some((o) => o.value === value) ? [{ value, count: 0 }, ...options] : options;
          return (
            <label key={s.key} className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {s.label}
              <select
                value={value}
                disabled={list.length === 0}
                onChange={(e) => {
                  const v = e.target.value || undefined;
                  onChange({ ...filters, [s.key]: s.key === "year" ? (v ? Number(v) : undefined) : v });
                }}
                className="mt-1 block w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs font-normal normal-case tracking-normal text-foreground disabled:opacity-50"
              >
                <option value="">{s.all}</option>
                {list.map((o) => (
                  <option key={o.value} value={o.value}>{o.value} ({o.count})</option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground/80">
          <input type="checkbox" checked={Boolean(filters.verified)} onChange={(e) => onChange({ ...filters, verified: e.target.checked })} className="h-4 w-4 accent-marine" />
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          {id ? "Hanya data terverifikasi dari database (sembunyikan data contoh)" : "Only verified records from the database (hide sample data)"}
        </label>
        {active ? (
          <button type="button" onClick={() => onChange({})} className="inline-flex items-center gap-1 text-xs font-semibold text-marine hover:underline">
            <RotateCcw className="h-3.5 w-3.5" /> {id ? "Hapus filter" : "Clear filters"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

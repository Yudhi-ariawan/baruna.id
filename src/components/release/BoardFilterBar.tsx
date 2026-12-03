// Filter di atas papan /kesiapanrilis (bulan, rentang tanggal, kata kunci).
import { CalendarDays, Search, X } from "lucide-react";
import { EMPTY_FILTER, isFilterActive, type BoardFilter } from "@/lib/release/readiness-filter";

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
    on ? "border-marine bg-marine text-white" : "border-border bg-white text-navy hover:bg-muted"
  }`;

export function BoardFilterBar({
  filter,
  onChange,
  months,
  shown,
  total,
  changedCount = 0,
  onlyChanged = false,
  onOnlyChanged,
}: {
  filter: BoardFilter;
  onChange: (f: BoardFilter) => void;
  months: Array<{ key: string; label: string; count: number }>;
  shown: number;
  total: number;
  /** Kartu papan yang berubah sejak titik audit terakhir. */
  changedCount?: number;
  onlyChanged?: boolean;
  onOnlyChanged?: (v: boolean) => void;
}) {
  const set = (patch: Partial<BoardFilter>) => onChange({ ...filter, ...patch });
  const active = isFilterActive(filter);
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-soft">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter bulan">
        <span className="mr-1 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-navy/70">
          <CalendarDays className="h-3.5 w-3.5" /> Bulan
        </span>
        <button type="button" className={chip(filter.month === "all")} onClick={() => set({ month: "all" })}>
          Semua
        </button>
        {changedCount > 0 && onOnlyChanged && (
          <button type="button" className={chip(onlyChanged)} aria-pressed={onlyChanged} onClick={() => onOnlyChanged(!onlyChanged)}>
            Hanya yang berubah ({changedCount})
          </button>
        )}
        {months.map((m) => (
          <button
            key={m.key}
            type="button"
            className={chip(filter.month === m.key)}
            aria-pressed={filter.month === m.key}
            onClick={() => set({ month: filter.month === m.key ? "all" : m.key })}
          >
            {m.label} <span className="opacity-70">({m.count})</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-navy/80">
          Dari tanggal
          <input
            type="date"
            value={filter.from}
            max={filter.to || undefined}
            onChange={(e) => set({ from: e.target.value })}
            className="mt-1 block rounded-lg border border-border bg-white px-2 py-1.5 text-xs text-navy"
          />
        </label>
        <label className="text-xs font-semibold text-navy/80">
          Sampai tanggal
          <input
            type="date"
            value={filter.to}
            min={filter.from || undefined}
            onChange={(e) => set({ to: e.target.value })}
            className="mt-1 block rounded-lg border border-border bg-white px-2 py-1.5 text-xs text-navy"
          />
        </label>
        <label className="min-w-[200px] flex-1 text-xs font-semibold text-navy/80">
          Cari kata
          <span className="relative mt-1 block">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={filter.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="contoh: video, notifikasi, 2cw"
              className="block w-full rounded-lg border border-border bg-white py-1.5 pl-7 pr-2 text-xs text-navy"
            />
          </span>
        </label>
        {(active || onlyChanged) && (
          <button
            type="button"
            onClick={() => {
              onChange(EMPTY_FILTER);
              onOnlyChanged?.(false);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-navy hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" /> Hapus filter
          </button>
        )}
      </div>
      <p className="text-[11px] text-navy/70">
        {active || onlyChanged ? `Menampilkan ${shown} dari ${total} kartu.` : `${total} kartu.`} Tiap kolom menampilkan 5 kartu terbaru dulu.
        {(filter.from || filter.to) && " Kartu tanpa tanggal disembunyikan saat rentang tanggal dipakai."}
      </p>
    </div>
  );
}

// Trello-style board for /kesiapanrilis: four columns built from KESIAPAN_RILIS.md
// (see src/lib/release/readiness-board.ts for which section goes where).
import { useEffect, useMemo, useState } from "react";
import { Bug, CheckCircle2, ChevronDown, ChevronUp, CircleDashed, MonitorCheck } from "lucide-react";
import type { BoardCard, BoardColumn, BoardColumnKey, ReadinessBoard } from "@/lib/release/readiness-board";
import { ReleaseMarkdown } from "./ReleaseMarkdown";
import { CodeText } from "./CatatanNotes";
import { BoardFilterBar } from "./BoardFilterBar";
import { describeLevel, type StatusChange } from "@/lib/release/status-audit";
import { CARDS_PER_PAGE, EMPTY_FILTER, boardMonths, filterColumns, isFilterActive, type BoardFilter } from "@/lib/release/readiness-filter";

const STYLE: Record<BoardColumnKey, { column: string; badge: string; icon: typeof Bug }> = {
  todo: { column: "bg-amber-100 border-amber-200", badge: "bg-amber-200 text-amber-900", icon: CircleDashed },
  done: { column: "bg-emerald-100 border-emerald-200", badge: "bg-emerald-200 text-emerald-900", icon: CheckCircle2 },
  manual: { column: "bg-slate-100 border-slate-200", badge: "bg-slate-200 text-slate-800", icon: MonitorCheck },
  bug: { column: "bg-rose-100 border-rose-200", badge: "bg-rose-200 text-rose-900", icon: Bug },
};

function Card({ card, change }: { card: BoardCard; change?: StatusChange }) {
  const [open, setOpen] = useState(false);
  const long = card.body.length > 220;
  return (
    <li className={`rounded-xl border bg-white p-3 shadow-sm ${change ? "border-marine ring-2 ring-marine/30" : "border-black/5"}`}>
      {change ? (
        <p className="mb-1.5 inline-block rounded-md bg-marine px-1.5 py-0.5 text-[10px] font-bold text-white">
          Berubah sejak audit: {describeLevel(change.from)} → {describeLevel(change.to)}
        </p>
      ) : null}
      <p className="text-sm font-bold leading-snug text-navy">{card.title}</p>
      {card.meta ? <p className="mt-1 inline-block rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"><CodeText text={card.meta} /></p> : null}
      {card.body ? (
        <div className={`relative mt-2 text-foreground ${long && !open ? "max-h-28 overflow-hidden" : ""}`}>
          <ReleaseMarkdown>{card.body}</ReleaseMarkdown>
          {long && !open ? <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white" /> : null}
        </div>
      ) : null}
      {long ? (
        <button type="button" onClick={() => setOpen((v) => !v)}
          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-marine hover:underline">
          {open ? <><ChevronUp className="h-3.5 w-3.5" /> Tutup</> : <><ChevronDown className="h-3.5 w-3.5" /> Lihat detail</>}
        </button>
      ) : null}
    </li>
  );
}

function Column({ column, total, filtered, changes }: { column: BoardColumn; total: number; filtered: boolean; changes?: Map<string, StatusChange> }) {
  const s = STYLE[column.key];
  const Icon = s.icon;
  const [limit, setLimit] = useState(CARDS_PER_PAGE);
  // A new filter starts again from the first cards.
  useEffect(() => setLimit(CARDS_PER_PAGE), [column.cards]);
  const visible = column.cards.slice(0, limit);
  const rest = column.cards.length - visible.length;
  return (
    <section className={`flex min-w-0 flex-col rounded-2xl border p-3 ${s.column}`}>
      <header className="mb-1 flex items-center justify-between gap-2 px-1">
        <h2 className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide text-navy">
          <Icon className="h-4 w-4" /> {column.label}
        </h2>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${s.badge}`}>
          {filtered ? `${column.cards.length} / ${total}` : total}
        </span>
      </header>
      <p className="mb-3 px-1 text-[11px] text-navy/70">{column.hint}</p>
      {column.cards.length === 0 ? (
        <p className="rounded-xl border border-dashed border-black/10 p-3 text-center text-xs text-navy/60">
          {filtered ? "Tidak ada kartu yang cocok dengan filter." : "Belum ada butir."}
        </p>
      ) : (
        <>
          <ul className="space-y-2.5">{visible.map((c) => <Card key={c.id} card={c} change={changes?.get(c.title)} />)}</ul>
          {(rest > 0 || limit > CARDS_PER_PAGE) && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {rest > 0 && (
                <button type="button" onClick={() => setLimit((n) => n + CARDS_PER_PAGE)}
                  className="flex-1 rounded-lg border border-black/10 bg-white/70 px-2 py-1.5 text-xs font-semibold text-navy hover:bg-white">
                  Tampilkan {Math.min(CARDS_PER_PAGE, rest)} lagi (sisa {rest})
                </button>
              )}
              {limit > CARDS_PER_PAGE && (
                <button type="button" onClick={() => setLimit(CARDS_PER_PAGE)}
                  className="rounded-lg border border-black/10 bg-white/70 px-2 py-1.5 text-xs font-semibold text-navy hover:bg-white">
                  Ringkas
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function ReadinessBoardView({ board, changes }: { board: ReadinessBoard; changes?: Map<string, StatusChange> }) {
  const [filter, setFilter] = useState<BoardFilter>(EMPTY_FILTER);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const months = useMemo(() => boardMonths(board.columns), [board.columns]);
  const columns = useMemo(() => {
    const base = filterColumns(board.columns, filter);
    return onlyChanged && changes ? base.map((c) => ({ ...c, cards: c.cards.filter((k) => changes.has(k.title)) })) : base;
  }, [board.columns, filter, onlyChanged, changes]);
  const total = board.columns.reduce((n, c) => n + c.cards.length, 0);
  const shown = columns.reduce((n, c) => n + c.cards.length, 0);
  const filtered = isFilterActive(filter) || onlyChanged;
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-6">
        <h1 className="font-display text-xl font-extrabold text-navy sm:text-2xl">{board.title}</h1>
        <div className="mt-3"><ReleaseMarkdown>{board.summary}</ReleaseMarkdown></div>
      </div>

      <BoardFilterBar filter={filter} onChange={setFilter} months={months} shown={shown} total={total}
        changedCount={changes?.size ?? 0} onlyChanged={onlyChanged} onOnlyChanged={setOnlyChanged} />

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {columns.map((c, i) => (
          <Column key={c.key} column={c} total={board.columns[i].cards.length} filtered={filtered} changes={changes} />
        ))}
      </div>

      {board.details.length > 0 ? (
        <div className="space-y-3">
          {board.details.map((d) => (
            <details key={d.heading} className="rounded-2xl border border-border bg-card p-4 shadow-soft">
              <summary className="cursor-pointer font-display text-base font-bold text-navy">{d.heading}</summary>
              <div className="mt-3"><ReleaseMarkdown>{d.markdown}</ReleaseMarkdown></div>
            </details>
          ))}
        </div>
      ) : null}
    </div>
  );
}

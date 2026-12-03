// Notifikasi perubahan status di /kesiapanrilis sejak titik audit terakhir
// (lihat src/lib/release/status-audit.ts).
import { useState } from "react";
import { BellRing, CheckCheck, ChevronDown, ChevronUp, Info } from "lucide-react";
import { CHANGE_GROUPS, SOURCE_LABEL, describeLevel, type StatusLevel } from "@/lib/release/status-audit";
import type { StatusAudit } from "./useStatusAudit";

const LEVEL_DOT: Record<StatusLevel, string> = {
  empty: "bg-slate-300",
  waiting: "bg-violet-400",
  yellow: "bg-amber-400",
  green: "bg-emerald-500",
  manual: "bg-emerald-700",
  bug: "bg-rose-500",
};
const TONE = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-900",
  info: "border-amber-200 bg-amber-50 text-amber-950",
  warn: "border-rose-200 bg-rose-50 text-rose-900",
};

function Level({ level }: { level: StatusLevel | null }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {level ? <span className={`h-2 w-2 rounded-full ${LEVEL_DOT[level]}`} /> : <span className="h-2 w-2 rounded-full border border-slate-400" />}
      {describeLevel(level)}
    </span>
  );
}

const fmt = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
const pointName = (s: { savedAt: string; label?: string }) => s.label ?? fmt(s.savedAt);

export function StatusChangeNotice({ audit }: { audit: StatusAudit }) {
  const [open, setOpen] = useState(true);
  if (!audit.baseline) return null;
  const n = audit.changes.length;

  if (audit.firstRun || n === 0) {
    return (
      <p className="mb-4 flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs text-navy">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-marine" />
        <span>
          {audit.firstRun
            ? `Titik audit pertama di perangkat ini dibuat ${fmt(audit.baseline.savedAt)}. Mulai sekarang, setiap perubahan status (kosong → kuning → hijau, kartu baru, atau yang mundur) di Papan, Gap Matrix, dan status Kurikulum akan muncul di sini.`
            : `Tidak ada perubahan status sejak titik audit ${pointName(audit.baseline)}.`}
          {!audit.storageOk && " Browser ini tidak mengizinkan penyimpanan, jadi titik audit tidak tersimpan."}
        </span>
      </p>
    );
  }

  return (
    <section className="mb-4 rounded-2xl border border-marine/30 bg-card shadow-soft" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 text-left">
          <BellRing className="h-5 w-5 text-marine" />
          <span>
            <span className="block text-sm font-extrabold text-navy">
              {n} perubahan status sejak {audit.baseline.origin === "seed" ? pointName(audit.baseline) : "audit terakhir"}
            </span>
            <span className="block text-[11px] text-navy/70">
              Dibandingkan dengan titik audit {pointName(audit.baseline)}
              {audit.baseline.origin === "seed" ? " (titik audit awal dari isi dokumen saat itu)" : " (tersimpan di perangkat ini)"}
            </span>
          </span>
          {open ? <ChevronUp className="h-4 w-4 text-navy/60" /> : <ChevronDown className="h-4 w-4 text-navy/60" />}
        </button>
        <button
          type="button"
          onClick={audit.markAudited}
          className="inline-flex items-center gap-1.5 rounded-lg bg-marine px-3 py-1.5 text-xs font-bold text-white hover:bg-marine/90"
        >
          <CheckCheck className="h-3.5 w-3.5" /> Tandai sudah diaudit
        </button>
      </div>
      {open && (
        <div className="grid gap-3 border-t border-border p-4 md:grid-cols-2">
          {CHANGE_GROUPS.map((g) => {
            const items = audit.changes.filter((c) => c.kind === g.kind);
            if (!items.length) return null;
            return (
              <div key={g.kind} className={`rounded-xl border p-3 ${TONE[g.tone]}`}>
                <p className="mb-2 text-xs font-extrabold uppercase tracking-wide">
                  {g.title} ({items.length})
                </p>
                <ul className="space-y-1.5 text-xs">
                  {items.map((c) => (
                    <li key={c.key} className="rounded-lg bg-white/70 px-2 py-1.5">
                      <span className="mr-1 rounded bg-navy/10 px-1 py-0.5 text-[10px] font-bold text-navy">{SOURCE_LABEL[c.source]}</span>
                      <span className="font-semibold text-navy">{c.label}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-navy/80">
                        <Level level={c.from} /> <span aria-hidden>→</span> <Level level={c.to} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// Persetujuan Kelulusan (PB-ACA-05, Slide 24): participants who met the requirements
// wait here; a decider approves (the certificate is issued) or asks for remedial.
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Award, CheckCircle2, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Pager } from "@/components/governance/Pager";
import { usePagedList } from "@/lib/governance/usePagedList";
import {
  approveCompletionsMany,
  decideCompletion,
  getCompletionOverview,
  type CompletionItem,
  type CompletionStatus,
} from "@/lib/academy/completions.functions";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { AttendanceRuleLine } from "@/components/baruna/learning/AttendanceRuleLine";
import { eligibilityReasonText } from "@/lib/learning/learning.functions";
import { ModuleCompletionsPanel } from "@/components/governance/completions/ModuleCompletionsPanel";

export const Route = createFileRoute("/governance/completions")({
  head: () => ({ meta: [{ title: "Persetujuan Kelulusan — Konsol Kurasi" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: CompletionsPage,
});

const TABS: Array<{ key: CompletionStatus; label: string }> = [
  { key: "pending_review", label: "Menunggu persetujuan" },
  { key: "remedial", label: "Perlu tindak lanjut" },
  { key: "approved", label: "Disetujui" },
];
const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(d)) : "-");

function CompletionsPage() {
  const qc = useQueryClient();
  // Course Offering (cohort) or self-paced trainer modules (migration 20261203020000).
  const [scope, setScope] = useState<"offering" | "module">("offering");
  const [tab, setTab] = useState<CompletionStatus>("pending_review");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remedialFor, setRemedialFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const loadFn = useServerFn(getCompletionOverview);
  const decideFn = useServerFn(decideCompletion);
  const manyFn = useServerFn(approveCompletionsMany);

  const q = useQuery({ queryKey: ["governance", "completions", tab], queryFn: () => loadFn({ data: { status: tab } }), staleTime: 15_000 });
  const items = q.data?.items ?? [];
  const paged = usePagedList(items, tab);
  const canDecide = Boolean(q.data?.canDecide);
  const selectable = (i: CompletionItem) => canDecide && !i.mine && i.status !== "approved" && i.enrolmentStatus !== "withdrawn";
  // Slide 24 "Memenuhi syarat?": a row that does not meet the program's rule can only get Remedial
  // (the database refuses approval too).
  const unmet = (i: CompletionItem) => i.status !== "approved" && i.requirements != null && !i.requirements.eligible;
  const approvable = (i: CompletionItem) => selectable(i) && !unmet(i);

  const refresh = () => {
    setSelected(new Set());
    setRemedialFor(null);
    setNote("");
    void qc.invalidateQueries({ queryKey: ["governance", "completions"] });
  };
  const decideM = useMutation({
    mutationFn: (v: { item: CompletionItem; decision: "approve" | "remedial"; note: string | null }) =>
      decideFn({ data: { id: v.item.id, decision: v.decision, note: v.note, expectedUpdatedAt: v.item.updatedAt } }),
    onSuccess: (_r, v) => { toast.success(v.decision === "approve" ? "Kelulusan disetujui." : "Remedial dicatat dan peserta diberi tahu."); refresh(); },
    onError: (e) => { toast.error(e instanceof Error ? e.message : String(e)); void qc.invalidateQueries({ queryKey: ["governance", "completions"] }); },
  });
  const manyM = useMutation({
    mutationFn: (ids: string[]) => manyFn({ data: { ids } }),
    onSuccess: (r) => {
      toast.success(`${r.approved} kelulusan disetujui.`);
      if (r.skipped.length) toast.warning(`${r.skipped.length} dilewati: ${r.skipped[0].reason}`);
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  const busy = decideM.isPending || manyM.isPending;
  const pageSelectable = paged.pageItems.filter(approvable);
  const allOnPage = pageSelectable.length > 0 && pageSelectable.every((i) => selected.has(i.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected((s) => {
    const n = new Set(s);
    for (const i of pageSelectable) { if (allOnPage) n.delete(i.id); else n.add(i.id); }
    return n;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-navy"><Award className="h-6 w-6 text-marine" /> Persetujuan Kelulusan</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Peserta yang sudah menyelesaikan semua modul (dan evaluasi akhir bila diwajibkan) masuk ke sini otomatis. Aturan Kelulusan program
            (misalnya minimal kehadiran) diperiksa di setiap baris: yang memenuhi bisa disetujui, peserta dinyatakan lulus, dan sertifikatnya terbit;
            yang belum memenuhi hanya bisa diberi remedial (PB-ACA-05, Slide 24).
          </p>
        </div>
        <button type="button" onClick={() => void q.refetch()} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted">
          <RefreshCw className="h-3.5 w-3.5" /> Segarkan
        </button>
      </div>

      <div className="inline-flex rounded-xl border border-border bg-card p-1 text-sm font-semibold" role="tablist" aria-label="Jenis kelulusan">
        {([["offering", "Course Offering"], ["module", "Modul Mandiri"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={scope === k} onClick={() => setScope(k)}
            className={`rounded-lg px-3 py-1.5 ${scope === k ? "bg-marine text-white" : "text-muted-foreground hover:text-navy"}`}>
            {label}
          </button>
        ))}
      </div>

      {scope === "module" ? <ModuleCompletionsPanel /> : (
      <>
      <div className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => { setTab(t.key); setSelected(new Set()); setRemedialFor(null); }}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === t.key ? "border-marine text-marine" : "border-transparent text-muted-foreground hover:text-navy"}`}>
            {t.label} ({q.data?.counts?.[t.key] ?? 0})
          </button>
        ))}
      </div>

      {q.isError ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}
      {q.isLoading ? <LoadingSkeleton /> : null}
      {!q.isLoading && !q.isError && items.length === 0 ? <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Tidak ada data pada tab ini.</p> : null}

      {canDecide && tab !== "approved" && pageSelectable.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={allOnPage} onChange={toggleAll} /> Pilih semua di halaman ini</label>
          <button type="button" disabled={busy || selected.size === 0} onClick={() => manyM.mutate([...selected])}
            className="inline-flex items-center gap-1.5 rounded-lg bg-marine px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            {manyM.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Setujui terpilih ({selected.size})
          </button>
        </div>
      ) : null}

      <ul className="space-y-3">
        {paged.pageItems.map((i) => (
          <li key={i.id} className="rounded-2xl border border-border bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                {approvable(i) ? <input type="checkbox" className="mt-1" aria-label={`Pilih ${i.participantName}`} checked={selected.has(i.id)} onChange={() => toggle(i.id)} /> : null}
                <div className="min-w-0">
                  <p className="font-semibold text-navy">{i.participantName}{i.mine ? " (Anda)" : ""}</p>
                  <p className="text-sm text-foreground/80">{i.courseTitle} · <span className="text-marine">{i.offeringTitle}</span></p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Modul {i.modulesCompleted}/{i.modulesRequired} · Evaluasi akhir: {i.evaluationRequired ? (i.evaluationSubmitted ? "terkirim" : "belum") : "tidak diwajibkan"} · Masuk {fmt(i.createdAt)}
                  </p>
                  <AttendanceRuleLine a={i.requirements?.attendance} className="mt-1" />
                  {unmet(i) ? (
                    <p className="mt-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
                      <b>Belum memenuhi aturan kelulusan:</b> {eligibilityReasonText(i.requirements?.reason)} Tidak bisa disetujui;
                      pilih <b>Minta remedial</b>, atau perbaiki catatan kehadiran bila ada sesi yang terlewat dicatat.
                    </p>
                  ) : null}
                  {i.enrolmentStatus === "withdrawn" ? <p className="mt-1 text-xs font-semibold text-amber-800">Peserta sudah menarik pendaftarannya.</p> : null}
                  {i.decisionNote ? <p className="mt-1 text-xs text-foreground/80"><span className="font-semibold">Catatan:</span> {i.decisionNote}</p> : null}
                  {i.decidedAt && i.decidedBy ? <p className="mt-0.5 text-xs text-muted-foreground">Diputuskan {i.decidedBy} · {fmt(i.decidedAt)}</p> : null}
                  {i.certificateNumber ? <p className="mt-1 font-mono text-xs text-navy">{i.certificateNumber}</p> : null}
                  {i.certificateHeldReason ? <p className="mt-1 text-xs text-amber-800">Lulus; sertifikat menunggu pembayaran dan terbit otomatis setelah tagihannya diverifikasi di Konsol → Tagihan.</p> : null}
                </div>
              </div>
              {selectable(i) ? (
                <div className="flex shrink-0 gap-2">
                  {unmet(i) ? null : (
                    <button type="button" disabled={busy} onClick={() => decideM.mutate({ item: i, decision: "approve", note: null })}
                      className="inline-flex items-center gap-1 rounded-lg bg-marine px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Setujui
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => { setRemedialFor(remedialFor === i.id ? null : i.id); setNote(""); }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-50">
                    <RotateCcw className="h-3.5 w-3.5" /> Minta remedial
                  </button>
                </div>
              ) : i.mine && i.status !== "approved" ? <p className="text-xs text-muted-foreground">Menunggu keputusan Approver/Admin lain</p> : null}
            </div>
            {remedialFor === i.id ? (
              <div className="mt-3 space-y-2 border-t border-border pt-3">
                <label className="block text-xs font-semibold text-navy">
                  Alasan dan tindak lanjut untuk peserta (minimal 5 karakter)
                  <textarea className="mt-1 w-full rounded-lg border border-border px-2 py-1.5 text-sm font-normal" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                <button type="button" disabled={busy || note.trim().length < 5} onClick={() => decideM.mutate({ item: i, decision: "remedial", note: note.trim() })}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Kirim permintaan remedial</button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Pager {...paged} />
      </>
      )}
    </div>
  );
}

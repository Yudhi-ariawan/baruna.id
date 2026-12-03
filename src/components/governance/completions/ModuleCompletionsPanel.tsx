// Persetujuan Kelulusan → Modul Mandiri (PB-ACA-05, Slide 24): pengajuan sertifikat
// modul mandiri. Approver/Admin memeriksa nilai dan identitas, lalu Setujui
// (sertifikat terbit) atau Minta perbaikan data; Operator/Reviewer hanya melihat.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, Loader2, PencilLine } from "lucide-react";
import { toast } from "sonner";
import { Pager } from "@/components/governance/Pager";
import { usePagedList } from "@/lib/governance/usePagedList";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import {
  approveModuleCompletionsMany,
  decideModuleCompletion,
  getModuleCompletionOverview,
} from "@/lib/learning/module-certificate.functions";
import type { ModuleCompletionItem } from "@/lib/learning/module-certificate";
import { formatTanggalIndo } from "@/lib/certificate";

type Status = ModuleCompletionItem["status"];
const TABS: Array<{ key: Status; label: string }> = [
  { key: "pending_review", label: "Menunggu persetujuan" },
  { key: "data_fix", label: "Menunggu perbaikan data" },
  { key: "approved", label: "Disetujui" },
];
const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmt = (d: string | null) => (d ? dateFmt.format(new Date(d)) : "-");

/** Issuing is final (number assigned, identity frozen), so approval always asks first. */
function confirmApprove(i: ModuleCompletionItem): boolean {
  const id = i.identity;
  return window.confirm(
    `Terbitkan sertifikat untuk:\n\n` +
      `Nama: ${id.nama || "-"}\nNIP: ${id.nip || "-"}\nPangkat/gol.: ${id.pangkatGolongan || "-"}\n` +
      `Tempat, tgl lahir: ${id.tempatLahir || "-"}, ${formatTanggalIndo(id.tanggalLahir) || "-"}\n` +
      `Jabatan: ${id.jabatan || "-"}\nInstansi: ${id.instansiUnitKerja || "-"}\n\n` +
      `Setelah terbit, identitas di sertifikat TIDAK BISA diubah lagi.\n` +
      `Bila ada yang salah, pilih Batal lalu klik "Minta perbaikan data".`,
  );
}
const confirmApproveMany = (n: number) =>
  window.confirm(
    `Terbitkan ${n} sertifikat sekaligus?\n\nIdentitas tiap peserta dibekukan dan tidak bisa diubah setelah terbit. ` +
      `Pastikan identitas semua yang dipilih sudah diperiksa; yang perlu dibetulkan jangan dipilih, gunakan "Minta perbaikan data".`,
  );

function IdentityGrid({ i }: { i: ModuleCompletionItem }) {
  const id = i.identity;
  const rows: Array<[string, string]> = [
    ["NIP", id.nip],
    ["Tempat, tgl lahir", `${id.tempatLahir || "-"}, ${formatTanggalIndo(id.tanggalLahir) || "-"}`],
    ["Pangkat/gol.", id.pangkatGolongan],
    ["Jabatan", id.jabatan],
    ["Instansi", id.instansiUnitKerja],
  ];
  return (
    <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-1.5">
          <dt className="shrink-0 text-muted-foreground">{k}:</dt>
          <dd className="font-medium text-navy">{v || "-"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ModuleCompletionsPanel() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Status>("pending_review");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [fixFor, setFixFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const loadFn = useServerFn(getModuleCompletionOverview);
  const decideFn = useServerFn(decideModuleCompletion);
  const manyFn = useServerFn(approveModuleCompletionsMany);

  const q = useQuery({ queryKey: ["governance", "module-completions", tab], queryFn: () => loadFn({ data: { status: tab } }), staleTime: 15_000 });
  const items = q.data?.items ?? [];
  const paged = usePagedList(items, tab);
  const canDecide = Boolean(q.data?.canDecide);
  const decidable = (i: ModuleCompletionItem) => canDecide && !i.mine && i.status === "pending_review";

  const refresh = () => {
    setSelected(new Set());
    setFixFor(null);
    setNote("");
    void qc.invalidateQueries({ queryKey: ["governance", "module-completions"] });
    void qc.invalidateQueries({ queryKey: ["governance", "console-badges"] });
  };
  const decideM = useMutation({
    mutationFn: (v: { item: ModuleCompletionItem; decision: "approve" | "data_fix"; note: string | null }) =>
      decideFn({ data: { id: v.item.id, decision: v.decision, note: v.note, expectedUpdatedAt: v.item.updatedAt } }),
    onSuccess: (r, v) => {
      toast.success(v.decision === "approve" ? `Disetujui. Sertifikat ${r.certificate_number ?? ""} terbit.` : "Permintaan perbaikan data dikirim ke peserta.");
      refresh();
    },
    onError: (e) => { toast.error(e instanceof Error ? e.message : String(e)); void qc.invalidateQueries({ queryKey: ["governance", "module-completions"] }); },
  });
  const manyM = useMutation({
    // Send the version shown on screen; rows the participant changed since then are skipped.
    mutationFn: (ids: string[]) =>
      manyFn({
        data: {
          items: ids.flatMap((id) => {
            const row = items.find((x) => x.id === id);
            return row ? [{ id, expectedUpdatedAt: row.updatedAt }] : [];
          }),
        },
      }),
    onSuccess: (r) => {
      toast.success(`${r.approved} sertifikat terbit.`);
      if (r.skipped.length) toast.warning(`${r.skipped.length} dilewati: ${r.skipped[0].reason}`);
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  const busy = decideM.isPending || manyM.isPending;
  const pageSelectable = paged.pageItems.filter(decidable);
  const allOnPage = pageSelectable.length > 0 && pageSelectable.every((i) => selected.has(i.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected((s) => {
    const n = new Set(s);
    for (const i of pageSelectable) { if (allOnPage) n.delete(i.id); else n.add(i.id); }
    return n;
  });

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Peserta modul mandiri yang lulus kuis akhir memeriksa identitasnya lalu mengajukan sertifikat. Periksa nilai dan identitas
        (terutama bila ditandai <b>diperbarui peserta</b>), lalu <b>Setujui</b> agar sertifikat terbit dengan nomor unik, atau
        <b> Minta perbaikan data</b> dengan catatan.
      </p>
      <div className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => { setTab(t.key); setSelected(new Set()); setFixFor(null); }}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === t.key ? "border-marine text-marine" : "border-transparent text-muted-foreground hover:text-navy"}`}>
            {t.label} ({q.data?.counts?.[t.key] ?? 0})
          </button>
        ))}
      </div>

      {q.isError ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}
      {q.isLoading ? <LoadingSkeleton /> : null}
      {!q.isLoading && !q.isError && items.length === 0 ? <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Tidak ada data pada tab ini.</p> : null}

      {canDecide && tab === "pending_review" && pageSelectable.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={allOnPage} onChange={toggleAll} /> Pilih semua di halaman ini</label>
          <button type="button" disabled={busy || selected.size === 0} onClick={() => { if (confirmApproveMany(selected.size)) manyM.mutate([...selected]); }}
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
                {decidable(i) ? <input type="checkbox" className="mt-1" aria-label={`Pilih ${i.identity.nama}`} checked={selected.has(i.id)} onChange={() => toggle(i.id)} /> : null}
                <div className="min-w-0">
                  <p className="font-semibold text-navy">
                    {i.identity.nama}{i.mine ? " (Anda)" : ""}
                    {i.accountName && i.accountName.trim() !== i.identity.nama.trim() ? <span className="ml-1 text-xs font-normal text-muted-foreground">· akun: {i.accountName}</span> : null}
                  </p>
                  <p className="text-sm text-foreground/80">{i.moduleTitle} · <span className="text-marine">Modul mandiri</span></p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Nilai kuis akhir {i.score ?? "-"}% · lulus {fmt(i.passedAt)} · diajukan {fmt(i.submittedAt)}
                  </p>
                  {i.identityChanged && i.status !== "approved" ? (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      <AlertTriangle className="h-3 w-3" /> Identitas diperbarui peserta saat mengajukan — periksa dengan teliti
                    </p>
                  ) : null}
                  <IdentityGrid i={i} />
                  {i.decisionNote ? <p className="mt-1.5 text-xs text-foreground/80"><span className="font-semibold">Catatan:</span> {i.decisionNote}</p> : null}
                  {i.decidedAt && i.decidedBy ? <p className="mt-0.5 text-xs text-muted-foreground">Diputuskan {i.decidedBy} · {fmt(i.decidedAt)}</p> : null}
                  {i.certificateNumber ? <p className="mt-1 font-mono text-xs text-navy">{i.certificateNumber}</p> : null}
                </div>
              </div>
              {decidable(i) ? (
                <div className="flex shrink-0 gap-2">
                  <button type="button" disabled={busy} onClick={() => { if (confirmApprove(i)) decideM.mutate({ item: i, decision: "approve", note: null }); }}
                    className="inline-flex items-center gap-1 rounded-lg bg-marine px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Setujui &amp; terbitkan
                  </button>
                  <button type="button" disabled={busy} onClick={() => { setFixFor(fixFor === i.id ? null : i.id); setNote(""); }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-50">
                    <PencilLine className="h-3.5 w-3.5" /> Minta perbaikan data
                  </button>
                </div>
              ) : i.mine && i.status === "pending_review" ? <p className="text-xs text-muted-foreground">Menunggu keputusan Approver/Admin lain</p> : null}
            </div>
            {fixFor === i.id ? (
              <div className="mt-3 space-y-2 border-t border-border pt-3">
                <label className="block text-xs font-semibold text-navy">
                  Data yang perlu diperbaiki peserta (minimal 5 karakter)
                  <textarea className="mt-1 w-full rounded-lg border border-border px-2 py-1.5 text-sm font-normal" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: NIP tidak sesuai data kepegawaian; gelar akademik belum dicantumkan." />
                </label>
                <button type="button" disabled={busy || note.trim().length < 5} onClick={() => decideM.mutate({ item: i, decision: "data_fix", note: note.trim() })}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Kirim permintaan perbaikan</button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <Pager {...paged} />
    </div>
  );
}

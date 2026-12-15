// Konsol Kurasi -> Asisten AI (kurikulum 4.1 "AI Log", CATATAN 2ed; migration 20261215010000):
// provider status of this server, on/off switch and daily limit (Approver/Admin, audited),
// usage counts and the latest questions with mode, reason, answer and sources.
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MessageSquareText, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Pager } from "@/components/governance/Pager";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { usePagedList } from "@/lib/governance/usePagedList";
import { listAssistantLogs, setAssistantSettings, type AssistantLogItem } from "@/lib/assistant/assistant.functions";
import { reasonText } from "@/lib/assistant/answer";

export const Route = createFileRoute("/governance/assistant")({
  head: () => ({ meta: [{ title: "Asisten AI — Konsol Kurasi" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AssistantConsolePage,
});

const KEY = ["governance", "ai-assistant"] as const;
const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
type Filter = "all" | "ai" | "sources";

function modeBadge(l: AssistantLogItem) {
  if (l.status === "pending") return <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">Belum selesai</span>;
  return l.mode === "ai"
    ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">Dijawab AI</span>
    : <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">Sumber saja</span>;
}

function AssistantConsolePage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listAssistantLogs);
  const setFn = useServerFn(setAssistantSettings);
  // Not refreshed every 30 s like other console queues: this list is read on demand.
  const q = useQuery({ queryKey: KEY, queryFn: () => listFn(), staleTime: 30_000, refetchInterval: false });
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState("");
  useEffect(() => { if (q.data) setLimit(String(q.data.dailyLimit)); }, [q.data?.dailyLimit]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = (q.data?.items ?? []).filter((l) => filter === "all" || l.mode === filter);
  const paged = usePagedList(items, filter);
  const save = useMutation({
    mutationFn: (v: { enabled: boolean; dailyLimit: number }) => setFn({ data: v }),
    onSuccess: (r) => {
      toast.success(r.enabled ? `Asisten aktif, jatah ${r.dailyLimit} pertanyaan per akun per hari.` : "Asisten dinonaktifkan untuk semua pengguna.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  const limitNum = Number(limit);
  const limitValid = Number.isInteger(limitNum) && limitNum >= 1 && limitNum <= 200;
  const aiCount = (q.data?.items ?? []).filter((l) => l.mode === "ai").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-navy">
            <MessageSquareText className="h-6 w-6 text-marine" /> Asisten AI
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Asisten BARUNA menjawab hanya dari konten yang sudah terbit, dengan sumber bernomor. Setiap pertanyaan tercatat di sini
            beserta modenya: dijawab AI, atau sumber saja (AI belum diatur, gagal, atau tidak ada sumber yang cocok).
          </p>
        </div>
        <button type="button" onClick={() => void q.refetch()} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted">
          <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Segarkan
        </button>
      </div>

      {q.isError ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}
      {q.isLoading ? <LoadingSkeleton /> : null}

      {q.data ? (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Layanan AI di server ini</p>
              <p className={`mt-1 text-lg font-bold ${q.data.aiConfigured ? "text-emerald-700" : "text-muted-foreground"}`}>
                {q.data.aiConfigured ? `${q.data.provider} · ${q.data.model}` : "Mode tanpa AI"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {q.data.aiConfigured
                  ? "Diatur lewat pengaturan server (AI_PROVIDER, AI_API_KEY). Kunci tidak pernah ditampilkan."
                  : "AI_PROVIDER/AI_API_KEY belum diisi di server. Pengguna mendapat sumber dan kutipan yang paling relevan."}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status dan jatah harian</p>
              <p className={`mt-1 text-lg font-bold ${q.data.enabled ? "text-emerald-700" : "text-muted-foreground"}`}>{q.data.enabled ? "Aktif" : "Nonaktif"}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="text-xs text-muted-foreground" htmlFor="ai-limit">Pertanyaan per akun per hari</label>
                <input id="ai-limit" type="number" min={1} max={200} value={limit} onChange={(e) => setLimit(e.target.value)}
                  className="w-20 rounded-lg border border-border px-2 py-1 text-sm" />
                <button type="button" disabled={save.isPending || !limitValid || limitNum === q.data.dailyLimit}
                  onClick={() => save.mutate({ enabled: q.data!.enabled, dailyLimit: limitNum })}
                  className="rounded-lg bg-marine px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50">Simpan</button>
              </div>
              <button type="button" disabled={save.isPending} onClick={() => save.mutate({ enabled: !q.data!.enabled, dailyLimit: q.data!.dailyLimit })}
                className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                  q.data.enabled ? "border border-red-300 text-red-700 hover:bg-red-50" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}>
                {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {q.data.enabled ? "Nonaktifkan asisten" : "Aktifkan asisten"}
              </button>
            </div>
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pemakaian</p>
              <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
                <div><dt className="text-[11px] text-muted-foreground">Hari ini</dt><dd className="text-xl font-bold text-navy">{q.data.today}</dd></div>
                <div><dt className="text-[11px] text-muted-foreground">7 hari</dt><dd className="text-xl font-bold text-navy">{q.data.last7Days}</dd></div>
                <div><dt className="text-[11px] text-muted-foreground">Total</dt><dd className="text-xl font-bold text-navy">{q.data.total}</dd></div>
              </dl>
              <p className="mt-1 text-xs text-muted-foreground">Dari {q.data.items.length} catatan terakhir: {aiCount} dijawab AI.</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {([["all", "Semua"], ["ai", "Dijawab AI"], ["sources", "Sumber saja"]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setFilter(v)}
                className={`rounded-full px-3 py-1 font-semibold ${filter === v ? "bg-marine text-white" : "border border-border bg-white text-navy hover:border-marine/40"}`}>
                {label}
              </button>
            ))}
          </div>

          {items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Belum ada pertanyaan.</p>
          ) : (
            <ul className="space-y-3">
              {paged.pageItems.map((l) => (
                <li key={l.id} className="rounded-2xl border border-border bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-navy">{l.name ?? "(akun dihapus)"}</p>
                      <p className="text-xs text-muted-foreground">{l.email ?? "-"}</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>{dateFmt.format(new Date(l.createdAt))}</p>
                      {l.latencyMs != null ? <p>{(l.latencyMs / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} detik</p> : null}
                    </div>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm text-foreground/90"><span className="font-semibold">Pertanyaan:</span> {l.question}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    {modeBadge(l)}
                    {l.questionMasked ? <span className="rounded-full bg-muted px-2 py-0.5 text-navy">Data pribadi disamarkan</span> : null}
                    {l.model ? <span className="rounded-full bg-muted px-2 py-0.5 text-navy">{l.provider} · {l.model}</span> : null}
                    {l.inputTokens != null ? <span className="rounded-full bg-muted px-2 py-0.5 text-navy">{l.inputTokens} + {l.outputTokens ?? 0} token</span> : null}
                  </div>
                  {l.reason ? <p className="mt-2 text-xs text-slate-600">{reasonText(l.reason)}</p> : null}
                  {l.errorDetail ? <p className="mt-1 break-words text-xs text-red-700">Rincian: {l.errorDetail}</p> : null}
                  {l.answer ? <p className="mt-2 whitespace-pre-line text-sm text-foreground/90"><span className="font-semibold">Jawaban:</span> {l.answer}</p> : null}
                  {l.sources.length ? (
                    <ol className="mt-2 space-y-0.5 text-xs text-slate-700">
                      {l.sources.map((s) => (
                        <li key={s.n}>[{s.n}] <a href={s.url} target="_blank" rel="noreferrer" className="text-marine hover:underline">{s.title}</a></li>
                      ))}
                    </ol>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <Pager {...paged} />
        </>
      ) : null}
    </div>
  );
}

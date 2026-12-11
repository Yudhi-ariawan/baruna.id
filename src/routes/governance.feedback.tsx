// Saran Uji Coba (sementara, uji internal kantor; CATATAN 2dw, migrasi 20261211010000):
// saran yang dikirim peserta saat menunggu persetujuan sertifikat, dengan nama dan email
// akun pengirim, ekspor CSV, dan sakelar popup. Setelah uji selesai, matikan popup.
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2, MessageSquareText, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Pager } from "@/components/governance/Pager";
import { usePagedList } from "@/lib/governance/usePagedList";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { downloadCsv } from "@/lib/reports/management-report";
import { listLmsFeedback, setLmsFeedbackPopup } from "@/lib/learning/lms-feedback.functions";
import { FEEDBACK_AREAS, areaLabel, averageRating, deviceLabel, feedbackCsv, nearestRatingLabel, ratingDistribution, ratingLabel } from "@/lib/learning/lms-feedback";

export const Route = createFileRoute("/governance/feedback")({
  head: () => ({ meta: [{ title: "Saran Uji Coba — Konsol Kurasi" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: FeedbackPage,
});

const KEY = ["governance", "lms-feedback"] as const;
const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

function FeedbackPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listLmsFeedback);
  const toggleFn = useServerFn(setLmsFeedbackPopup);
  const q = useQuery({ queryKey: KEY, queryFn: () => listFn(), staleTime: 15_000 });
  const items = q.data?.items ?? [];
  const paged = usePagedList(items, "all");
  const toggleM = useMutation({
    mutationFn: (enabled: boolean) => toggleFn({ data: { enabled } }),
    onSuccess: (r) => {
      toast.success(r.enabled ? "Popup saran dinyalakan." : "Popup saran dimatikan. Peserta tidak lagi diminta saran.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  const avg = averageRating(items);
  const areaCounts = FEEDBACK_AREAS.map((a) => ({ ...a, n: items.filter((i) => i.problemArea === a.value).length })).filter((a) => a.n > 0);
  const exportCsv = () => {
    const now = new Date().toISOString();
    downloadCsv(`saran-uji-coba-lms-${now.slice(0, 10)}.csv`, feedbackCsv(items, now));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-navy">
            <MessageSquareText className="h-6 w-6 text-marine" /> Saran Uji Coba
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">Sementara</span>
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Saran peserta uji internal tentang LMS BARUNA, dikirim lewat popup saat mereka menunggu persetujuan sertifikat. Nama dan email
            diambil dari akun yang login. Setelah uji selesai, matikan popup di bawah ini.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void q.refetch()} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted">
            <RefreshCw className="h-3.5 w-3.5" /> Segarkan
          </button>
          <button type="button" disabled={!items.length} onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-3 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50">
            <Download className="h-3.5 w-3.5" /> Ekspor CSV
          </button>
        </div>
      </div>

      {q.isError ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}
      {q.isLoading ? <LoadingSkeleton /> : null}

      {q.data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Popup saran ke peserta</p>
              <p className={`mt-1 text-lg font-bold ${q.data.popupEnabled ? "text-emerald-700" : "text-muted-foreground"}`}>
                {q.data.popupEnabled ? "Menyala" : "Mati"}
              </p>
              {q.data.canToggle ? (
                <button type="button" disabled={toggleM.isPending} onClick={() => toggleM.mutate(!q.data!.popupEnabled)}
                  className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                    q.data.popupEnabled ? "border border-red-300 text-red-700 hover:bg-red-50" : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}>
                  {toggleM.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {q.data.popupEnabled ? "Matikan popup" : "Nyalakan popup"}
                </button>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">Hanya Approver/Admin yang bisa mengubah.</p>
              )}
            </div>
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Jumlah saran</p>
              <p className="mt-1 text-2xl font-bold text-navy">{q.data.total}</p>
            </div>
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Rata-rata penilaian</p>
              <p className="mt-1 flex items-baseline gap-1.5 text-2xl font-bold text-navy">
                {avg === null ? "-" : avg.toLocaleString("id-ID")}
                <span className="text-sm font-normal text-muted-foreground">dari 5</span>
              </p>
              {avg !== null ? <p className="text-xs font-semibold text-marine">Kategori: {nearestRatingLabel(avg)}</p> : null}
            </div>
          </div>

          {items.length ? (
            // How many people chose each point of the 1-5 scale.
            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sebaran penilaian</p>
              <ul className="space-y-1.5">
                {ratingDistribution(items).map((r) => {
                  const pct = Math.round((r.n / items.length) * 100);
                  return (
                    <li key={r.value} className="flex items-center gap-3 text-sm">
                      <span className="w-32 shrink-0 text-xs font-semibold text-navy">{r.value} - {r.label}</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <div className="h-full rounded-full bg-marine" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-28 shrink-0 whitespace-nowrap text-right text-xs text-muted-foreground"><b className="text-navy">{r.n}</b> orang · {pct}%</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {areaCounts.length ? (
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="font-semibold text-muted-foreground">Bagian bermasalah:</span>
              {areaCounts.map((a) => (
                <span key={a.value} className="rounded-full border border-border bg-white px-2.5 py-0.5 text-navy">{a.label} · <b>{a.n}</b></span>
              ))}
            </div>
          ) : null}

          {items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Belum ada saran yang masuk.</p>
          ) : (
            <ul className="space-y-3">
              {paged.pageItems.map((f) => (
                <li key={f.id} className="rounded-2xl border border-border bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-navy">{f.name ?? "-"}</p>
                      <p className="text-xs text-muted-foreground">{f.email ?? "-"}{f.moduleTitle ? <> · {f.moduleTitle}</> : null}</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p className="font-semibold text-navy">{ratingLabel(f.rating)}</p>
                      <p>{dateFmt.format(new Date(f.createdAt))}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    {f.problemArea ? <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">{areaLabel(f.problemArea)}</span> : null}
                    {f.device ? <span className="rounded-full bg-muted px-2 py-0.5 text-navy">{deviceLabel(f.device)}</span> : null}
                  </div>
                  {f.problem ? <p className="mt-2 whitespace-pre-line text-sm text-foreground/90"><span className="font-semibold">Kendala:</span> {f.problem}</p> : null}
                  {f.suggestion ? <p className="mt-1 whitespace-pre-line text-sm text-foreground/90"><span className="font-semibold">Saran:</span> {f.suggestion}</p> : null}
                  {!f.problem && !f.suggestion ? <p className="mt-1 text-xs italic text-muted-foreground">Hanya memberi penilaian.</p> : null}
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

// TNA list on the Permintaan Pelatihan page (Slide 25): Operators/Admins create and
// prepare TNAs, Approvers/Admins see the ones waiting for their approval.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardCheck, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { listTna, toFriendlyTnaError } from "@/lib/governance/tna.functions";
import { TnaCreateForm } from "./TnaCreateForm";
import { PRIORITY_LABEL, RECOMMENDATION_SHORT, TNA_STATUS_LABEL, TNA_STATUS_STYLE } from "./labels";

export function TnaListSection() {
  const fetchList = useServerFn(listTna);
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ["governance", "tna", "list"], queryFn: () => fetchList(), staleTime: 15_000 });
  const items = q.data?.items ?? [];
  const waiting = items.filter((t) => t.status === "submitted" && !t.mine).length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
          <ClipboardCheck className="h-4 w-4 text-marine" /> Training Needs Analysis (TNA)
          {q.data?.canDecide && waiting > 0 ? (
            <span className="rounded-full bg-badge-workshop/15 px-2 py-0.5 text-[11px] text-badge-workshop">{waiting} menunggu persetujuan</span>
          ) : null}
        </h2>
        {q.data?.canAuthor && !creating ? (
          <Button size="sm" onClick={() => setCreating(true)} className="bg-navy text-white hover:bg-navy/90">
            <Plus className="mr-1 h-4 w-4" /> Buat TNA
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        Permintaan yang sudah selesai direview dikelompokkan ke dalam TNA, dianalisis, lalu diberi rekomendasi: arahkan ke program yang ada,
        buat program baru, atau tutup. Rekomendasi disetujui Approver/Admin lain sebelum ditindaklanjuti.
      </p>
      {creating ? <TnaCreateForm onCancel={() => setCreating(false)} /> : null}
      {q.isLoading ? (
        <LoadingSkeleton />
      ) : q.isError ? (
        <p className="text-sm text-destructive">{toFriendlyTnaError((q.error as Error).message)}</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-white p-6 text-center text-sm text-muted-foreground">Belum ada TNA.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white p-4">
              <div className="min-w-0">
                <p className="truncate font-semibold text-navy">{t.title}</p>
                <p className="text-xs text-muted-foreground">
                  {t.reference} · {t.requestCount} permintaan
                  {t.recommendation ? ` · ${RECOMMENDATION_SHORT[t.recommendation]}` : ""}
                  {t.priority ? ` · prioritas ${PRIORITY_LABEL[t.priority].toLowerCase()}` : ""}
                  {t.createdBy ? ` · disusun ${t.mine ? "Anda" : t.createdBy}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TNA_STATUS_STYLE[t.status]}`}>{TNA_STATUS_LABEL[t.status]}</span>
                <Link
                  to="/governance/tna/$id"
                  params={{ id: t.id }}
                  className="rounded-lg border border-marine px-3 py-1.5 text-xs font-semibold text-marine hover:bg-marine hover:text-white"
                >
                  Buka
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

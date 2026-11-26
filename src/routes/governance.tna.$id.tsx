// Training Needs Analysis page (PB-ACA-06, Slide 25; migrations 20261126010000 and
// 20261126020000): the grouped requests, the TNA record and recommendation, the
// approval by another Approver/Admin, and the follow-up after approval.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle } from "lucide-react";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { TnaDecisionPanel } from "@/components/governance/tna/TnaDecisionPanel";
import { TnaForm } from "@/components/governance/tna/TnaForm";
import { TnaOutcomePanel } from "@/components/governance/tna/TnaOutcomePanel";
import { TnaRequestsPanel } from "@/components/governance/tna/TnaRequestsPanel";
import { TNA_STATUS_LABEL, TNA_STATUS_STYLE } from "@/components/governance/tna/labels";
import { getTna, toFriendlyTnaError } from "@/lib/governance/tna.functions";

export const Route = createFileRoute("/governance/tna/$id")({
  head: () => ({ meta: [{ title: "Training Needs Analysis — Konsol Kurasi BARUNA" }] }),
  component: TnaPage,
});

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "";

function TnaPage() {
  const { id } = Route.useParams();
  const fetchTna = useServerFn(getTna);
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["governance", "tna", "detail", id], queryFn: () => fetchTna({ data: { id } }) });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["governance", "tna"] });
    void queryClient.invalidateQueries({ queryKey: ["governance", "training-needs"] });
  };

  if (q.isLoading) return <LoadingSkeleton />;
  if (q.isError) return <p className="text-sm text-destructive">{toFriendlyTnaError((q.error as Error).message)}</p>;
  const tna = q.data;
  if (!tna) return <p className="text-sm">TNA tidak ditemukan.</p>;
  const problem = tna.problem ? toFriendlyTnaError(tna.problem) : null;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/governance/training-needs" className="text-xs text-primary hover:underline">← Permintaan Pelatihan</Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="font-display text-2xl font-bold text-navy">{tna.title}</h1>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TNA_STATUS_STYLE[tna.status]}`}>{TNA_STATUS_LABEL[tna.status]}</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {tna.reference} · disusun {tna.mine ? "Anda" : (tna.createdBy ?? "-")} · {fmt(tna.createdAt)}
          {tna.submittedAt ? ` · diajukan ${fmt(tna.submittedAt)}` : ""}
          {tna.decidedAt ? ` · keputusan terakhir ${tna.decidedBy ?? ""} ${fmt(tna.decidedAt)}` : ""}
        </p>
      </div>

      {tna.status === "returned" && tna.decisionNote ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <b>Dikembalikan oleh {tna.decidedBy ?? "pemutus"}:</b> {tna.decisionNote}
        </p>
      ) : null}
      {tna.status === "withdrawn" && tna.withdrawnReason ? (
        <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm"><b>Ditarik:</b> {tna.withdrawnReason}</p>
      ) : null}
      {problem && (tna.canEdit || tna.status === "submitted") ? (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{tna.status === "submitted" ? "Belum bisa disetujui: " : "Belum bisa diajukan: "}{problem}</span>
        </p>
      ) : null}

      <Section title="1. Permintaan yang dikelompokkan (Candidate Training Need)">
        <TnaRequestsPanel tna={tna} onChanged={refresh} />
      </Section>

      <Section title="2. Analisis kebutuhan dan rekomendasi">
        {/* Remount on every server change so the form shows what is stored. */}
        <TnaForm key={tna.updatedAt} tna={tna} onChanged={refresh} />
      </Section>

      {tna.status === "approved" ? (
        <Section title="3. Tindak lanjut">
          <p className="mb-2 text-xs text-muted-foreground">
            Disetujui {tna.decidedBy ?? ""} {fmt(tna.decidedAt)}{tna.decisionNote ? ` — ${tna.decisionNote}` : ""}
          </p>
          <TnaOutcomePanel tnaId={tna.id} />
        </Section>
      ) : tna.status !== "withdrawn" ? (
        <Section title="3. Persetujuan rekomendasi">
          <TnaDecisionPanel tna={tna} onChanged={refresh} />
          {tna.status !== "submitted" && !tna.canWithdraw ? (
            <p className="text-xs text-muted-foreground">Penyusun mengajukan TNA ini setelah lengkap; persetujuan oleh Approver/Admin lain.</p>
          ) : null}
        </Section>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-white p-4">
      <h2 className="text-sm font-bold text-navy">{title}</h2>
      {children}
    </section>
  );
}

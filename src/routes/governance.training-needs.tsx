import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardList, Info, UserCheck } from "lucide-react";
import { listReviewSubjects } from "@/lib/governance/governance-ops.functions";
import { listMyReviewQueue } from "@/lib/governance/governance.functions";
import { listTrainingNeedStages } from "@/lib/governance/workflow-sla.functions";
import { useConsoleAccess } from "@/components/baruna/console/useConsoleAccess";
import { StageSlaLine } from "@/components/governance/WorkflowStatus";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { TnaListSection } from "@/components/governance/tna/TnaListSection";

// Request a Training (Slide 12, 25): the only submission kind that still uses the
// generic review flow — Operator/Admin/Approver check completeness and assign a
// reviewer, the reviewer gives a recommendation, an Operator groups reviewed requests
// into a TNA with a recommendation, and another Approver/Admin approves it. Expert,
// module and Knowledge Hub submissions have their own verification menus.
export const Route = createFileRoute("/governance/training-needs")({
  head: () => ({ meta: [{ title: "Permintaan Pelatihan — Konsol Kurasi BARUNA" }] }),
  component: TrainingNeedsPage,
});

const STATUS_LABEL: Record<string, string> = {
  pending: "Menunggu penugasan",
  under_review: "Sedang ditinjau",
  decision_pending: "Menunggu keputusan",
  approved: "Disetujui",
  rejected: "Ditolak",
  withdrawn: "Ditarik",
  archived: "Diarsipkan",
};

function TrainingNeedsPage() {
  const access = useConsoleAccess();
  const canDecide = Boolean(access.data?.menus.trainingNeeds.decide);
  // Operators see every request too: they check completeness, assign reviewers and prepare TNAs.
  const canSeeAll = canDecide || Boolean(access.data?.menus.trainingNeeds.operate);
  const listFn = useServerFn(listReviewSubjects);
  const queueFn = useServerFn(listMyReviewQueue);

  const allQ = useQuery({
    queryKey: ["governance", "training-needs", "all"],
    queryFn: () => listFn({ data: { kind: "training_need" } }),
    enabled: canSeeAll,
  });
  const mineQ = useQuery({
    queryKey: ["governance", "training-needs", "assigned"],
    queryFn: () => queueFn(),
    enabled: Boolean(access.data?.menus.trainingNeeds.read),
  });
  const assigned = (mineQ.data ?? []).filter((row) => {
    const subject = Array.isArray(row.review_subjects) ? row.review_subjects[0] : row.review_subjects;
    return subject?.kind === "training_need";
  });
  // Stage and SLA per request (RLS: approver/admin see all, a reviewer only theirs).
  const stagesFn = useServerFn(listTrainingNeedStages);
  const stagesQ = useQuery({
    queryKey: ["governance", "training-needs", "stages"],
    queryFn: () => stagesFn(),
    enabled: Boolean(access.data?.menus.trainingNeeds.read),
    staleTime: 30_000,
  });
  const stages = stagesQ.data ?? {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy">Permintaan Pelatihan</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Kebutuhan pelatihan dari individu, instansi, atau mitra (Request a Training). Reviewer memberi review substansi,
          Operator menyusun TNA dan rekomendasinya, lalu Approver atau Administrator lain menyetujuinya.
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs text-foreground/80">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-marine" />
        <p>
          Alur Slide 25: Operator cek kelengkapan dan menugaskan reviewer → reviewer memberi review substansi → Operator
          mengelompokkan permintaan serupa ke TNA dan memberi rekomendasi → Approver/Admin lain menyetujui → pemohon diarahkan
          ke program yang ada, dibuatkan draf program baru, atau permintaannya ditutup dengan alasan.
        </p>
      </div>

      <TnaListSection />

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
          <UserCheck className="h-4 w-4 text-marine" /> Ditugaskan kepada saya
        </h2>
        {mineQ.isLoading ? (
          <LoadingSkeleton />
        ) : mineQ.isError ? (
          <p className="text-sm text-destructive">{(mineQ.error as Error).message}</p>
        ) : assigned.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-white p-6 text-center text-sm text-muted-foreground">
            Tidak ada permintaan pelatihan yang ditugaskan kepada Anda.
          </p>
        ) : (
          <ul className="space-y-2">
            {assigned.map((row) => {
              const subject = Array.isArray(row.review_subjects) ? row.review_subjects[0] : row.review_subjects;
              return (
                <li key={row.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white p-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy">{subject?.title ?? "(tanpa judul)"}</p>
                    <p className="text-xs text-muted-foreground">
                      {stages[row.subject_id] ? (
                        <StageSlaLine stage={stages[row.subject_id]} />
                      ) : (
                        (STATUS_LABEL[subject?.current_status ?? ""] ?? subject?.current_status)
                      )}
                      {row.due_at ? ` · batas review ${new Date(row.due_at).toLocaleString("id-ID")}` : ""}
                      {row.conflict_of_interest_declared ? " · konflik kepentingan dinyatakan" : ""}
                    </p>
                  </div>
                  <Link
                    to="/governance/subject/$id"
                    params={{ id: row.subject_id }}
                    className="shrink-0 rounded-lg bg-marine px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy"
                  >
                    Beri Rekomendasi
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {canSeeAll ? (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-navy">
            <ClipboardList className="h-4 w-4 text-marine" /> Semua permintaan pelatihan
          </h2>
          {allQ.isLoading ? (
            <LoadingSkeleton />
          ) : allQ.isError ? (
            <p className="text-sm text-destructive">{(allQ.error as Error).message}</p>
          ) : (allQ.data ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-white p-6 text-center text-sm text-muted-foreground">
              Belum ada permintaan pelatihan yang diajukan.
            </p>
          ) : (
            <ul className="space-y-2">
              {(allQ.data ?? []).map((subject) => (
                <li key={subject.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-white p-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy">{subject.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {stages[subject.id] ? (
                        <StageSlaLine stage={stages[subject.id]} />
                      ) : (
                        <>
                          {STATUS_LABEL[subject.current_status] ?? subject.current_status} · diperbarui{" "}
                          {new Date(subject.updated_at).toLocaleString("id-ID")}
                        </>
                      )}
                    </p>
                  </div>
                  <Link
                    to="/governance/subjects/$id"
                    params={{ id: subject.id }}
                    className="shrink-0 rounded-lg border border-marine px-3 py-1.5 text-xs font-semibold text-marine hover:bg-marine hover:text-white"
                  >
                    Buka
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}

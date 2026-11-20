// Duplicate Check of a training request for its reviewer and decider (Slide 25:
// "Duplicate Check -> Sudah ada program serupa? -> Link ke Course Offering existing",
// "Kelompokkan Kebutuhan"; FB-05). Shows what was found when the request was sent
// (kept for the audit trail) and what is similar now.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Copy, ExternalLink } from "lucide-react";
import { getTrainingRequestDuplicateCheck, type SimilarRequest } from "@/lib/duplicates/duplicate-check.functions";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";

const STATUS: Record<string, string> = { pending: "menunggu penugasan", under_review: "sedang ditinjau", decision_pending: "menunggu keputusan" };
const pct = (n: number) => `${Math.round(n * 100)}% mirip`;

function Requests({ rows, label }: { rows: SimilarRequest[]; label: string }) {
  if (!rows.length) return null;
  return (
    <div>
      <p className="font-semibold text-navy">{label}</p>
      <ul className="mt-1 space-y-1">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-2">
            <Link to="/governance/subjects/$id" params={{ id: r.id }} className="font-semibold text-marine underline">{r.title}</Link>
            <span className="text-muted-foreground">{STATUS[r.status] ?? r.status} · {pct(r.similarity)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TrainingDuplicateCheckPanel({ subjectId }: { subjectId: string }) {
  const fn = useServerFn(getTrainingRequestDuplicateCheck);
  const q = useQuery({
    queryKey: ["governance", "duplicate-check", subjectId],
    queryFn: () => fn({ data: { subjectId } }),
    staleTime: 60_000,
  });
  if (q.isLoading) return <LoadingSkeleton />;
  if (q.isError) return <p className="text-xs text-destructive">{(q.error as Error).message}</p>;
  if (!q.data) return <p className="text-xs text-muted-foreground">Cek duplikat membutuhkan migrasi 20261120030000.</p>;
  const { current, atSubmission } = q.data;
  const empty = !current.programs.length && !current.mine.length && !current.others.length;
  return (
    <div className="space-y-3 text-xs">
      {empty ? (
        <p className="flex items-center gap-1.5 text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Tidak ada program tayang atau permintaan lain yang mirip.</p>
      ) : null}
      {current.programs.length ? (
        <div>
          <p className="font-semibold text-navy">Program BARUNA yang mirip (bisa ditautkan atau dirujuk ke pemohon)</p>
          <ul className="mt-1 space-y-1">
            {current.programs.map((p) => (
              <li key={p.code} className="flex flex-wrap items-center gap-x-2">
                <Link to="/academy/course/$offeringId" params={{ offeringId: p.code }} target="_blank" className="inline-flex items-center gap-1 font-semibold text-marine underline">
                  {p.title} <ExternalLink className="h-3 w-3" />
                </Link>
                <span className="text-muted-foreground">{p.code} · {pct(p.similarity)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Requests rows={current.mine} label="Permintaan lain dari pemohon yang sama (masih diproses)" />
      <Requests rows={current.others} label="Permintaan serupa dari pemohon lain (bisa dikelompokkan)" />
      {atSubmission?.checkedAt ? (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <Copy className="h-3.5 w-3.5" />
          Saat dikirim ({new Date(atSubmission.checkedAt).toLocaleString("id-ID")}): {atSubmission.programs.length} program mirip,{" "}
          {atSubmission.mine.length} permintaan lain dari pemohon yang sama.
        </p>
      ) : null}
    </div>
  );
}

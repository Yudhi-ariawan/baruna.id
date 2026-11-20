// Early duplicate warning on the Request a Training wizard (Slide 25 "Duplicate Check ->
// Sudah ada program serupa?"; FB-05). Advisory: similar programs can be opened instead,
// and a similar request of one's own is linked. Only an identical topic of an own
// request still in process is refused, by the database, when the request is sent.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { useDebounced } from "@/hooks/use-debounced";
import { checkTrainingRequestSimilar } from "@/lib/duplicates/duplicate-check.functions";

const STATUS: Record<string, string> = { pending: "waiting for review", under_review: "under review", decision_pending: "awaiting decision" };

export function SimilarTrainingWarning({ title, enabled }: { title: string; enabled: boolean }) {
  const q = useDebounced(title.trim(), 600);
  const fn = useServerFn(checkTrainingRequestSimilar);
  const res = useQuery({
    queryKey: ["duplicates", "training-request", q],
    queryFn: () => fn({ data: { title: q } }),
    enabled: enabled && q.length >= 3,
    staleTime: 60_000,
  });
  const d = res.data;
  if (!d || (!d.mine.length && !d.programs.length)) return null;
  const exact = d.mine.some((m) => m.similarity === 1);
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 sm:col-span-2" role="status">
      <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" /> Similar training already exists</p>
      {d.programs.length ? (
        <div className="mt-2">
          <p>These BARUNA programs look similar. Check them first; you may not need a new training:</p>
          <ul className="mt-1 space-y-0.5">
            {d.programs.map((p) => (
              <li key={p.code}>
                <Link to="/academy/course/$offeringId" params={{ offeringId: p.code }} target="_blank" className="inline-flex items-center gap-1 font-semibold text-marine underline">
                  {p.title} <ExternalLink className="h-3 w-3" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {d.mine.length ? (
        <div className="mt-2">
          <p>
            {exact
              ? "You already have a request with this topic that is still being processed. It cannot be sent twice; open it instead:"
              : "You already have a similar request that is still being processed:"}
          </p>
          <ul className="mt-1 space-y-0.5">
            {d.mine.map((m) => (
              <li key={m.id}>
                <Link to="/academy/training-requests/$id" params={{ id: m.id }} className="font-semibold text-marine underline">{m.title}</Link>
                <span className="text-amber-900/80"> ({STATUS[m.status] ?? m.status})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

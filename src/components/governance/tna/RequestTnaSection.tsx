// On a Request a Training page: the TNA this request belongs to, or (for an
// Operator/Admin) a button to start a TNA from it. Approval of a request happens
// only through its TNA (Slide 25).
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getTnaForRequest, listTna, toFriendlyTnaError } from "@/lib/governance/tna.functions";
import { TnaCreateForm } from "./TnaCreateForm";
import { RECOMMENDATION_SHORT, TNA_STATUS_LABEL, TNA_STATUS_STYLE } from "./labels";

const OPEN = ["pending", "under_review", "decision_pending"];

export function RequestTnaSection({ subject }: { subject: { id: string; title: string; current_status: string } }) {
  const fetchTna = useServerFn(getTnaForRequest);
  const fetchList = useServerFn(listTna);
  const [creating, setCreating] = useState(false);
  const tnaQ = useQuery({ queryKey: ["governance", "tna", "for-request", subject.id], queryFn: () => fetchTna({ data: { subjectId: subject.id } }) });
  const listQ = useQuery({ queryKey: ["governance", "tna", "list"], queryFn: () => fetchList(), staleTime: 15_000 });

  if (tnaQ.isLoading) return <p className="text-xs text-muted-foreground">Memuat TNA…</p>;
  if (tnaQ.isError) return <p className="text-xs text-destructive">{toFriendlyTnaError((tnaQ.error as Error).message)}</p>;
  const tna = tnaQ.data;
  if (tna) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p>
          Permintaan ini ada di <b>{tna.reference}</b> — {tna.title}
          {tna.recommendation ? <> · rekomendasi: {RECOMMENDATION_SHORT[tna.recommendation]}</> : null}
        </p>
        <span className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TNA_STATUS_STYLE[tna.status]}`}>{TNA_STATUS_LABEL[tna.status]}</span>
          <Link to="/governance/tna/$id" params={{ id: tna.id }} className="rounded-lg border border-marine px-3 py-1.5 text-xs font-semibold text-marine hover:bg-marine hover:text-white">
            Buka TNA
          </Link>
        </span>
      </div>
    );
  }
  const open = OPEN.includes(subject.current_status);
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted-foreground">
        {open
          ? "Belum masuk TNA. Setelah review substansi selesai, kelompokkan permintaan ini (bersama permintaan serupa) ke TNA untuk dianalisis dan diberi rekomendasi."
          : "Permintaan ini tidak diputuskan lewat TNA."}
      </p>
      {open && listQ.data?.canAuthor ? (
        creating ? (
          <TnaCreateForm initialRequest={{ id: subject.id, title: subject.title }} onCancel={() => setCreating(false)} />
        ) : (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-4 w-4" /> Buat TNA dari permintaan ini
          </Button>
        )
      ) : null}
    </div>
  );
}

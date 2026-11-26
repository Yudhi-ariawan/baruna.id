// The requests grouped in a TNA (Candidate Training Need). The author adds or removes
// requests while the TNA is a draft or returned.
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setTnaRequests, type TnaDetail } from "@/lib/governance/tna.functions";
import { RequestLine, TnaRequestPicker } from "./TnaRequestPicker";

type Props = { tna: TnaDetail; onChanged: () => Promise<unknown> | void };

export function TnaRequestsPanel({ tna, onChanged }: Props) {
  const setRequests = useServerFn(setTnaRequests);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const active = tna.requests.filter((r) => !r.released);
  const released = tna.requests.filter((r) => r.released);

  const change = async (add: string[], remove: string[]) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await setRequests({ data: { id: tna.id, add, remove, expectedUpdatedAt: tna.updatedAt } });
      setSelected([]);
      setAdding(false);
      toast.success(add.length ? "Permintaan ditambahkan ke TNA" : "Permintaan dikeluarkan dari TNA");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal mengubah permintaan TNA.");
    } finally {
      inFlight.current = false;
      setBusy(false);
      await onChanged();
    }
  };

  return (
    <div className="space-y-2">
      {active.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">Belum ada permintaan di TNA ini.</p>
      ) : (
        <ul className="space-y-1.5">
          {active.map((r) => (
            <li key={r.id} className="flex items-start gap-2 rounded-lg border border-border bg-white p-2.5 text-xs">
              <RequestLine request={r} />
              <Link to="/governance/subjects/$id" params={{ id: r.id }} className="shrink-0 text-marine hover:underline">Buka</Link>
              {tna.canEdit ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void change([], [r.id])}
                  aria-label={`Keluarkan ${r.title}`}
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {released.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Dilepas saat TNA ditarik: {released.map((r) => r.title).join(", ")}.
        </p>
      ) : null}
      {tna.canEdit ? (
        adding ? (
          <div className="space-y-2 rounded-xl border border-navy/20 bg-navy/[0.02] p-3">
            <TnaRequestPicker analysisId={tna.id} initialSearch={tna.title} selected={selected} onChange={setSelected} hideInThis />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => { setAdding(false); setSelected([]); }}>Batal</Button>
              <Button size="sm" disabled={busy || selected.length === 0} onClick={() => void change(selected, [])} className="bg-navy text-white hover:bg-navy/90">
                Tambahkan {selected.length || ""}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Plus className="mr-1 h-4 w-4" /> Tambah permintaan serupa
          </Button>
        )
      ) : null}
    </div>
  );
}

// Activity dates of a service request (Slide 38). Filled from the form when the
// requester gave a real date; otherwise the Operator/Admin sets them. They are
// fixed while a proposal waits for approval (the approver decides on those dates).
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setServiceRequestDates, type AdminServiceRequest } from "@/lib/admin/service-requests.functions";
import { MAX_FORM_DATE, activityDatesText, dateProblem } from "@/lib/experts/portal-services.types";

const EDITABLE = new Set(["submitted", "under_review", "expert_matching", "expert_contacted", "information_requested", "confirmed", "scheduled"]);

export function ActivityDatesSection({ request: r, canEdit, onChanged }: { request: AdminServiceRequest; canEdit: boolean; onChanged: () => Promise<void> }) {
  const save = useServerFn(setServiceRequestDates);
  const [editing, setEditing] = useState(false);
  const [startsOn, setStartsOn] = useState(r.activityStartsOn ?? "");
  const [endsOn, setEndsOn] = useState(r.activityEndsOn ?? r.activityStartsOn ?? "");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const text = activityDatesText(r.activityStartsOn, r.activityEndsOn);
  const values = r.payload.values ?? {};
  const hint = values.trainingDates || values.timeline || null;

  const submit = async () => {
    if (inFlight.current) return;
    const end = endsOn || startsOn;
    const problem = dateProblem(startsOn, "tanggal mulai") ?? dateProblem(end, "tanggal selesai");
    if (problem) return toast.error(problem);
    if (end < startsOn) return toast.error("Tanggal selesai tidak boleh sebelum tanggal mulai.");
    inFlight.current = true;
    setBusy(true);
    try {
      await save({ data: { requestId: r.id, expectedUpdatedAt: r.updatedAt, dates: { startsOn, endsOn: end } } });
      toast.success("Tanggal kegiatan disimpan", { description: "Tercatat di riwayat aktivitas; ketersediaan expert dicek terhadap tanggal ini." });
      setEditing(false);
      await onChanged();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal menyimpan tanggal.");
      await onChanged();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const editable = canEdit && EDITABLE.has(r.status);
  return (
    <section className="rounded-xl border border-border p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 font-semibold text-navy">
          <CalendarDays className="h-4 w-4 text-marine" /> Tanggal kegiatan:{" "}
          {text ? <span>{text}</span> : <span className="text-amber-700">belum ditetapkan</span>}
        </p>
        {editable && !editing && (
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setEditing(true)}>{text ? "Ubah" : "Tetapkan"}</Button>
        )}
      </div>
      {!text && hint && <p className="mt-1 text-muted-foreground">Keterangan dari pemohon: “{hint}”</p>}
      {r.status === "assignment_review" && <p className="mt-1 text-muted-foreground">Tanggal terkunci selama usulan menunggu persetujuan.</p>}
      {editing && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <DateInput label="Mulai" value={startsOn} onChange={(v) => { setStartsOn(v); if (!endsOn || endsOn < v) setEndsOn(v); }} />
          <DateInput label="Selesai" value={endsOn} min={startsOn} onChange={setEndsOn} />
          <Button size="sm" className="h-8 bg-navy text-xs text-white hover:bg-navy/90" disabled={busy} onClick={() => void submit()}>{busy ? "Menyimpan…" : "Simpan"}</Button>
          <Button size="sm" variant="ghost" className="h-8 text-xs" disabled={busy} onClick={() => setEditing(false)}>Batal</Button>
        </div>
      )}
    </section>
  );
}

export function DateInput({ label, value, onChange, min }: { label: string; value: string; onChange: (v: string) => void; min?: string }) {
  return (
    <label className="block text-[11px] font-semibold text-navy">
      {label}
      <input type="date" value={value} min={min} max={MAX_FORM_DATE} onChange={(e) => onChange(e.target.value)} className="mt-0.5 block rounded-lg border border-border px-2 py-1.5 text-xs font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
    </label>
  );
}

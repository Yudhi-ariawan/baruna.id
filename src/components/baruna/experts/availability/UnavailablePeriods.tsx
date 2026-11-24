// Dates the expert cannot take an assignment (leave, other duties). A period that
// overlaps an activity blocks proposing or approving this expert for it (Slide 38,
// decision of 23 Nov 2026). Assignments already accepted are not changed: the
// expert is told to contact the team.
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { addUnavailablePeriod, deleteUnavailablePeriod, type TrainerAvailability } from "@/lib/experts/availability.functions";
import { MAX_FORM_DATE, activityDatesText, dateProblem, serviceRequestStatusText } from "@/lib/experts/portal-services.types";

const today = () => new Date().toISOString().slice(0, 10);

export function UnavailablePeriods({ data, onChanged }: { data: TrainerAvailability; onChanged: () => Promise<void> }) {
  const add = useServerFn(addUnavailablePeriod);
  const remove = useServerFn(deleteUnavailablePeriod);
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const inFlight = useRef(false);

  const run = async (key: string, fn: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(key);
    try {
      await fn();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal menyimpan.");
    } finally {
      inFlight.current = false;
      setBusy(null);
      await onChanged();
    }
  };

  const submit = () =>
    run("add", async () => {
      const end = endsOn || startsOn;
      const problem = dateProblem(startsOn, "tanggal mulai") ?? dateProblem(end, "tanggal selesai");
      if (problem) throw new Error(problem);
      if (end < startsOn) throw new Error("Tanggal selesai tidak boleh sebelum tanggal mulai.");
      const result = await add({ data: { startsOn, endsOn: end, reason: reason.trim() || undefined } });
      setStartsOn("");
      setEndsOn("");
      setReason("");
      if (result.clashes.length) {
        toast.warning("Periode disimpan, tetapi bentrok dengan penugasan Anda", {
          description: `${result.clashes.map((c) => c.requestNumber).join(", ")} sudah berjalan pada tanggal itu. Hubungi tim BARUNA atau tolak lewat Service Requests bila belum Anda terima.`,
          duration: 10000,
        });
      } else {
        toast.success("Periode tidak tersedia disimpan", { description: "Anda tidak akan diusulkan untuk kegiatan pada tanggal tersebut." });
      }
    });

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <h2 className="font-display text-lg font-bold text-navy">Unavailable dates</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Record leave or other duties. The BARUNA team cannot propose or approve you for an activity on these dates.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <DateField label="From" value={startsOn} min={today()} onChange={(v) => { setStartsOn(v); if (!endsOn || endsOn < v) setEndsOn(v); }} />
        <DateField label="Until" value={endsOn} min={startsOn || today()} onChange={setEndsOn} />
        <label className="block min-w-[12rem] flex-1 text-xs font-semibold text-navy">
          Reason (optional, visible to the BARUNA team)
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. annual leave" className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
        </label>
        <button type="button" disabled={busy !== null} onClick={() => void submit()} className="rounded-lg bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-navy/90 disabled:opacity-60">
          {busy === "add" ? "Saving…" : "Add period"}
        </button>
      </div>

      {data.periods.length ? (
        <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
          {data.periods.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="inline-flex min-w-0 items-center gap-2">
                <CalendarOff className="h-4 w-4 shrink-0 text-destructive" />
                <span className="font-semibold text-navy">{activityDatesText(p.startsOn, p.endsOn, "en-GB")}</span>
                {p.reason && <span className="truncate text-xs text-muted-foreground">· {p.reason}</span>}
              </span>
              <button type="button" disabled={busy !== null} onClick={() => void run(p.id, async () => { await remove({ data: { periodId: p.id } }); toast.success("Periode dihapus."); })} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-60" aria-label="Delete period">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No upcoming unavailable dates.</p>
      )}

      {data.assignments.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Your upcoming assignments</h3>
          <ul className="mt-2 space-y-1 text-xs">
            {data.assignments.map((a) => (
              <li key={a.requestNumber} className="flex flex-wrap gap-2">
                <span className="font-semibold text-navy">{a.requestNumber}</span>
                <span>{activityDatesText(a.startsOn, a.endsOn, "en-GB")}</span>
                <span className="text-muted-foreground">· {serviceRequestStatusText(a.status)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function DateField({ label, value, onChange, min }: { label: string; value: string; onChange: (v: string) => void; min?: string }) {
  return (
    <label className="block text-xs font-semibold text-navy">
      {label}
      <input type="date" value={value} min={min} max={MAX_FORM_DATE} onChange={(e) => onChange(e.target.value)} className="mt-1 block rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
    </label>
  );
}

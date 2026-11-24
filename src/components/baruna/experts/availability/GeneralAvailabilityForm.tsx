// General availability of the expert (status, modes, hours, window). Shown on the
// public profile when visibility is "public"; the BARUNA team always sees it.
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AVAILABILITY_MODES, saveTrainerAvailability, type TrainerAvailability } from "@/lib/experts/availability.functions";
import { MAX_FORM_DATE, dateProblem } from "@/lib/experts/portal-services.types";

const STATUS: Array<{ value: TrainerAvailability["status"]; label: string; hint: string }> = [
  { value: "available", label: "Available", hint: "Open to new assignments." },
  { value: "limited", label: "Limited", hint: "Only some assignments; the team will check with you." },
  { value: "unavailable", label: "Unavailable", hint: "Not taking assignments for now." },
];

export function GeneralAvailabilityForm({ data, onSaved }: { data: TrainerAvailability; onSaved: () => Promise<void> }) {
  const save = useServerFn(saveTrainerAvailability);
  const [status, setStatus] = useState(data.status);
  const [modes, setModes] = useState<string[]>(data.availableModes);
  const [hours, setHours] = useState(data.hoursPerMonth == null ? "" : String(data.hoursPerMonth));
  const [from, setFrom] = useState(data.nextAvailableFrom ?? "");
  const [until, setUntil] = useState(data.availableUntil ?? "");
  const [notes, setNotes] = useState(data.notes ?? "");
  const [visibility, setVisibility] = useState(data.visibility);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const submit = async () => {
    if (inFlight.current) return;
    const bad = (from && dateProblem(from, "tanggal \"Available from\"")) || (until && dateProblem(until, "tanggal \"Available until\""));
    if (bad) return toast.error(bad);
    if (from && until && until < from) return toast.error("\"Available until\" tidak boleh sebelum \"Available from\".");
    inFlight.current = true;
    setBusy(true);
    try {
      await save({
        data: {
          status,
          modes: modes as (typeof AVAILABILITY_MODES)[number][],
          hoursPerMonth: hours === "" ? null : Number(hours),
          nextAvailableFrom: from || null,
          availableUntil: until || null,
          notes: notes.trim() || null,
          visibility,
        },
      });
      toast.success("Ketersediaan disimpan", { description: "Tim BARUNA melihatnya saat mencocokkan dan mengusulkan expert." });
      await onSaved();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal menyimpan ketersediaan.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <h2 className="font-display text-lg font-bold text-navy">General availability</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {data.saved ? "Last updated " + new Date(data.updatedAt ?? Date.now()).toLocaleDateString() : "Not saved yet. The team sees “not filled in” until you save."}
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {STATUS.map((s) => (
          <button key={s.value} type="button" onClick={() => setStatus(s.value)} className={`rounded-xl border p-3 text-left text-xs transition ${status === s.value ? "border-navy bg-navy/5" : "border-border hover:bg-muted"}`}>
            <span className="block font-bold text-navy">{s.label}</span>
            <span className="mt-0.5 block text-muted-foreground">{s.hint}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <fieldset className="text-xs">
          <legend className="font-semibold text-navy">Delivery modes</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {AVAILABILITY_MODES.map((m) => (
              <label key={m} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5">
                <input type="checkbox" checked={modes.includes(m)} onChange={() => setModes((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]))} /> {m}
              </label>
            ))}
          </div>
        </fieldset>
        <Input label="Hours per month (optional)" type="number" value={hours} onChange={(v) => setHours(v.replace(/[^0-9]/g, "").slice(0, 3))} />
        <Input label="Available from (optional)" type="date" value={from} onChange={setFrom} />
        <Input label="Available until (optional)" type="date" value={until} min={from} onChange={setUntil} />
      </div>
      <label className="mt-3 block text-xs font-semibold text-navy">
        Notes for the BARUNA team (optional)
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
      </label>
      <label className="mt-3 inline-flex items-center gap-2 text-xs text-navy">
        <input type="checkbox" checked={visibility === "public"} onChange={(e) => setVisibility(e.target.checked ? "public" : "private")} />
        Show status and modes on my public profile
      </label>
      <div className="mt-4 flex justify-end">
        <button type="button" disabled={busy} onClick={() => void submit()} className="rounded-lg bg-marine px-4 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-60">
          {busy ? "Saving…" : "Save availability"}
        </button>
      </div>
    </section>
  );
}

function Input({ label, value, onChange, type = "text", min }: { label: string; value: string; onChange: (v: string) => void; type?: string; min?: string }) {
  return (
    <label className="block text-xs font-semibold text-navy">
      {label}
      <input type={type} value={value} min={min} max={type === "date" ? MAX_FORM_DATE : undefined} onChange={(e) => onChange(e.target.value)} className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
    </label>
  );
}

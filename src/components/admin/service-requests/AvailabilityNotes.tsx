// Slide 38 "Cek Availability Expert": what the BARUNA team needs to know about one
// expert for the activity dates. Red = blocked (the expert recorded leave on those
// dates; the database refuses the proposal/approval). Amber = warnings the team
// decides on (another assignment on the same dates, outside the general window,
// general status limited/unavailable).
import { AlertTriangle, Ban, CheckCircle2 } from "lucide-react";
import type { ExpertAvailability } from "@/lib/admin/service-requests.functions";
import { activityDatesText } from "@/lib/experts/portal-services.types";

const STATUS_TEXT: Record<string, string> = {
  available: "Umumnya tersedia",
  limited: "Ketersediaan terbatas",
  unavailable: "Umumnya tidak tersedia",
  unknown: "Belum mengisi ketersediaan",
};

export function AvailabilityNotes({ availability: a, compact = false }: { availability?: Partial<ExpertAvailability> | null; compact?: boolean }) {
  if (!a) return null;
  const periods = a.periods ?? [];
  const clashes = a.clashes ?? [];
  const warnStatus = a.status === "limited" || a.status === "unavailable";
  const fine = !a.blocked && clashes.length === 0 && !a.outsideWindow && !warnStatus;
  return (
    <span className={`flex flex-col gap-0.5 text-[11px] leading-snug ${compact ? "" : "mt-1"}`}>
      {a.blocked && periods.map((p) => (
        <span key={`${p.startsOn}-${p.endsOn}`} className="inline-flex items-start gap-1 font-semibold text-destructive">
          <Ban className="mt-px h-3 w-3 shrink-0" /> Tidak tersedia {activityDatesText(p.startsOn, p.endsOn)}{p.reason ? ` (${p.reason})` : ""}
        </span>
      ))}
      {clashes.map((c) => (
        <span key={c.requestNumber} className="inline-flex items-start gap-1 text-amber-700">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> Bentrok dengan penugasan {c.requestNumber} ({activityDatesText(c.startsOn, c.endsOn)})
        </span>
      ))}
      {a.outsideWindow && (
        <span className="inline-flex items-start gap-1 text-amber-700">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> Di luar jendela ketersediaan
          {a.nextAvailableFrom ? ` (mulai ${activityDatesText(a.nextAvailableFrom)})` : ""}
          {a.availableUntil ? ` (sampai ${activityDatesText(a.availableUntil)})` : ""}
        </span>
      )}
      {(warnStatus || a.status === "unknown") && (
        <span className={`inline-flex items-start gap-1 ${warnStatus ? "text-amber-700" : "text-muted-foreground"}`}>
          {warnStatus && <AlertTriangle className="mt-px h-3 w-3 shrink-0" />} {STATUS_TEXT[a.status ?? "unknown"]}
        </span>
      )}
      {fine && a.status !== "unknown" && !a.datesMissing && (
        <span className="inline-flex items-center gap-1 text-emerald-700">
          <CheckCircle2 className="h-3 w-3" /> Tersedia pada tanggal kegiatan
        </span>
      )}
    </span>
  );
}

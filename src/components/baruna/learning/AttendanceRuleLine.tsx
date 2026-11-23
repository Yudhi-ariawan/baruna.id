// One line about the attendance rule of a Course Offering (Aturan Kelulusan,
// migration 20261123020000): "Kehadiran 3 dari 4 sesi (75%) · minimal 75%".
// Shared by the participant's course page and the Persetujuan Kelulusan queue.
import { CheckCircle2, XCircle } from "lucide-react";

export type AttendanceInfo = { required_pct: number; sessions_recorded: number; sessions_attended: number; pct: number | null; met: boolean };

export function AttendanceRuleLine({ a, className = "" }: { a: AttendanceInfo | null | undefined; className?: string }) {
  if (!a || !a.required_pct) return null;
  const Icon = a.met ? CheckCircle2 : XCircle;
  return (
    <p className={`flex items-center gap-1.5 text-xs ${a.met ? "text-emerald-800" : "text-red-700"} ${className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {a.sessions_recorded === 0
        ? `Kehadiran belum dicatat · minimal ${a.required_pct}%`
        : `Kehadiran ${a.sessions_attended} dari ${a.sessions_recorded} sesi (${a.pct ?? 0}%) · minimal ${a.required_pct}%`}
    </p>
  );
}

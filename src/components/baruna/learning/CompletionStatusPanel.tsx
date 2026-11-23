// Certificate tab before a certificate exists: what the participant still needs, or
// where the completion review stands (PB-ACA-05, Slide 24: the participant sees the
// status and downloads; the decision is taken in the console). Since migration
// 20261123020000 it also lists the program's Aturan Kelulusan, attendance included.
import { CheckCircle2, Circle, Clock, RotateCcw } from "lucide-react";
import { eligibilityReasonText } from "@/lib/learning/learning.functions";
import { LinesSkeleton } from "@/components/baruna/loading/Skeletons";
import { AttendanceRuleLine, type AttendanceInfo } from "./AttendanceRuleLine";

type Eligibility = {
  eligible: boolean;
  reason?: string;
  completed?: number;
  required?: number;
  completion_status?: "pending_review" | "remedial" | "approved" | null;
  decision_note?: string | null;
  certificate_held_reason?: string | null;
  evaluation_required?: boolean;
  completion_evaluation_submitted?: boolean;
  attendance?: AttendanceInfo | null;
};

/** Aturan Kelulusan as a checklist (modules, evaluation, attendance). */
function Requirements({ data }: { data: Eligibility }) {
  const modulesDone = data.required != null && (data.completed ?? 0) >= data.required;
  const row = (done: boolean, text: string) => (
    <p className={`flex items-center gap-1.5 text-xs ${done ? "text-emerald-800" : "text-muted-foreground"}`}>
      {done ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <Circle className="h-3.5 w-3.5 shrink-0" />} {text}
    </p>
  );
  return (
    <div className="mt-2 space-y-0.5 border-t border-black/5 pt-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Aturan kelulusan program</p>
      {data.required != null
        ? row(modulesDone, `Semua modul lulus (${data.completed ?? 0} dari ${data.required})`)
        : data.reason === "modules_incomplete" ? row(false, "Semua modul lulus") : null}
      {data.evaluation_required ? row(Boolean(data.completion_evaluation_submitted), "Evaluasi akhir terkirim") : null}
      <AttendanceRuleLine a={data.attendance} />
    </div>
  );
}

export function CompletionStatusPanel({ data }: { data: Eligibility | undefined }) {
  const box = "rounded-xl border p-3 text-sm";
  if (!data) return <LinesSkeleton lines={2} label="Memeriksa status…" className={`${box} border-border bg-background`} />;
  const attendanceGap = data.reason === "attendance_below_minimum" || data.reason === "attendance_not_recorded";
  if (data.completion_status === "approved") {
    return (
      <div className={`${box} border-emerald-200 bg-emerald-50`}>
        <div className="flex items-center gap-1.5 font-semibold text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Anda dinyatakan lulus</div>
        {data.certificate_held_reason ? <div className="mt-1 text-emerald-900/80">{eligibilityReasonText(data.certificate_held_reason)}</div> : null}
      </div>
    );
  }
  if (data.completion_status === "remedial") {
    return (
      <div className={`${box} border-amber-200 bg-amber-50`}>
        <div className="flex items-center gap-1.5 font-semibold text-amber-900"><RotateCcw className="h-4 w-4" /> Perlu tindak lanjut</div>
        {data.decision_note ? <div className="mt-1 text-amber-900/90">{data.decision_note}</div> : null}
        <div className="mt-1 text-xs text-amber-900/70">Setelah ditindaklanjuti, Reviewer/Admin akan meninjau kembali kelulusan Anda.</div>
        <Requirements data={data} />
      </div>
    );
  }
  if (!data.eligible) {
    return (
      <div className={`${box} border-border bg-background`}>
        <div className="font-semibold text-navy">Belum memenuhi syarat</div>
        <div className="mt-1 text-muted-foreground">
          {eligibilityReasonText(data.reason)}
          {data.reason === "modules_incomplete" && data.required ? ` (${data.completed ?? 0} dari ${data.required} modul)` : ""}
        </div>
        {attendanceGap && data.completion_status === "pending_review" ? (
          <div className="mt-1 text-xs text-muted-foreground">
            Modul dan evaluasi Anda sudah lengkap dan sedang ditinjau. Penyelenggara dapat meminta tindak lanjut (remedial) untuk kehadiran yang kurang.
          </div>
        ) : null}
        <Requirements data={data} />
      </div>
    );
  }
  return (
    <div className={`${box} border-marine/30 bg-marine/5`}>
      <div className="flex items-center gap-1.5 font-semibold text-navy"><Clock className="h-4 w-4 text-marine" /> Menunggu persetujuan kelulusan</div>
      <div className="mt-1 text-muted-foreground">Anda sudah memenuhi syarat. Sertifikat tersedia di sini setelah disetujui Reviewer/Admin BARUNA.</div>
      <Requirements data={data} />
    </div>
  );
}

// Dashboard Operator (kurikulum 3.4 hari 4; Slide 22-24 dan 46, lajur "Admin Console /
// Operator": cek kelengkapan, catat kehadiran, monitor progres, tindak lanjut peserta
// bermasalah, verifikasi bukti bayar). CATATAN_PERBAIKAN 2ea. Pure functions over rows the
// server read; tested by scripts/test-operator-dashboard.mjs.
//
// Thresholds are the learning reminders' (learning-reminders.ts), so a participant who is
// nudged in the bell also appears in the operator's follow-up list.
import { REMINDER_RULES } from "../notifications/learning-reminders.ts";

const DAY = 86_400_000;
/** Waiting longer than this is shown as late (same as the payment report, 2dy). */
export const OPERATOR_LATE_DAYS = 2;
/** A participant asked to fix an application who has not sent it back after this many days. */
export const REVISION_FOLLOW_UP_DAYS = 7;
/** Past sessions looked at for missing attendance. */
export const ATTENDANCE_LOOKBACK_DAYS = 30;

export type QueueKey = "enrolments" | "enrolmentRevisions" | "payments" | "completions" | "moduleCertificates" | "trainingNeeds";

export type QueueItem = {
  key: QueueKey;
  label: string;
  /** Who acts next. */
  owner: "Operator" | "Approver/Admin" | "Peserta";
  count: number;
  /** Waiting longer than the late threshold of that queue. */
  late: number;
  /** Age of the oldest item in days (rounded down), null when empty. */
  oldestDays: number | null;
  to: string;
};

export type QueueInput = { key: QueueKey; since: string[] };

const QUEUE_META: Record<QueueKey, { label: string; owner: QueueItem["owner"]; to: string; lateDays: number }> = {
  enrolments: { label: "Pendaftaran menunggu keputusan", owner: "Approver/Admin", to: "/governance/enrollments", lateDays: OPERATOR_LATE_DAYS },
  enrolmentRevisions: { label: "Pendaftaran diminta perbaikan, belum dikirim ulang peserta", owner: "Peserta", to: "/governance/enrollments", lateDays: REVISION_FOLLOW_UP_DAYS },
  payments: { label: "Bukti bayar menunggu verifikasi", owner: "Operator", to: "/governance/billing", lateDays: OPERATOR_LATE_DAYS },
  completions: { label: "Kelulusan Course Offering menunggu persetujuan", owner: "Approver/Admin", to: "/governance/completions", lateDays: OPERATOR_LATE_DAYS },
  moduleCertificates: { label: "Sertifikat modul mandiri menunggu persetujuan", owner: "Approver/Admin", to: "/governance/completions", lateDays: OPERATOR_LATE_DAYS },
  trainingNeeds: { label: "Permintaan pelatihan menunggu cek kelengkapan", owner: "Operator", to: "/governance/training-needs", lateDays: OPERATOR_LATE_DAYS },
};
export const QUEUE_ORDER: QueueKey[] = ["payments", "trainingNeeds", "enrolments", "completions", "moduleCertificates", "enrolmentRevisions"];

export function buildQueues(inputs: QueueInput[], now: number): QueueItem[] {
  const byKey = new Map(inputs.map((i) => [i.key, i.since]));
  return QUEUE_ORDER.map((key) => {
    const meta = QUEUE_META[key];
    const ages = (byKey.get(key) ?? []).map((s) => (now - Date.parse(s)) / DAY).filter((d) => Number.isFinite(d));
    return {
      key, label: meta.label, owner: meta.owner, to: meta.to,
      count: ages.length,
      late: ages.filter((d) => d > meta.lateDays).length,
      oldestDays: ages.length ? Math.floor(Math.max(...ages)) : null,
    };
  });
}

// ------------------------------------------------------------------ attendance
export type SessionInput = { id: string; offeringCode: string; offeringTitle: string; title: string; startsAt: string; recorded: number; enrolled: number };
export type MissingAttendance = SessionInput & { missing: number; daysAgo: number };

/** Past sessions (last 30 days) where fewer participants were recorded than are enrolled. */
export function missingAttendance(sessions: SessionInput[], now: number): MissingAttendance[] {
  return sessions
    .map((s) => ({ ...s, missing: Math.max(0, s.enrolled - s.recorded), daysAgo: Math.floor((now - Date.parse(s.startsAt)) / DAY) }))
    .filter((s) => Date.parse(s.startsAt) <= now && s.daysAgo <= ATTENDANCE_LOOKBACK_DAYS && s.enrolled > 0 && s.missing > 0)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

// ------------------------------------------------------------------ follow-up
export type FollowUpReason = "not_started" | "inactive" | "remedial";
export const FOLLOW_UP_LABEL: Record<FollowUpReason, string> = {
  not_started: "Belum mulai belajar",
  inactive: "Tidak aktif",
  remedial: "Diminta remedial",
};

export type EnrolmentInput = {
  enrolmentId: string;
  userId: string;
  offeringCode: string;
  offeringTitle: string;
  enrolledAt: string;
  /** Last day of the class (YYYY-MM-DD, Asia/Jakarta) or null. */
  closesOn: string | null;
  /** Latest progress record; null = never started. */
  lastActivityAt: string | null;
  completionStatus: string;
  /** course_completions.status for this enrolment, if any. */
  reviewStatus: string | null;
  reviewNote: string | null;
  reviewDecidedAt: string | null;
};

export type FollowUp = {
  enrolmentId: string;
  userId: string;
  offeringCode: string;
  offeringTitle: string;
  reason: FollowUpReason;
  /** Days since the reason started (enrolment, last activity, or remedial decision). */
  days: number;
  lastActivityAt: string | null;
  note: string | null;
};

const endOfDayJakarta = (ymd: string) => Date.parse(`${ymd}T23:59:59+07:00`);

/**
 * Participants of running classes who need the operator (Slide 23 "Tindak Lanjut Peserta
 * Bermasalah"): remedial; not started after REMINDER_RULES.notStartedDays; or no activity
 * for REMINDER_RULES.inactiveDays. Finished participants, those waiting for or granted
 * completion approval, and closed classes are left out (except remedial, which always needs
 * a follow-up). Longest waiting first.
 */
/**
 * Can this enrolment appear in the follow-up list? Remedial always; otherwise only while
 * the participant is still learning (not finished, not waiting for approval, class still
 * open). The server reads learning activity only for these, so finished and old classes
 * do not make the dashboard heavier as the years go by.
 */
export function mayNeedFollowUp(r: Omit<EnrolmentInput, "lastActivityAt">, now: number): boolean {
  if (r.reviewStatus === "remedial") return true;
  const finished = r.completionStatus === "completed" || r.reviewStatus === "pending_review" || r.reviewStatus === "approved";
  const closed = r.closesOn ? endOfDayJakarta(r.closesOn) < now : false;
  return !finished && !closed;
}

export function buildFollowUps(rows: EnrolmentInput[], now: number): FollowUp[] {
  const out: FollowUp[] = [];
  for (const r of rows) {
    const base = { enrolmentId: r.enrolmentId, userId: r.userId, offeringCode: r.offeringCode, offeringTitle: r.offeringTitle, lastActivityAt: r.lastActivityAt };
    if (r.reviewStatus === "remedial") {
      out.push({ ...base, reason: "remedial", days: Math.floor((now - Date.parse(r.reviewDecidedAt ?? r.enrolledAt)) / DAY), note: r.reviewNote });
      continue;
    }
    if (!mayNeedFollowUp(r, now)) continue;
    if (!r.lastActivityAt) {
      const days = Math.floor((now - Date.parse(r.enrolledAt)) / DAY);
      if (days >= REMINDER_RULES.notStartedDays) out.push({ ...base, reason: "not_started", days, note: null });
    } else {
      const days = Math.floor((now - Date.parse(r.lastActivityAt)) / DAY);
      if (days >= REMINDER_RULES.inactiveDays) out.push({ ...base, reason: "inactive", days, note: null });
    }
  }
  const rank: Record<FollowUpReason, number> = { remedial: 0, not_started: 1, inactive: 2 };
  return out.sort((a, b) => rank[a.reason] - rank[b.reason] || b.days - a.days || a.offeringTitle.localeCompare(b.offeringTitle));
}

/** CSV lines of the dashboard (csvTable in reports/management-report.ts writes them). */
export function operatorCsvLines(
  d: { queues: QueueItem[]; attendance: MissingAttendance[]; followUps: Array<FollowUp & { name: string; email: string }> },
  generatedAtText: string,
): Array<Array<string | number>> {
  return [
    ["Dashboard Operator BARUNA"], ["Dibuat (WIB)", generatedAtText], [],
    ["Antrean", "Ditangani oleh", "Jumlah", "Terlambat", "Terlama (hari)"],
    ...d.queues.map((q) => [q.label, q.owner, q.count, q.late, q.oldestDays ?? ""]),
    [],
    ["Kehadiran belum dicatat (30 hari terakhir)"],
    ["Kode program", "Program", "Sesi", "Tanggal sesi", "Tercatat", "Peserta", "Belum dicatat"],
    ...d.attendance.map((s) => [s.offeringCode, s.offeringTitle, s.title, s.startsAt.slice(0, 10), s.recorded, s.enrolled, s.missing]),
    [],
    ["Peserta perlu ditindaklanjuti"],
    ["Nama", "Email", "Kode program", "Program", "Alasan", "Sejak (hari)", "Aktivitas terakhir", "Catatan"],
    ...d.followUps.map((f) => [f.name, f.email, f.offeringCode, f.offeringTitle, FOLLOW_UP_LABEL[f.reason], f.days, f.lastActivityAt ? f.lastActivityAt.slice(0, 10) : "", f.note ?? ""]),
  ];
}

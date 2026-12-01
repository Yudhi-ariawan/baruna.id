// Learning reminders (kurikulum 3.2 "Learning Progress Notification": belum mulai,
// inactivity, deadline, capaian; CATATAN_PERBAIKAN 2cp). Derived on read from the
// learner's own progress, like the other bell items, so nothing is stored or scheduled:
//   * not started  - approved/enrolled, no activity after NOT_STARTED_DAYS;
//   * inactive     - no activity for INACTIVE_DAYS (one reminder per quiet period);
//   * deadline     - a Course Offering closes within DEADLINE_DAYS and is not finished;
//   * milestone    - half and all modules of a Course Offering done (kept in history).
// The first three disappear once they no longer apply (the learner started, came back,
// or the class closed). Ids are stable per situation, so read marks keep working on
// every device. Pure function: tested by scripts/test-learning-reminders.mjs.
import type { InAppNotification } from "./notifications.functions";

export type ReminderNotif = InAppNotification & { subjectId: string };

/** Thresholds in one place, so a mentor decision changes only these numbers. */
export const REMINDER_RULES = {
  notStartedDays: 3,
  inactiveDays: 7,
  deadlineDays: 7,
  milestonesPct: [50, 100],
  /**
   * When reminders went live. Milestones reached before it are not announced; a reminder
   * that fell due before it is dated at it, so it is not buried under older news.
   */
  since: "2026-12-01T00:00:00+07:00",
} as const;

export type ReminderCourse = {
  /** "module:<code>" or "offering:<code>". */
  key: string;
  title: string;
  url: string;
  /** Approval or enrolment time: "not started" counts from here. */
  startedFrom: string;
  /** Latest learning activity; null = not started. */
  lastActivityAt: string | null;
  /** Passed, or waiting for / granted completion approval: no more nudges. */
  finished: boolean;
  /** Course Offering only: modules of the course and when each completed one was done. */
  modules?: { total: number; completedAt: string[] };
  /** Course Offering only: last day of the class (YYYY-MM-DD, Asia/Jakarta). */
  closesOn?: string | null;
};

const DAY = 86_400_000;
const t = (s: string) => new Date(s).getTime();
/** Shown time of a reminder: when it fell due, but not before reminders went live. */
const iso = (ms: number) => new Date(Math.max(ms, t(REMINDER_RULES.since))).toISOString();
const fmtDate = (ms: number) =>
  new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
/** End of a Jakarta calendar day. */
const endOfDayJakarta = (ymd: string) => t(`${ymd}T23:59:59+07:00`);

export function buildLearningReminders(courses: ReminderCourse[], now: number = Date.now()): ReminderNotif[] {
  const out: ReminderNotif[] = [];
  for (const c of courses) {
    const base = { subjectId: `learn-${c.key}`, subjectKind: "other" as const, subjectTitle: c.title, targetUrl: c.url, actorName: "BARUNA Academy" };
    const total = c.modules?.total ?? 0;
    const done = [...(c.modules?.completedAt ?? [])].sort();
    const left = Math.max(0, total - done.length);

    if (!c.finished) {
      if (!c.lastActivityAt) {
        const due = t(c.startedFrom) + REMINDER_RULES.notStartedDays * DAY;
        if (now >= due) {
          out.push({ ...base, id: `rem-start-${c.key}-${c.startedFrom}`, type: "info",
            title: `Anda belum mulai belajar: "${c.title}"`,
            body: `Sudah ${REMINDER_RULES.notStartedDays} hari sejak Anda terdaftar. Mulai dari modul pertama selagi materinya masih segar.`,
            createdAt: iso(due) });
        }
      } else {
        const due = t(c.lastActivityAt) + REMINDER_RULES.inactiveDays * DAY;
        if (now >= due) {
          out.push({ ...base, id: `rem-idle-${c.key}-${c.lastActivityAt}`, type: "info",
            title: `Sudah ${REMINDER_RULES.inactiveDays} hari Anda tidak belajar: "${c.title}"`,
            body: total ? `Progres Anda tersimpan: ${done.length} dari ${total} modul selesai. Lanjutkan dari modul berikutnya.` : "Progres Anda tersimpan. Lanjutkan dari bagian terakhir yang Anda buka.",
            createdAt: iso(due) });
        }
      }
      if (c.closesOn && /^\d{4}-\d{2}-\d{2}$/.test(c.closesOn)) {
        const end = endOfDayJakarta(c.closesOn);
        const from = Math.max(end - REMINDER_RULES.deadlineDays * DAY, t(c.startedFrom));
        if (now >= from && now <= end) {
          out.push({ ...base, id: `rem-deadline-${c.key}-${c.closesOn}`, type: "revision_requested",
            title: `Kelas ditutup ${fmtDate(end)}: "${c.title}"`,
            body: total ? `Masih ${left} dari ${total} modul yang belum selesai. Selesaikan sebelum kelas ditutup.` : "Selesaikan pembelajaran Anda sebelum kelas ditutup.",
            createdAt: iso(from) });
        }
      }
    }

    // Milestones: when the k-th module was done. Half is skipped when it is also "all".
    if (total > 0) {
      const steps = REMINDER_RULES.milestonesPct.map((pct) => ({ pct, k: Math.ceil((total * pct) / 100) }));
      for (const { pct, k } of steps) {
        if (k < 1 || done.length < k || (pct < 100 && k >= total)) continue;
        if (t(done[k - 1]) < t(REMINDER_RULES.since)) continue;
        const all = pct === 100;
        out.push({ ...base, id: `rem-milestone-${c.key}-${pct}`, type: "approved",
          title: all ? `Semua modul selesai: "${c.title}"` : `Setengah jalan: "${c.title}"`,
          body: all
            ? "Selamat, seluruh modul sudah Anda selesaikan. Langkah berikutnya: evaluasi dan persetujuan kelulusan."
            : `${k} dari ${total} modul selesai. Pertahankan!`,
          createdAt: done[k - 1] });
      }
    }
  }
  return out;
}

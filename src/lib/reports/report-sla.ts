// Service performance for the management report (Slide 13 "SLA per langkah";
// CATATAN_PERBAIKAN 2cr). Pure function over review_subject_status_history, so it is
// tested without a database (scripts/test-report-sections.mjs).
//
// A step is the time a submission spends in one team status (pending, under_review,
// decision_pending), from the history row that entered it to the row that left it.
//   * The requester's revision time is not the team's: in "pending", the clock starts
//     again at the latest resubmission (review_subject_revisions), as computeStage does.
//   * Rows written by the backfill (is_backfill) carry reconstructed times and are not
//     measured.
//   * A finished step counts in the period when it ENDED inside it; a step still open
//     now is counted as running, and overdue when past its SLA target.

export const SLA_STEPS = ["pending", "under_review", "decision_pending"] as const;
export type SlaStep = (typeof SLA_STEPS)[number];

export const SLA_KIND_LABEL: Record<string, string> = {
  training_need: "Permintaan Pelatihan",
  knowledge_resource: "Publikasi Knowledge Hub",
  module: "Modul",
  expert: "Expert",
};
export const SLA_STEP_LABEL: Record<SlaStep, string> = {
  pending: "Cek kelengkapan / menunggu review",
  under_review: "Review substansi",
  decision_pending: "Keputusan akhir",
};

export type SlaHistoryRow = { id: number; subject_id: string; from_status: string | null; to_status: string; changed_at: string; is_backfill: boolean };
export type SlaSubject = { id: string; kind: string; current_status: string; created_at: string };
export type SlaPolicyRow = { subject_kind: string; status: string; target_hours: number; responsible_label: string; is_active: boolean };

export type SlaRow = {
  kind: string;
  step: SlaStep;
  responsible: string | null;
  targetHours: number | null;
  /** Steps that ended inside the period. */
  finished: number;
  avgHours: number | null;
  medianHours: number | null;
  /** Finished steps within the target (null without a target). */
  onTime: number | null;
  onTimePct: number | null;
  /** Steps running now (the requester's revision turn excluded). */
  openNow: number;
  overdueNow: number;
};

const ms = (iso: string) => Date.parse(iso);
const isStep = (s: string | null): s is SlaStep => (SLA_STEPS as readonly string[]).includes(s ?? "");

export function computeServicePerformance(input: {
  subjects: SlaSubject[];
  history: SlaHistoryRow[];
  revisions: Array<{ subject_id: string; submitted_at: string }>;
  /** Subjects whose requester is revising right now (open revision draft). */
  revisingNow: Set<string>;
  policies: SlaPolicyRow[];
  fromIso: string;
  toIso: string;
  now: number;
}): SlaRow[] {
  const lo = ms(input.fromIso), hi = ms(input.toIso);
  const policy = new Map(input.policies.filter((p) => p.is_active).map((p) => [`${p.subject_kind}:${p.status}`, p]));
  const histOf = new Map<string, SlaHistoryRow[]>();
  for (const h of input.history) histOf.set(h.subject_id, [...(histOf.get(h.subject_id) ?? []), h]);
  const revOf = new Map<string, number[]>();
  for (const r of input.revisions) revOf.set(r.subject_id, [...(revOf.get(r.subject_id) ?? []), ms(r.submitted_at)]);

  type Acc = { durations: number[]; onTime: number; open: number; overdue: number };
  const acc = new Map<string, Acc>();
  const bucket = (kind: string, step: SlaStep) => {
    const k = `${kind}:${step}`;
    if (!acc.has(k)) acc.set(k, { durations: [], onTime: 0, open: 0, overdue: 0 });
    return acc.get(k)!;
  };

  for (const s of input.subjects) {
    const rows = [...(histOf.get(s.id) ?? [])].sort((a, b) => ms(a.changed_at) - ms(b.changed_at) || a.id - b.id);
    for (let i = 0; i < rows.length; i++) {
      const enter = rows[i];
      if (!isStep(enter.to_status) || enter.is_backfill) continue;
      const exit = rows[i + 1];
      let start = ms(enter.changed_at);
      const end = exit ? ms(exit.changed_at) : null;
      if (enter.to_status === "pending") {
        for (const t of revOf.get(s.id) ?? []) if (t > start && (end === null || t <= end)) start = t;
      }
      const target = policy.get(`${s.kind}:${enter.to_status}`)?.target_hours ?? null;
      const b = bucket(s.kind, enter.to_status);
      if (end !== null) {
        if (exit.is_backfill || end < lo || end > hi) continue;
        const hours = Math.max(0, (end - start) / 3_600_000);
        b.durations.push(hours);
        if (target !== null && hours <= target) b.onTime += 1;
      } else if (s.current_status === enter.to_status && !(enter.to_status === "pending" && input.revisingNow.has(s.id))) {
        b.open += 1;
        if (target !== null && input.now - start > target * 3_600_000) b.overdue += 1;
      }
    }
  }

  const kinds = Object.keys(SLA_KIND_LABEL);
  const out: SlaRow[] = [];
  for (const kind of kinds) {
    for (const step of SLA_STEPS) {
      const a = acc.get(`${kind}:${step}`);
      const p = policy.get(`${kind}:${step}`);
      if (!a && !p) continue;
      const d = [...(a?.durations ?? [])].sort((x, y) => x - y);
      const target = p?.target_hours ?? null;
      const mid = d.length ? (d.length % 2 ? d[(d.length - 1) / 2] : (d[d.length / 2 - 1] + d[d.length / 2]) / 2) : null;
      out.push({
        kind, step,
        responsible: p?.responsible_label ?? null,
        targetHours: target,
        finished: d.length,
        avgHours: d.length ? d.reduce((x, y) => x + y, 0) / d.length : null,
        medianHours: mid,
        onTime: target !== null ? a?.onTime ?? 0 : null,
        onTimePct: target !== null && d.length ? Math.round(((a?.onTime ?? 0) / d.length) * 100) : null,
        openNow: a?.open ?? 0,
        overdueNow: a?.overdue ?? 0,
      });
    }
  }
  return out;
}

/** "2 hari 3 jam", "45 menit". */
export function formatDuration(hours: number | null): string {
  if (hours === null) return "–";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} menit`;
  const h = Math.round(hours);
  const d = Math.floor(h / 24), r = h % 24;
  return d && r ? `${d} hari ${r} jam` : d ? `${d} hari` : `${r} jam`;
}

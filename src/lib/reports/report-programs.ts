// Per-programme figures and Knowledge Hub usage for the management report
// (CATATAN_PERBAIKAN 2cr). Pure functions over rows the server read; tested by
// scripts/test-report-sections.mjs.

export type ProgramOffering = { id: string; code: string; title: string; courseTitle: string | null; status: string | null };
export type ProgramApplication = { offeringCode: string; status: string; created_at: string; decision_at: string | null };
export type ProgramEnrolment = { offeringId: string; enrolment_status: string; completion_status: string };
export type ProgramCompletion = { offeringId: string; status: string; decided_at: string | null };

export type ProgramRow = {
  code: string;
  title: string;
  status: string | null;
  /** Inside the period. */
  applied: number;
  approved: number;
  passed: number;
  /** Now / all time. */
  learningNow: number;
  enrolledTotal: number;
  passedTotal: number;
  passRatePct: number | null;
};

export function computeProgramRows(input: {
  offerings: ProgramOffering[];
  applications: ProgramApplication[];
  enrolments: ProgramEnrolment[];
  completions: ProgramCompletion[];
  fromIso: string;
  toIso: string;
}): ProgramRow[] {
  const lo = Date.parse(input.fromIso), hi = Date.parse(input.toIso);
  const inPeriod = (iso: string | null) => Boolean(iso) && Date.parse(iso!) >= lo && Date.parse(iso!) <= hi;
  const rows = input.offerings.map((o): ProgramRow => {
    const apps = input.applications.filter((a) => a.offeringCode === o.code);
    const enrols = input.enrolments.filter((e) => e.offeringId === o.id && e.enrolment_status !== "withdrawn");
    const comps = input.completions.filter((c) => c.offeringId === o.id && c.status === "approved");
    const passedTotal = comps.length;
    return {
      code: o.code,
      title: o.courseTitle && o.courseTitle !== o.title ? `${o.courseTitle} — ${o.title}` : o.title,
      status: o.status,
      applied: apps.filter((a) => inPeriod(a.created_at)).length,
      approved: apps.filter((a) => a.status === "approved" && inPeriod(a.decision_at)).length,
      passed: comps.filter((c) => inPeriod(c.decided_at)).length,
      learningNow: enrols.filter((e) => e.completion_status !== "completed").length,
      enrolledTotal: enrols.length,
      passedTotal,
      passRatePct: enrols.length ? Math.round((passedTotal / enrols.length) * 100) : null,
    };
  });
  // Programmes with no activity at all are left out; busiest first.
  return rows
    .filter((r) => r.applied || r.approved || r.passed || r.enrolledTotal)
    .sort((a, b) => b.applied - a.applied || b.enrolledTotal - a.enrolledTotal || a.title.localeCompare(b.title));
}

export type KnowledgeUsageRow = { id: string; title: string; type: string | null; status: string; views: number; downloads: number };
export type KnowledgeUsage = { totals: { resources: number; views: number; downloads: number }; top: KnowledgeUsageRow[] };

/** Cumulative counters (knowledge_resource_metrics has no dates): most used first. */
export function computeKnowledgeUsage(rows: KnowledgeUsageRow[], limit = 10): KnowledgeUsage {
  const sorted = [...rows].sort((a, b) => b.views + b.downloads - (a.views + a.downloads) || b.downloads - a.downloads || a.title.localeCompare(b.title));
  return {
    totals: {
      resources: rows.length,
      views: rows.reduce((s, r) => s + r.views, 0),
      downloads: rows.reduce((s, r) => s + r.downloads, 0),
    },
    top: sorted.slice(0, limit),
  };
}

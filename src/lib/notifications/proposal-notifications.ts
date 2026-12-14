// Notifications that close gaps G2–G4 of RANCANGAN_NOTIFIKASI (kurikulum 3.2 "Trigger
// Rules"; Slide 13: every status change notifies the person who asked; CATATAN 2ec):
//   G2  the author of a Program Academy draft (Master Course / Course Offering) hears the
//       decision on it: approved, sent back for revision, or rejected;
//   G3  the author of a CMS draft (page, form, navigation menu) and the operator who
//       proposed a Data Master change hear the decision;
//   G4  a participant gets a receipt when an enrolment application (or its corrected
//       version) is received.
// Pure functions over rows the loader read, so they are tested without a database
// (scripts/test-proposal-notifications.mjs).
import type { InAppNotification } from "./notifications.functions";

export type ProposalNotif = InAppNotification & { subjectId: string };

/**
 * When these notifications went live. Older decisions and applications are not
 * announced, so nobody finds dozens of old items marked unread on the first day.
 */
export const PROPOSAL_NOTICES_SINCE = "2026-12-14T00:00:00+07:00";

export type DraftSource = "program" | "cms";
export type DraftDecisionKind = "approved" | "rejected" | "revision_requested";

/** One decision from governance_audit_log (event program_draft_* / cms_draft_*). */
export type DraftDecision = {
  logId: string;
  source: DraftSource;
  draftId: string;
  /** Draft kind: master_course | course_offering | page | form | menu. */
  draftKind: string;
  decision: DraftDecisionKind;
  note: string | null;
  payload: unknown;
  createdAt: string;
};

export type MasterDataDecision = {
  id: string;
  summary: string;
  status: "approved" | "rejected";
  note: string | null;
  decidedAt: string;
};

/** Decision events of the two draft workflows, as logged by their *_decide RPCs. */
export const DRAFT_DECISION_EVENTS: Record<DraftSource, Record<string, DraftDecisionKind>> = {
  program: { program_draft_approved: "approved", program_draft_rejected: "rejected", program_draft_revision_requested: "revision_requested" },
  cms: { cms_draft_approved: "approved", cms_draft_rejected: "rejected", cms_draft_revision_requested: "revision_requested" },
};

const KIND_LABEL: Record<string, string> = {
  master_course: "Master Course",
  course_offering: "Course Offering",
  page: "halaman situs",
  form: "formulir situs",
  menu: "menu navigasi",
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const cut = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const t = (s: string) => new Date(s).getTime();

/** Title of the draft as its author typed it (same keys as the console lists use). */
export function draftTitle(d: Pick<DraftDecision, "source" | "draftKind" | "payload">): string {
  const p = (d.payload ?? {}) as Record<string, unknown>;
  if (d.source === "cms" && d.draftKind === "menu") return "Menu navigasi";
  const title = d.source === "program" ? text(p.title) || text(p.offering_title) : text(p.title_id) || text(p.slug);
  return cut(title || "(tanpa judul)");
}

export function draftUrl(d: Pick<DraftDecision, "source" | "draftId">): string {
  return d.source === "program" ? `/governance/programs/${d.draftId}` : `/governance/cms/${d.draftId}`;
}

export function buildProposalNotifs(input: {
  drafts: DraftDecision[];
  masterData: MasterDataDecision[];
  since?: string;
}): ProposalNotif[] {
  const since = t(input.since ?? PROPOSAL_NOTICES_SINCE);
  const out: ProposalNotif[] = [];

  for (const d of input.drafts) {
    if (!(t(d.createdAt) >= since)) continue;
    const label = KIND_LABEL[d.draftKind] ?? "draf";
    const title = draftTitle(d);
    const note = text(d.note);
    const applied = d.source === "program" ? "Perubahan sudah berlaku di Program Academy." : "Perubahan sudah diterapkan di situs.";
    const content =
      d.decision === "approved"
        ? { type: "approved" as const, title: `Draf ${label} disetujui: "${title}"`, body: note ? `${applied} Catatan: ${note}` : applied }
        : d.decision === "revision_requested"
          ? { type: "revision_requested" as const, title: `Draf ${label} perlu diperbaiki: "${title}"`,
              body: `${note || "Penyetuju meminta perbaikan."} Perbaiki draf lalu kirim lagi.` }
          : { type: "rejected" as const, title: `Draf ${label} ditolak: "${title}"`, body: note || "Draf ini tidak disetujui." };
    out.push({
      id: `${d.source}-draft-decision-${d.logId}`,
      subjectId: `${d.source}-draft-${d.draftId}`,
      subjectKind: "other",
      subjectTitle: title,
      targetUrl: draftUrl(d),
      createdAt: d.createdAt,
      actorName: "Konsol Kurasi",
      ...content,
    });
  }

  for (const m of input.masterData) {
    if (!(t(m.decidedAt) >= since)) continue;
    const summary = cut(text(m.summary) || "Perubahan Data Master");
    const note = text(m.note);
    out.push({
      id: `master-data-decision-${m.id}-${m.status}`,
      subjectId: `master-data-${m.id}`,
      subjectKind: "other",
      subjectTitle: summary,
      targetUrl: "/governance/master-data",
      createdAt: m.decidedAt,
      actorName: "Konsol Kurasi",
      ...(m.status === "approved"
        ? { type: "approved" as const, title: `Usulan Data Master disetujui: "${summary}"`, body: note ? `Perubahan sudah berlaku. Catatan: ${note}` : "Perubahan sudah berlaku." }
        : { type: "rejected" as const, title: `Usulan Data Master ditolak: "${summary}"`, body: note || "Usulan ini tidak disetujui." }),
    });
  }
  return out;
}

/**
 * G4: receipt of an enrolment application. `resubmission` = an earlier application for
 * the same course exists (the participant sent a corrected one).
 */
export function enrollmentReceipt(courseTitle: string, resubmission: boolean): { title: string; body: string } {
  const title = cut(courseTitle.trim() || "Pelatihan BARUNA");
  return resubmission
    ? { title: `Perbaikan pendaftaran diterima: "${title}"`,
        body: "Pendaftaran yang sudah Anda perbaiki masuk dan menunggu keputusan admin. Hasilnya akan diberitahukan di sini." }
    : { title: `Pendaftaran diterima: "${title}"`,
        body: "Pendaftaran Anda sudah masuk dan menunggu keputusan admin. Hasilnya akan diberitahukan di sini." };
}

// Request a Training (Slide 25 "Notifikasi ke Pengguna"): after an approved TNA
// recommends a NEW programme (migration 20261126020000), the requester hears when
// that programme is approved (or stopped) and when a class of it opens.
// Pure function over rows the loader fetched, so it can be tested without a database
// (node --test scripts/test-notification-outcome.mjs).
import type { InAppNotification } from "./notifications.functions";

export type OutcomeNotif = InAppNotification & { subjectId: string };

export type OutcomeSubject = { id: string; title: string; metadata: unknown };
export type OutcomeDraft = { id: string; status: string; decided_at: string | null; updated_at: string; result_id: string | null };
export type OutcomeCourse = { id: string; title: string };
/** Only offerings that are open to learners (published, not held). */
export type OutcomeOffering = {
  id: string;
  master_course_id: string;
  offering_code: string;
  offering_title: string;
  created_at: string;
  learning_engine_version: string | null;
  shared_learn_path: string | null;
  legacy_learn_path: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Master Course draft a "new programme" recommendation opened, if any. */
export function programDraftIdOf(metadata: unknown): string | null {
  const tna = (metadata as { tna?: { recommendation?: unknown; programDraftId?: unknown } } | null)?.tna;
  if (!tna || tna.recommendation !== "new_master_course") return null;
  return typeof tna.programDraftId === "string" && UUID.test(tna.programDraftId) ? tna.programDraftId : null;
}

/** Same rule as _tn_offering_brief 'path'. */
export function offeringPath(o: OutcomeOffering): string | null {
  return o.learning_engine_version === "shared_v1"
    ? o.shared_learn_path || `/academy/course/${o.offering_code}`
    : o.legacy_learn_path;
}

const later = (a: string, b: string | null) => (b && b > a ? b : a);

export function buildTrainingRequestOutcomeNotifs(input: {
  subjects: OutcomeSubject[];
  drafts: OutcomeDraft[];
  courses: OutcomeCourse[];
  offerings: OutcomeOffering[];
}): OutcomeNotif[] {
  const draftById = new Map(input.drafts.map((d) => [d.id, d]));
  const courseById = new Map(input.courses.map((c) => [c.id, c]));
  const out: OutcomeNotif[] = [];
  for (const s of input.subjects) {
    const draftId = programDraftIdOf(s.metadata);
    const draft = draftId ? draftById.get(draftId) : undefined;
    if (!draft) continue;
    const base = {
      subjectId: s.id,
      subjectKind: "training_need" as const,
      subjectTitle: s.title,
      targetUrl: `/academy/training-requests/${s.id}`,
      actorName: "BARUNA Academy",
    };
    if (draft.status === "rejected" || draft.status === "withdrawn") {
      out.push({
        ...base,
        id: `tn-program-stopped-${s.id}-${draft.id}`,
        type: "info",
        title: `Program baru untuk permintaan Anda tidak dilanjutkan: "${s.title}"`,
        body: "Tim BARUNA tidak melanjutkan penyusunan program ini. Lihat permintaan Anda untuk rinciannya.",
        createdAt: draft.decided_at ?? draft.updated_at,
      });
      continue;
    }
    if (draft.status !== "approved" || !draft.result_id) continue;
    const course = courseById.get(draft.result_id);
    const approvedAt = draft.decided_at ?? draft.updated_at;
    const courseTitle = course?.title ?? s.title;
    out.push({
      ...base,
      id: `tn-program-approved-${s.id}-${draft.id}`,
      type: "approved",
      title: `Program baru untuk permintaan Anda disetujui: "${courseTitle}"`,
      body: "Program pelatihan yang disusun dari permintaan Anda sudah disetujui. Anda akan diberi tahu begitu kelasnya dibuka.",
      createdAt: approvedAt,
    });
    for (const o of input.offerings) {
      if (o.master_course_id !== draft.result_id) continue;
      out.push({
        ...base,
        id: `tn-offering-open-${s.id}-${o.id}`,
        type: "approved",
        title: `Kelas dibuka untuk permintaan Anda: "${o.offering_title}"`,
        body: `Kelas dari program "${courseTitle}" sudah tayang. Buka halamannya untuk mendaftar.`,
        targetUrl: offeringPath(o) ?? base.targetUrl,
        createdAt: later(o.created_at, approvedAt),
      });
    }
  }
  return out;
}

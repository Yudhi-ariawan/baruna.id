// Loader for training-request-outcome.ts (server only): the requester's training
// requests whose approved TNA opened a new programme, that programme's draft, the
// Master Course it became, and the classes of it that are open.
import {
  buildTrainingRequestOutcomeNotifs,
  programDraftIdOf,
  type OutcomeCourse,
  type OutcomeDraft,
  type OutcomeNotif,
  type OutcomeOffering,
  type OutcomeSubject,
} from "./training-request-outcome";

export async function buildTrainingRequestOutcomeNotifications(userId: string): Promise<OutcomeNotif[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  const { data: subjects, error } = await db
    .from("review_subjects")
    .select("id, title, metadata")
    .eq("submitted_by", userId)
    .eq("kind", "training_need")
    .eq("metadata->tna->>recommendation", "new_master_course")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  const list = (subjects ?? []) as OutcomeSubject[];
  const draftIds = [...new Set(list.map((s) => programDraftIdOf(s.metadata)).filter((id): id is string => Boolean(id)))];
  if (!draftIds.length) return [];

  const { data: drafts, error: dErr } = await db
    .from("academy_program_drafts")
    .select("id, status, decided_at, updated_at, result_id")
    .in("id", draftIds);
  if (dErr) throw new Error(dErr.message);
  const courseIds = [...new Set(((drafts ?? []) as OutcomeDraft[])
    .filter((d) => d.status === "approved" && d.result_id)
    .map((d) => d.result_id as string))];

  let courses: OutcomeCourse[] = [];
  let offerings: OutcomeOffering[] = [];
  if (courseIds.length) {
    const [c, o] = await Promise.all([
      db.from("master_courses").select("id, title").in("id", courseIds),
      // Open classes only: same rule as _tn_offering_available.
      db.from("course_offerings")
        .select("id, master_course_id, offering_code, offering_title, created_at, learning_engine_version, shared_learn_path, legacy_learn_path")
        .in("master_course_id", courseIds)
        .eq("status", "published")
        .is("publication_held_at", null)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (c.error) throw new Error(c.error.message);
    if (o.error) throw new Error(o.error.message);
    courses = c.data ?? [];
    offerings = o.data ?? [];
  }
  return buildTrainingRequestOutcomeNotifs({ subjects: list, drafts: (drafts ?? []) as OutcomeDraft[], courses, offerings });
}

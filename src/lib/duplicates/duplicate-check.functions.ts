// FB-05 Duplicate Check (Slide 25 PB-ACA-06, Slide 31 PB-KHU-02; migration
// 20261120030000; CATATAN_PERBAIKAN 2cb). The database compares titles by their
// meaningful words and decides who may see what; these functions only pass the calls on.
// Before the migration every reader returns null, so the forms keep working without
// the warning.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type SimilarRequest = { id: string; title: string; status: string; createdAt: string; similarity: number };
export type SimilarProgram = { code: string; title: string; learningModel: string | null; similarity: number };
export type TrainingSimilar = { mine: SimilarRequest[]; programs: SimilarProgram[]; others: SimilarRequest[] };
export type TrainingDuplicateCheck = { atSubmission: (TrainingSimilar & { checkedAt?: string }) | null; current: TrainingSimilar };
export type SimilarResource = { id: string; title: string; resourceType: string | null; match: "url" | "title"; similarity: number };
export type KnowledgeSimilar = {
  published: SimilarResource[];
  inQueue: Array<{ id: string; title: string; similarity: number }>;
  inQueueCount: number;
};

const missing = (e: { message?: string; code?: string } | null) =>
  !!e && /Could not find the function|schema cache|PGRST202/.test(`${e.message ?? ""} ${e.code ?? ""}`);

/** Early warning for the requester while typing the training topic. */
export const checkTrainingRequestSimilar = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ title: z.string().trim().min(3).max(300) }).parse(d))
  .handler(async ({ data, context }): Promise<TrainingSimilar | null> => {
    const { data: r, error } = await (context.supabase as Db).rpc("training_request_similar", { _title: data.title });
    if (missing(error)) return null;
    if (error) throw new Error(error.message);
    return r as TrainingSimilar;
  });

/** Stored and fresh duplicate check of one request (requester, assigned reviewer, decider). */
export const getTrainingRequestDuplicateCheck = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ subjectId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<TrainingDuplicateCheck | null> => {
    const { data: r, error } = await (context.supabase as Db).rpc("training_request_duplicate_check", { _subject_id: data.subjectId });
    if (missing(error)) return null;
    if (error) throw new Error(/forbidden/.test(error.message) ? "Akun Anda tidak berwenang melihat cek duplikat ini." : error.message);
    return r as TrainingDuplicateCheck;
  });

/** Published resources with a similar title or the same link (contributor and curators). */
export const checkKnowledgeSimilar = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z.object({
      title: z.string().trim().max(300),
      externalUrl: z.string().trim().max(2000).nullable(),
      excludeSubjectId: z.string().uuid().nullable(),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<KnowledgeSimilar | null> => {
    const { data: r, error } = await (context.supabase as Db).rpc("knowledge_resource_similar", {
      _title: data.title, _external_url: data.externalUrl || null, _exclude_subject: data.excludeSubjectId,
    });
    if (missing(error)) return null;
    if (error) throw new Error(error.message);
    return r as KnowledgeSimilar;
  });

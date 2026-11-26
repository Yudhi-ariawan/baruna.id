// What BARUNA recommended for the requester's own training request after its
// Training Needs Analysis was approved (Slide 25 "Notifikasi ke Pengguna";
// migration 20261126020000). my_training_request_outcome checks that the caller
// submitted the request; it returns null before a TNA decided it.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type RequestOutcomeOffering = { id: string; code: string; title: string; available: boolean; path: string | null };

export type MyTrainingRequestOutcome = {
  reference: string;
  recommendation: "existing_offering" | "new_master_course" | "close";
  decidedAt: string;
  offering: RequestOutcomeOffering | null;
  newProgramme: {
    title: string | null;
    stage: "preparing" | "in_review" | "approved" | "stopped";
    courseTitle: string | null;
    offerings: RequestOutcomeOffering[];
  } | null;
} | null;

export const getMyTrainingRequestOutcome = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<MyTrainingRequestOutcome> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: outcome, error } = await (context.supabase as any).rpc("my_training_request_outcome", { _subject_id: data.id });
    if (error) {
      // Before the migration the request page simply has no recommendation card.
      if (error.message?.includes("Could not find the function") || error.message?.includes("schema cache")) return null;
      throw new Error(error.message === "subject_not_found" ? "Training request not found." : error.message);
    }
    return (outcome ?? null) as MyTrainingRequestOutcome;
  });

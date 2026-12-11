// Saran uji coba LMS (sementara, CATATAN 2dw). Semua lewat fungsi database migrasi
// 20261211010000 dengan klien akun yang login (context.supabase), jadi pengirim selalu
// auth.uid() — nama dan email tidak pernah diambil dari isian browser.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  FEEDBACK_AREAS, FEEDBACK_DEVICES, FEEDBACK_TEXT_MAX,
  feedbackErrorText, isFeedbackMigrationMissing,
  type FeedbackList, type FeedbackState,
} from "./lms-feedback";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** Popup state for the signed-in participant; popup off (not an error) before the migration. */
export const getLmsFeedbackState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeedbackState> => {
    const { data, error } = await (context.supabase as Db).rpc("lms_feedback_state");
    if (error) {
      if (isFeedbackMigrationMissing(String(error.message ?? ""))) {
        return { popupEnabled: false, name: null, email: null, sentCount: 0, sentToday: 0, limitPerDay: 3 };
      }
      throw new Error(feedbackErrorText(String(error.message ?? "")));
    }
    return data as FeedbackState;
  });

const areaValues = FEEDBACK_AREAS.map((a) => a.value) as [string, ...string[]];
const deviceValues = FEEDBACK_DEVICES.map((d) => d.value) as [string, ...string[]];

export const submitLmsFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z.object({
      moduleId: z.string().uuid().nullable(),
      rating: z.number().int().min(1).max(5),
      problemArea: z.enum(areaValues).nullable(),
      problem: z.string().max(FEEDBACK_TEXT_MAX).nullable(),
      // Optional (migration 20261211020000): only the rating is required.
      suggestion: z.string().max(FEEDBACK_TEXT_MAX).nullable(),
      device: z.enum(deviceValues).nullable(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: id, error } = await (context.supabase as Db).rpc("lms_feedback_submit", {
      _module_id: data.moduleId,
      _rating: data.rating,
      _problem_area: data.problemArea,
      _problem: data.problem?.trim() ? data.problem : null,
      _suggestion: data.suggestion?.trim() ? data.suggestion.trim() : null,
      _device: data.device,
    });
    if (error) throw new Error(feedbackErrorText(String(error.message ?? "")));
    return { id: id as string };
  });

/** Konsol → Saran Uji Coba: every feedback with the sender's account name and email. */
export const listLmsFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeedbackList> => {
    const { data, error } = await (context.supabase as Db).rpc("lms_feedback_list", { _limit: 2000 });
    if (error) throw new Error(feedbackErrorText(String(error.message ?? "")));
    return data as FeedbackList;
  });

export const setLmsFeedbackPopup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as Db).rpc("lms_feedback_set_popup", { _enabled: data.enabled });
    if (error) throw new Error(feedbackErrorText(String(error.message ?? "")));
    return { enabled: data.enabled };
  });

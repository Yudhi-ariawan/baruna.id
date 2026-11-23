// Trainer Portal "Availability" (Slide 38 "Cek Availability Expert"): the expert keeps
// a general status and records the dates they cannot take an assignment. Every rule
// is in the RPCs of migration 20261123030000 (active trainer only, own rows only,
// date checks, idempotent add); these functions only validate input shape.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { toFriendlyServiceError } from "./service-request-errors";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRpc = { rpc: (fn: string, args?: Record<string, unknown>) => any };
const rpc = (supabase: unknown) => supabase as AnyRpc;

export const AVAILABILITY_MODES = ["Online", "Onsite", "Hybrid"] as const;

export type TrainerAvailability = {
  expertId: string;
  saved: boolean;
  status: "available" | "limited" | "unavailable";
  availableModes: string[];
  hoursPerMonth: number | null;
  nextAvailableFrom: string | null;
  availableUntil: string | null;
  notes: string | null;
  visibility: "public" | "private";
  updatedAt: string | null;
  periods: Array<{ id: string; startsOn: string; endsOn: string; reason: string | null }>;
  /** Active assignments with dates, so the expert sees what they already committed to. */
  assignments: Array<{ requestNumber: string; status: string; startsOn: string; endsOn: string }>;
};

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD");

export const getTrainerAvailability = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TrainerAvailability> => {
    const { data, error } = await rpc(context.supabase).rpc("trainer_availability_get");
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return data as TrainerAvailability;
  });

export const saveTrainerAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        status: z.enum(["available", "limited", "unavailable"]),
        modes: z.array(z.enum(AVAILABILITY_MODES)).max(3),
        hoursPerMonth: z.number().int().min(0).max(300).nullable(),
        nextAvailableFrom: IsoDate.nullable(),
        availableUntil: IsoDate.nullable(),
        notes: z.string().trim().max(500).nullable(),
        visibility: z.enum(["public", "private"]),
      })
      .refine((v) => !v.nextAvailableFrom || !v.availableUntil || v.nextAvailableFrom <= v.availableUntil, {
        message: "\"Tersedia sampai\" tidak boleh sebelum \"Tersedia mulai\".",
        path: ["availableUntil"],
      })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<TrainerAvailability> => {
    const { data: result, error } = await rpc(context.supabase).rpc("trainer_availability_save", {
      _status: data.status,
      _modes: data.modes,
      _hours_per_month: data.hoursPerMonth,
      _next_available_from: data.nextAvailableFrom,
      _available_until: data.availableUntil,
      _notes: data.notes || null,
      _visibility: data.visibility,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return result as TrainerAvailability;
  });

export const addUnavailablePeriod = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({ startsOn: IsoDate, endsOn: IsoDate, reason: z.string().trim().max(200).optional() })
      .refine((v) => v.startsOn <= v.endsOn, { message: "Tanggal selesai tidak boleh sebelum tanggal mulai.", path: ["endsOn"] })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: result, error } = await rpc(context.supabase).rpc("trainer_unavailable_period_add", {
      _starts_on: data.startsOn,
      _ends_on: data.endsOn,
      _reason: data.reason || null,
    });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return result as { id: string; clashes: TrainerAvailability["assignments"] };
  });

export const deleteUnavailablePeriod = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ periodId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await rpc(context.supabase).rpc("trainer_unavailable_period_delete", { _period_id: data.periodId });
    if (error) throw new Error(toFriendlyServiceError(error.message));
    return { ok: true };
  });

// Profile Claim (Slide 37, migration 20261124020000): the profile a signed-in person
// wants to claim, to prefill the Join form. The database checks again on submit that
// the profile still has no account and, for a draft, that the claim code is valid.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRpc = { rpc: (fn: string, args?: Record<string, unknown>) => any };

export type ClaimTarget = {
  expertId: string;
  displayName: string;
  slug: string;
  headline: string | null;
  bio: string | null;
  country: string | null;
  expertiseAreas: string[];
  institution: string | null;
  /** draft: made by the team, reached through the claim link; published: public profile without an account. */
  state: "draft" | "published";
  code: string | null;
};

export const ClaimSearch = z.object({
  code: z.string().trim().toLowerCase().regex(/^[0-9a-f]{24}$/).optional().catch(undefined),
  profile: z.string().trim().min(1).max(200).optional().catch(undefined),
});
export type ClaimSearchParams = z.infer<typeof ClaimSearch>;

const MESSAGES: Record<string, string> = {
  claim_target_not_found:
    "Profil ini tidak bisa diklaim: tautan sudah tidak berlaku (mungkin diganti tim), profil sudah diklaim, atau sudah diarsipkan. Hubungi tim BARUNA untuk tautan baru.",
  authentication_required: "Sesi login berakhir. Silakan masuk kembali.",
};

export function toFriendlyClaimError(message: string | null | undefined): string {
  if (!message) return "Gagal memuat profil yang akan diklaim.";
  if (message.includes("Could not find the function") || message.includes("schema cache")) {
    return "Fitur klaim profil membutuhkan migrasi database 20261124020000.";
  }
  for (const [code, friendly] of Object.entries(MESSAGES)) if (message.includes(code)) return friendly;
  return message;
}

export const getClaimTarget = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) => ClaimSearch.parse(input))
  .handler(async ({ data, context }): Promise<ClaimTarget> => {
    if (!data.code && !data.profile) throw new Error(MESSAGES.claim_target_not_found);
    const { data: result, error } = await (context.supabase as unknown as AnyRpc).rpc("expert_claim_target", {
      _code: data.code ?? null,
      _slug: data.code ? null : (data.profile ?? null),
    });
    if (error) throw new Error(toFriendlyClaimError(error.message));
    return result as ClaimTarget;
  });

// Profil expert tanpa akun ("Candidate Expert Draft", Slide 37 dan Slide 38
// "Perlu expert baru -> Konversi ke Expert Draft"; migration 20261124010000).
// Operators and Admins create a draft profile for someone who has no BARUNA account
// yet and send them the claim link; the person claims it (#3b). Every rule (roles,
// duplicate check, Data Master expertise, double click, optimistic lock) lives in the
// SECURITY DEFINER RPCs; these functions only validate input shape.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// The RPCs of 20261124010000 are not in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRpc = { rpc: (fn: string, args?: Record<string, unknown>) => any };
const rpc = (supabase: unknown) => supabase as AnyRpc;

export type ExpertProfileState = "draft" | "published" | "archived" | "linked";

export type SimilarExpertProfile = {
  id: string;
  displayName: string;
  slug: string;
  state: ExpertProfileState;
  /** Already linked to an account. */
  linked: boolean;
  matchReason: "email" | "name" | "similar_name";
  similarity: number;
};

export type UnlinkedExpertProfile = {
  id: string;
  displayName: string;
  slug: string;
  headline: string | null;
  country: string | null;
  expertiseAreas: string[];
  institution: string | null;
  hasEmail: boolean;
  state: ExpertProfileState;
  /** Only for Operators/Admins, only while the profile is an unclaimed draft. */
  claimCode: string | null;
  claimCodeIssuedAt: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
  request: { id: string; requestNumber: string; status: string } | null;
  openClaims: number;
};

export type UnlinkedExpertList = {
  items: UnlinkedExpertProfile[];
  canManage: boolean;
  counts: { draft: number; published: number; archived: number };
};

export const UNLINKED_SCOPES = ["open", "draft", "published", "archived"] as const;

const ERRORS: Record<string, string> = {
  forbidden: "Hanya Operator atau Admin yang dapat membuat dan mengelola profil tanpa akun.",
  candidate_name_invalid: "Nama lengkap wajib diisi (3–160 karakter).",
  candidate_field_too_long: "Jabatan maksimal 160 karakter, institusi 200, negara 80.",
  candidate_email_invalid: "Format email tidak valid.",
  candidate_note_required: "Tuliskan alasan profil ini dibuat (10–1.000 karakter), misalnya dibutuhkan untuk permintaan SR-… .",
  too_many_expertise: "Maksimal 20 bidang keahlian.",
  request_not_found: "Permintaan Penugasan Expert tidak ditemukan.",
  request_closed: "Permintaan itu sudah selesai atau ditutup, jadi profil tidak dikaitkan dengannya.",
  candidate_not_found: "Profil tidak ditemukan.",
  candidate_not_draft: "Profil ini bukan lagi draf tanpa akun (sudah diklaim, tayang, atau diarsipkan). Muat ulang daftar.",
  stale_candidate: "Profil ini baru saja diubah orang lain. Muat ulang daftar lalu coba lagi.",
  message_required: "Tuliskan alasan (minimal 5 karakter).",
  candidate_has_open_claim: "Ada klaim atas profil ini yang menunggu verifikasi. Putuskan klaim itu dulu di Verifikasi Expert.",
  invalid_scope: "Filter tidak dikenal.",
};

export function toFriendlyExpertProfileError(message: string | null | undefined): string {
  if (!message) return "Gagal memproses profil expert.";
  if (message.includes("Could not find the function") || message.includes("schema cache")) {
    return "Fitur ini membutuhkan migrasi database 20261124010000. Jalankan supabase/check_migrations.sql.";
  }
  const dup = message.match(/candidate_duplicate:\s*(.+)$/);
  if (dup) {
    return `Sudah ada profil dengan nama atau email yang sama: ${dup[1].trim()}. Periksa dulu; bila memang orang yang berbeda, centang "Saya sudah memeriksa, ini orang yang berbeda".`;
  }
  const unknown = message.match(/expertise_unknown:\s*(.+)$/);
  if (unknown) return `Bidang keahlian "${unknown[1].trim()}" tidak ada di Data Master.`;
  for (const [code, friendly] of Object.entries(ERRORS)) {
    if (message.includes(code)) return friendly;
  }
  return message;
}

async function call<T>(supabase: unknown, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(supabase).rpc(fn, args);
  if (error) throw new Error(toFriendlyExpertProfileError(error.message));
  return data as T;
}

export const listUnlinkedExperts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ search: z.string().max(120).optional(), scope: z.enum(UNLINKED_SCOPES).default("open") }).parse(input),
  )
  .handler(async ({ data, context }) =>
    call<UnlinkedExpertList>(context.supabase, "admin_expert_unlinked_list", { _search: data.search ?? null, _scope: data.scope }),
  );

export const checkSimilarExperts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ name: z.string().max(200), email: z.string().max(254).optional() }).parse(input))
  .handler(async ({ data, context }) =>
    call<SimilarExpertProfile[]>(context.supabase, "admin_expert_profile_similar", { _name: data.name, _email: data.email ?? "" }),
  );

const CreateInput = z.object({
  name: z.string().trim().min(3).max(160),
  headline: z.string().trim().max(160).optional(),
  institution: z.string().trim().max(200).optional(),
  country: z.string().trim().max(80).optional(),
  expertise: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  email: z.string().trim().max(254).optional(),
  note: z.string().trim().min(10).max(1000),
  requestId: z.string().uuid().optional(),
  allowDuplicate: z.boolean().default(false),
});

export const createCandidateExpert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => CreateInput.parse(input))
  .handler(async ({ data, context }) =>
    call<{ expertId: string; slug: string; claimCode: string; replayed: boolean; duplicates: SimilarExpertProfile[] }>(
      context.supabase,
      "admin_expert_candidate_create",
      {
        _name: data.name,
        _headline: data.headline ?? null,
        _institution: data.institution ?? null,
        _country: data.country ?? null,
        _expertise: data.expertise,
        _email: data.email ?? null,
        _note: data.note,
        _request_id: data.requestId ?? null,
        _allow_duplicate: data.allowDuplicate,
      },
    ),
  );

export const reissueClaimCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ expertId: z.string().uuid(), expectedUpdatedAt: z.string().min(10).max(40) }).parse(input))
  .handler(async ({ data, context }) =>
    call<{ expertId: string; claimCode: string }>(context.supabase, "admin_expert_candidate_reissue_code", {
      _expert_id: data.expertId,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

export const archiveCandidateExpert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ expertId: z.string().uuid(), reason: z.string().trim().min(5).max(1000), expectedUpdatedAt: z.string().min(10).max(40) }).parse(input),
  )
  .handler(async ({ data, context }) =>
    call<{ expertId: string; status: string }>(context.supabase, "admin_expert_candidate_archive", {
      _expert_id: data.expertId,
      _reason: data.reason,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

// ------------------------------------------------------------- #3b verification
/** Match Check of a claim (public._expert_claim_match, migration 20261124020000). */
export type ClaimMatch = {
  profileHasEmail: boolean;
  /** null when the profile has no contact e-mail to compare with. */
  accountEmailMatches: boolean | null;
  formEmailMatches: boolean | null;
  nameMatch: "same" | "similar" | "different";
  nameSimilarity: number;
  otherOpenClaims: number;
  profileState: ExpertProfileState;
  checkedAt: string;
};

export type ExpertClaimInfo = {
  claim: {
    expertId: string;
    displayName: string;
    slug: string;
    state: ExpertProfileState;
    statement: string;
    match: ClaimMatch;
    claimedAt: string;
  } | null;
  /** The link may still be changed (waiting, first application). */
  linkable: boolean;
  link: {
    expertId: string;
    source: "claim" | "verifier" | null;
    setByName: string | null;
    setAt: string | null;
    displayName: string | null;
    slug: string | null;
    headline: string | null;
    state: ExpertProfileState | "missing";
    matchNow: ClaimMatch | null;
  } | null;
  newProfileChosen: boolean;
  unlinkedMatches: SimilarExpertProfile[];
  updatedAt: string;
};

const LINK_ERRORS: Record<string, string> = {
  forbidden: "Hanya Approver atau Admin yang dapat menentukan penautan profil.",
  self_decision_forbidden: "Anda tidak dapat menentukan penautan untuk pengajuan Anda sendiri.",
  stale_subject: "Pengajuan ini baru saja diubah. Muat ulang lalu coba lagi.",
  link_not_changeable: "Penautan hanya bisa diubah selama pengajuan pertama menunggu keputusan.",
  link_target_unavailable: "Profil itu sudah tertaut ke akun lain atau diarsipkan. Pilih profil lain atau buat profil baru.",
  expert_subject_not_found: "Pengajuan tidak ditemukan.",
};

/** Longest matching code wins ("self_decision_forbidden" also contains "forbidden"). */
function linkErrorText(message: string): string {
  const key = Object.keys(LINK_ERRORS).filter((k) => message.includes(k)).sort((x, y) => y.length - x.length)[0];
  return key ? LINK_ERRORS[key] : message;
}

export const getExpertClaimInfo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ subjectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: result, error } = await rpc(context.supabase).rpc("admin_expert_claim_info", { _subject_id: data.subjectId });
    if (error) {
      if (error.message.includes("Could not find the function") || error.message.includes("schema cache")) return null;
      throw new Error(linkErrorText(error.message));
    }
    return result as ExpertClaimInfo;
  });

export const setExpertLinkTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ subjectId: z.string().uuid(), expertId: z.string().uuid().nullable(), expectedUpdatedAt: z.string().min(10).max(40) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: result, error } = await rpc(context.supabase).rpc("admin_expert_set_link_target", {
      _subject_id: data.subjectId,
      _expert_id: data.expertId,
      _expected_updated_at: data.expectedUpdatedAt,
    });
    if (error) throw new Error(linkErrorText(error.message));
    return result as { subjectId: string; linkExpertId: string | null; updatedAt: string; changed: boolean };
  });

/** Link the BARUNA team sends to the person (no e-mail service yet). */
export function claimLink(origin: string, code: string) {
  return `${origin}/experts/claim?code=${code}`;
}

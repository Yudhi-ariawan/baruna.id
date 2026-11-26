// Training Needs Analysis (TNA) for Request a Training (PB-ACA-06, Slide 25;
// migrations 20261126010000 #2a and 20261126020000 #2b).
// Operators/Admins group similar requests into one TNA, fill in the analysis and a
// recommendation (existing Course Offering, new programme, or not followed up) and
// submit it; another Approver/Admin approves or returns it. Approval decides every
// request in the TNA and, for a new programme, opens a Master Course draft. Every
// rule (roles, two-person rule, review first, double click, optimistic lock) lives in
// the SECURITY DEFINER RPCs; these functions only validate input shape.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// The RPCs of 20261126010000/020000 are not in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRpc = { rpc: (fn: string, args?: Record<string, unknown>) => any };
const rpc = (supabase: unknown) => supabase as AnyRpc;

export type TnaStatus = "draft" | "submitted" | "returned" | "approved" | "withdrawn";
export type TnaRecommendation = "existing_offering" | "new_master_course" | "close";
export type TnaPriority = "high" | "medium" | "low";

export type TnaListItem = {
  id: string;
  reference: string;
  title: string;
  status: TnaStatus;
  recommendation: TnaRecommendation | null;
  priority: TnaPriority | null;
  requestCount: number;
  createdBy: string | null;
  mine: boolean;
  submittedAt: string | null;
  decidedAt: string | null;
  updatedAt: string;
};

export type TnaList = { canAuthor: boolean; canDecide: boolean; items: TnaListItem[] };

export type TnaRequest = {
  id: string;
  reference: string;
  title: string;
  status: string;
  createdAt: string;
  organization: string | null;
  country: string | null;
  participants: string | null;
  competencyGap: string | null;
  hasOpenRevision: boolean;
  reviews: { required: number; submitted: number; approve: number };
  released?: boolean;
  similarity?: number;
  inThis?: boolean;
};

export type TnaDetail = {
  id: string;
  reference: string;
  title: string;
  status: TnaStatus;
  summary: string | null;
  competencyGap: string | null;
  targetParticipants: string | null;
  participantEstimate: number | null;
  priority: TnaPriority | null;
  recommendation: TnaRecommendation | null;
  recommendedOfferingId: string | null;
  proposedCourseTitle: string | null;
  recommendationNote: string | null;
  offering: { id: string; code: string; title: string; available: boolean } | null;
  createdBy: string | null;
  submittedBy: string | null;
  decidedBy: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  withdrawnReason: string | null;
  createdAt: string;
  updatedAt: string;
  requests: TnaRequest[];
  /** First thing missing before the TNA can be submitted/approved (error code). */
  problem: string | null;
  mine: boolean;
  canEdit: boolean;
  canSubmit: boolean;
  canWithdraw: boolean;
  canDecide: boolean;
  decideBlockedReason: "author" | "participant" | null;
};

export type TnaOfferingOption = { id: string; code: string; title: string; learningModel: string | null; courseTitle: string | null };

export type TnaOfferingBrief = { id: string; code: string; title: string; available: boolean; path: string | null };

export type TnaProgramBrief = {
  draftId: string;
  draftStatus: string;
  title: string;
  owner: string | null;
  stage: "preparing" | "in_review" | "approved" | "stopped";
  course: { id: string; code: string; title: string; status: string } | null;
  offerings: TnaOfferingBrief[];
};

export type TnaOutcome = {
  status: TnaStatus;
  recommendation: TnaRecommendation | null;
  offering: TnaOfferingBrief | null;
  program: TnaProgramBrief | null;
  canOpenProgram: boolean;
};

export type TnaForRequest = { id: string; reference: string; title: string; status: TnaStatus; recommendation: TnaRecommendation | null } | null;

const ERRORS: Record<string, string> = {
  authentication_required: "Silakan masuk kembali.",
  forbidden: "Anda tidak memiliki akses untuk langkah ini.",
  tna_title_invalid: "Judul TNA wajib diisi (3–200 karakter).",
  tna_requests_required: "Pilih minimal satu permintaan pelatihan untuk TNA ini.",
  tna_too_many_requests: "Satu TNA paling banyak berisi 50 permintaan.",
  tna_request_not_found: "Permintaan pelatihan tidak ditemukan.",
  tna_not_found: "TNA tidak ditemukan.",
  tna_not_author: "Hanya penyusun TNA ini yang bisa mengubahnya.",
  tna_not_editable: "TNA ini sudah diajukan, disetujui, atau ditarik, jadi tidak bisa diubah lagi.",
  tna_stale: "TNA ini baru saja diubah (mungkin dari perangkat lain). Muat ulang halaman lalu coba lagi.",
  tna_fields_invalid: "Isian TNA tidak terbaca. Muat ulang halaman lalu coba lagi.",
  tna_field_too_long: "Ada isian yang terlalu panjang (ringkasan dan kesenjangan maks. 4.000 karakter, sasaran 500, alasan 2.000).",
  tna_estimate_invalid: "Perkiraan jumlah peserta harus bilangan bulat 1–100.000.",
  tna_priority_invalid: "Prioritas tidak dikenal.",
  tna_recommendation_invalid: "Rekomendasi tidak dikenal.",
  tna_offering_not_available: "Course Offering itu tidak tayang lagi (atau sedang diturunkan Publisher). Pilih program lain.",
  tna_summary_required: "Ringkasan analisis wajib diisi (minimal 20 karakter).",
  tna_gap_required: "Kesenjangan kompetensi wajib diisi (minimal 20 karakter).",
  tna_target_required: "Sasaran peserta wajib diisi.",
  tna_estimate_required: "Perkiraan jumlah peserta wajib diisi.",
  tna_priority_required: "Pilih prioritas.",
  tna_recommendation_required: "Pilih rekomendasi.",
  tna_course_title_required: "Tuliskan judul usulan program baru (3–200 karakter).",
  tna_note_required: "Alasan rekomendasi wajib diisi (minimal 20 karakter). Alasan ini dibaca pemohon.",
  tna_reason_required: "Tuliskan alasan penarikan (minimal 5 karakter).",
  tna_not_submitted: "TNA ini sudah diputuskan atau belum diajukan. Muat ulang halaman.",
  tna_self_decision: "Penyusun atau pengaju TNA tidak boleh memutuskan TNA-nya sendiri.",
  tna_decision_invalid: "Keputusan tidak dikenal.",
  tna_return_note_required: "Tuliskan catatan untuk penyusun (minimal 10 karakter).",
  search_too_long: "Kata pencarian terlalu panjang.",
};

function withTitle(message: string, code: string, text: (title: string) => string): string | null {
  const m = message.match(new RegExp(`${code}:\\s*(.+)$`));
  return m ? text(m[1].trim()) : null;
}

export function toFriendlyTnaError(message: string | null | undefined): string {
  if (!message) return "Gagal memproses TNA.";
  if (message.includes("Could not find the function") || message.includes("schema cache")) {
    return "Fitur TNA membutuhkan migrasi database 20261126010000 dan 20261126020000. Jalankan supabase/check_migrations.sql.";
  }
  const changed = message.match(/tna_request_changed:\s*(.+)$/);
  const inner = changed ? changed[1] : message;
  const prefix = changed
    ? "Ada permintaan yang berubah sejak TNA diajukan (ditarik pemohon, dikembalikan, atau direview ulang). Kembalikan TNA ke penyusun agar diperbarui. "
    : "";
  const specific =
    withTitle(inner, "tna_request_not_reviewed", (t) => `Permintaan "${t}" belum selesai direview substansi, sedang menunggu revisi pemohon, atau sudah ditarik/diputuskan. TNA baru bisa diajukan setelah semua permintaannya selesai direview.`) ??
    withTitle(inner, "tna_request_not_recommended", (t) => `Reviewer tidak merekomendasikan permintaan "${t}". Rekomendasi TNA yang menindaklanjuti (program yang ada atau program baru) hanya untuk permintaan yang direkomendasikan; pilih "Tidak layak" atau keluarkan permintaan itu.`) ??
    withTitle(inner, "tna_request_taken", (t) => `Permintaan "${t}" sudah ada di TNA lain.`) ??
    withTitle(inner, "tna_request_not_open", (t) => `Permintaan "${t}" sudah diputuskan atau ditarik pemohon.`) ??
    withTitle(inner, "tna_decider_is_requester", (t) => `Anda adalah pemohon "${t}", jadi tidak boleh menyetujui TNA ini.`) ??
    withTitle(inner, "tna_decider_reviewed_request", (t) => `Anda mereview permintaan "${t}", jadi TNA ini harus disetujui Approver/Admin lain.`);
  if (specific) return prefix + specific;
  for (const [code, friendly] of Object.entries(ERRORS)) {
    if (inner.includes(code)) return prefix + friendly;
  }
  return message;
}

async function call<T>(supabase: unknown, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await rpc(supabase).rpc(fn, args);
  if (error) throw new Error(toFriendlyTnaError(error.message));
  return data as T;
}

const Id = z.object({ id: z.string().uuid() });
const Expected = z.string().min(10).max(64);

export const listTna = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => call<TnaList>(context.supabase, "tna_list"));

export const getTna = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) => Id.parse(input))
  .handler(async ({ data, context }) => call<TnaDetail>(context.supabase, "tna_get", { _id: data.id }));

export const getTnaOutcome = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) => Id.parse(input))
  .handler(async ({ data, context }) => call<TnaOutcome>(context.supabase, "tna_outcome", { _id: data.id }));

export const getTnaCandidates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ analysisId: z.string().uuid().nullable().default(null), search: z.string().max(200).optional() }).parse(input),
  )
  .handler(async ({ data, context }) =>
    call<TnaRequest[]>(context.supabase, "tna_candidate_requests", { _analysis_id: data.analysisId, _search: data.search ?? null }),
  );

export const getTnaOfferingOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => call<TnaOfferingOption[]>(context.supabase, "tna_offering_options"));

export const getTnaForRequest = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ subjectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => call<TnaForRequest>(context.supabase, "tna_for_request", { _subject_id: data.subjectId }));

export const createTna = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ title: z.string().trim().min(3).max(200), subjectIds: z.array(z.string().uuid()).min(1).max(50) }).parse(input),
  )
  .handler(async ({ data, context }) =>
    call<string>(context.supabase, "tna_create", { _title: data.title, _subject_ids: data.subjectIds }),
  );

export const TnaFields = z.object({
  title: z.string().trim().min(3).max(200),
  summary: z.string().trim().max(4000),
  competencyGap: z.string().trim().max(4000),
  targetParticipants: z.string().trim().max(500),
  participantEstimate: z.number().int().min(1).max(100000).nullable(),
  priority: z.enum(["high", "medium", "low"]).nullable(),
  recommendation: z.enum(["existing_offering", "new_master_course", "close"]).nullable(),
  recommendedOfferingId: z.string().uuid().nullable(),
  proposedCourseTitle: z.string().trim().max(200),
  recommendationNote: z.string().trim().max(2000),
});
export type TnaFieldsInput = z.infer<typeof TnaFields>;

export const saveTna = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ id: z.string().uuid(), fields: TnaFields, expectedUpdatedAt: Expected }).parse(input))
  .handler(async ({ data, context }) =>
    call<string>(context.supabase, "tna_save", { _id: data.id, _fields: data.fields, _expected_updated_at: data.expectedUpdatedAt }),
  );

export const setTnaRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        id: z.string().uuid(),
        add: z.array(z.string().uuid()).max(50).default([]),
        remove: z.array(z.string().uuid()).max(50).default([]),
        expectedUpdatedAt: Expected,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    call<string>(context.supabase, "tna_set_requests", {
      _id: data.id,
      _add: data.add,
      _remove: data.remove,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

export const submitTna = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ id: z.string().uuid(), expectedUpdatedAt: Expected }).parse(input))
  .handler(async ({ data, context }) =>
    call<string>(context.supabase, "tna_submit", { _id: data.id, _expected_updated_at: data.expectedUpdatedAt }),
  );

export const withdrawTna = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().min(5).max(1000), expectedUpdatedAt: Expected }).parse(input),
  )
  .handler(async ({ data, context }) =>
    call<null>(context.supabase, "tna_withdraw", { _id: data.id, _reason: data.reason, _expected_updated_at: data.expectedUpdatedAt }),
  );

export const decideTna = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        id: z.string().uuid(),
        decision: z.enum(["approve", "return"]),
        note: z.string().trim().max(2000).default(""),
        expectedUpdatedAt: Expected,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    call<{ status: string; requests?: number; outcome?: { programDraftId?: string } }>(context.supabase, "tna_decide", {
      _id: data.id,
      _decision: data.decision,
      _note: data.note || null,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

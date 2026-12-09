// ============================================================================
// BARUNA Learning Architecture — Server functions (Phase 1 backend)
// ----------------------------------------------------------------------------
// All authoritative learning data lives on the backend and is scoped to the
// authenticated user via RLS. Certificates are issued only after server-side
// eligibility validation.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getModuleStorageSignedUrl(
  supabaseAdmin: any,
  storagePath: string,
  expiresIn = 86400,
  bucket?: string,
): Promise<string | null> {
  if (!storagePath) return null;

  // If a public Supabase URL was saved (e.g. from getPublicUrl), extract bucket and path to sign it properly
  if (storagePath.includes("/storage/v1/object/public/")) {
    const parts = storagePath.split("/storage/v1/object/public/")[1];
    if (parts) {
      const slashIdx = parts.indexOf("/");
      if (slashIdx !== -1) {
        const extractedBucket = parts.slice(0, slashIdx);
        const extractedPath = parts.slice(slashIdx + 1);
        return getModuleStorageSignedUrl(supabaseAdmin, extractedPath, expiresIn, extractedBucket);
      }
    }
  }

  // Already a signed URL or external absolute URL
  if (storagePath.includes("/storage/v1/object/sign/") || (storagePath.startsWith("http") && !storagePath.includes("supabase.co/storage/"))) {
    return storagePath;
  }

  const primaryBucket =
    bucket || (storagePath.includes("/modules/") ? "expert-applications" : "module-attachments");
  try {
    const { data: signed, error } = await supabaseAdmin.storage
      .from(primaryBucket)
      .createSignedUrl(storagePath, expiresIn);
    if (!error && signed?.signedUrl) {
      return signed.signedUrl;
    }
    const altBucket =
      primaryBucket === "module-attachments" ? "expert-applications" : "module-attachments";
    const { data: altSigned } = await supabaseAdmin.storage
      .from(altBucket)
      .createSignedUrl(storagePath, expiresIn);
    return altSigned?.signedUrl ?? null;
  } catch {
    return null;
  }
}

// ─── Public reads (no auth required) ───────────────────────────────────────

export const listOfferings = createServerFn({ method: "GET" }).handler(async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
  const supabase = createClient(process.env.SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  const { data, error } = await supabase
    .from("course_offerings")
    .select(
      "id, offering_code, offering_title, master_course_id, learning_engine_version, legacy_learn_path, shared_learn_path, status, cohort_name, year, master_courses(course_code, title, description, legacy_course_id)",
    );
  if (error) throw new Error(error.message);
  return data ?? [];
});

export const getOfferingByCode = createServerFn({ method: "GET" })
  .validator((d) => z.object({ code: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
    const supabase = createClient(process.env.SUPABASE_URL!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    // Payment scheme columns (3.3): what the participant pays and who is billed.
    const PAYMENT = " learning_model, self_paced_access_model, cohort_payment_responsibility,";
    const PAYER = " payer_name, participant_share_percent,";
    const columns = (withDocs: boolean, withPayer = true) =>
      `id, offering_code, offering_title, master_course_id, learning_engine_version, legacy_learn_path, shared_learn_path, status, cohort_name, year, access_mode, enrolment_access_rule,${PAYMENT}${withPayer ? PAYER : ""}${withDocs ? " required_documents," : ""} master_courses(id, course_code, title, description, legacy_course_id, learning_template_id)`;
    let res = await supabase.from("course_offerings").select(columns(true)).eq("offering_code", data.code).maybeSingle();
    // Before migration 20261207010000 the payer columns do not exist yet.
    if (res.error && /payer_name|participant_share_percent/.test(res.error.message)) {
      res = await supabase.from("course_offerings").select(columns(true, false)).eq("offering_code", data.code).maybeSingle();
    }
    // Before migration 20261110020000 the documents column does not exist yet.
    if (res.error && /required_documents/.test(res.error.message)) {
      res = await supabase.from("course_offerings").select(columns(false, false)).eq("offering_code", data.code).maybeSingle();
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const offering = res.data as any;
    const error = res.error;
    if (error) throw new Error(error.message);
    if (!offering) return null;
    const { data: modules } = await supabase
      .from("master_modules")
      .select("id, module_code, title, sequence, learning_hours")
      .eq("master_course_id", offering.master_course_id)
      .order("sequence");
    const mc = Array.isArray(offering.master_courses)
      ? offering.master_courses[0]
      : offering.master_courses;
    return { ...offering, master_courses: mc, modules: modules ?? [] };
  });

// Safe route resolver — enforces feature-flag gating.
export const resolveOfferingRoute = createServerFn({ method: "GET" })
  .validator((d) => z.object({ code: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
    const supabase = createClient(process.env.SUPABASE_URL!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: offering } = await supabase
      .from("course_offerings")
      .select("id, offering_code, learning_engine_version, legacy_learn_path, shared_learn_path")
      .eq("offering_code", data.code)
      .maybeSingle();
    if (!offering) return { engine: "legacy" as const, path: null };
    const { data: flag } = await supabase
      .from("learning_feature_flags")
      .select("engine_version, enabled")
      .eq("course_offering_id", offering.id)
      .maybeSingle();
    // Missing flag defaults safely to legacy
    const engine = flag?.enabled && flag.engine_version === "shared_v1" ? "shared_v1" : "legacy";
    const path =
      engine === "shared_v1"
        ? offering.shared_learn_path ?? `/academy/course/${offering.offering_code}`
        : offering.legacy_learn_path ?? null;
    return { engine, path, offeringCode: offering.offering_code };
  });

// ─── Authenticated participant operations ─────────────────────────────────

export const listMyEnrolments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("enrolments")
      .select(
        "id, course_offering_id, enrolment_status, completion_status, enrolment_date, updated_at, course_offerings(offering_code, offering_title, learning_engine_version, legacy_learn_path, shared_learn_path, master_courses(course_code, title))",
      )
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    // Review state of each enrolment (My Learning). Empty until migration 20261109010000 ran.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: reviews } = await (context.supabase as any).from("course_completions").select("enrolment_id, status");
    const reviewOf = new Map(((reviews ?? []) as Array<{ enrolment_id: string; status: string }>).map((r) => [r.enrolment_id, r.status]));
    return (data ?? []).map((row) => ({ ...row, review_status: reviewOf.get(row.id) ?? null }));
  });

const LEARNING_ERRORS: Record<string, string> = {
  approval_required:
    "Kursus ini memerlukan persetujuan admin. Ajukan pendaftaran terlebih dahulu dan tunggu persetujuan.",
  offering_not_found: "Kursus tidak ditemukan.",
  certificate_requires_approval: "Sertifikat diterbitkan setelah kelulusan disetujui Reviewer/Admin BARUNA.",
  certificate_type_not_available: "Jenis sertifikat ini belum tersedia. Saat ini hanya sertifikat kelulusan yang bisa diterbitkan.",
  offering_closed: "Pendaftaran kursus ini sudah ditutup.",
  enrolment_window_closed: "Saat ini di luar periode pendaftaran kursus ini.",
  enrolment_not_found: "Data pendaftaran kursus tidak ditemukan.",
  enrolment_not_active: "Pendaftaran kursus ini sudah tidak aktif.",
  activity_not_in_course: "Aktivitas ini bukan bagian dari kursus.",
  // 3.3 hari 3 (migration 20261207030000): learning opens once the enrolment bill is verified.
  payment_verification_required:
    "Akses belajar terbuka setelah pembayaran diverifikasi. Kirim bukti bayar di panel tagihan (Your bill).",
  invalid_evaluation_type: "Jenis evaluasi tidak valid.",
  response_too_large: "Jawaban evaluasi terlalu besar.",
  invalid_certificate_type: "Jenis sertifikat tidak valid.",
};
/** Reasons returned by check_certificate_eligibility (migration 20261105010000). */
export const ELIGIBILITY_REASONS: Record<string, string> = {
  modules_incomplete: "Selesaikan semua modul terlebih dahulu.",
  completion_evaluation_missing: "Kirim evaluasi akhir di tab Evaluation terlebih dahulu.",
  completion_evaluation_not_configured:
    "Evaluasi akhir kursus ini belum disiapkan oleh admin. Hubungi admin BARUNA.",
  // Aturan Kelulusan (migration 20261123020000).
  attendance_below_minimum: "Kehadiran Anda belum mencapai minimal yang ditetapkan program.",
  attendance_not_recorded: "Program ini mewajibkan kehadiran, dan kehadiran Anda belum dicatat penyelenggara.",
  // 3.3 hari 4 (migration 20261207050000): released automatically once the payment is verified.
  certificate_payment_required:
    "Sertifikat terbit otomatis setelah pembayaran diverifikasi. Lihat tagihan Anda di panel kanan halaman course.",
  // Before migration 20261105010000 (old evaluation table).
  evaluation_missing: "Isi evaluasi kursus terlebih dahulu.",
  no_modules_configured: "Kursus ini belum memiliki modul.",
  enrolment_not_active: "Pendaftaran kursus ini sudah tidak aktif.",
  enrolment_not_found: "Pendaftaran tidak ditemukan.",
};

export function eligibilityReasonText(reason: string | undefined | null): string {
  if (!reason) return "Belum memenuhi syarat sertifikat.";
  return ELIGIBILITY_REASONS[reason] ?? reason;
}

/** Learning writes go through SECURITY DEFINER RPCs (migration 20261020010000). */
function toFriendlyLearningError(message: string | undefined | null): string {
  if (!message) return "Terjadi kesalahan. Coba lagi.";
  if (/Could not find the function|schema cache/.test(message)) {
    return "Fitur ini membutuhkan migrasi database 20261020010000. Jalankan supabase/check_migrations.sql.";
  }
  const notEligible = message.match(/not_eligible:(\w+)/);
  if (notEligible) {
    return `Belum memenuhi syarat sertifikat: ${ELIGIBILITY_REASONS[notEligible[1]] ?? notEligible[1]}`;
  }
  for (const [code, friendly] of Object.entries(LEARNING_ERRORS)) {
    if (message.includes(code)) return friendly;
  }
  return message;
}

async function callLearningRpc<T>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: { supabase: any },
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await context.supabase.rpc(fn, args);
  if (error) throw new Error(toFriendlyLearningError(error.message));
  return data as T;
}

type EnrolmentRow = { id: string; enrolment_status: string; completion_status: string };

/**
 * Open/registered offerings may be self-enrolled; approval-required ones only after
 * an admin approved the application (the database decides, so the SDK cannot skip it).
 */
export const enrolInOffering = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ offeringCode: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const row = await callLearningRpc<EnrolmentRow & { created: boolean }>(context, "learning_enrol", {
      _offering_code: data.offeringCode,
    });
    return { id: row.id, enrolment_status: row.enrolment_status, completion_status: row.completion_status };
  });

export const getEnrolmentDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ offeringCode: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: offering } = await context.supabase
      .from("course_offerings")
      .select("id")
      .eq("offering_code", data.offeringCode)
      .maybeSingle();
    if (!offering) return null;
    const { data: enrolment } = await context.supabase
      .from("enrolments")
      .select("id, enrolment_status, completion_status, enrolment_date")
      .eq("course_offering_id", offering.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!enrolment) return null;
    const [{ data: progress }, { data: evaluations }, { data: certificates }] = await Promise.all([
      context.supabase
        .from("progress_records")
        .select("learning_activity_id, status, progress_value, completed_at")
        .eq("enrolment_id", enrolment.id),
      context.supabase
        .from("evaluations")
        .select("evaluation_type, submitted_at, completion_status")
        .eq("enrolment_id", enrolment.id),
      context.supabase
        .from("certificates")
        .select("id, certificate_type, certificate_number, issue_date, verification_reference")
        .eq("enrolment_id", enrolment.id),
    ]);
    return { enrolment, progress: progress ?? [], evaluations: evaluations ?? [], certificates: certificates ?? [] };
  });

export const markActivityComplete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        enrolmentId: z.string().uuid(),
        activityId: z.string().min(1).max(200),
        status: z.enum(["in-progress", "completed"]).default("completed"),
        progressValue: z.number().min(0).max(100).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // The RPC checks ownership, an active enrolment and that the activity is a module of the course.
    return callLearningRpc<{ id: string; status: string }>(context, "learning_progress_mark", {
      _enrolment_id: data.enrolmentId,
      _activity_id: data.activityId,
      _status: data.status,
      _progress: data.progressValue ?? null,
    });
  });

export const submitEvaluation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        enrolmentId: z.string().uuid(),
        evaluationType: z.string().min(1).max(60),
        responseData: z.record(z.unknown()).default({}),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    return callLearningRpc<{ id: string; evaluation_type: string }>(context, "learning_evaluation_submit", {
      _enrolment_id: data.enrolmentId,
      _evaluation_type: data.evaluationType,
      _response: data.responseData,
    });
  });

export const checkEligibility = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ enrolmentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: result, error } = await context.supabase.rpc("check_certificate_eligibility", {
      _enrolment_id: data.enrolmentId,
    });
    if (error) throw new Error(error.message);
    return result as {
      eligible: boolean;
      reason?: string;
      completed?: number;
      required?: number;
      completion_status?: "pending_review" | "remedial" | "approved" | null;
      decision_note?: string | null;
      certificate_held_reason?: string | null;
      /** Since migration 20261123020000. */
      evaluation_required?: boolean;
      completion_evaluation_submitted?: boolean;
      attendance?: { required_pct: number; sessions_recorded: number; sessions_attended: number; pct: number | null; met: boolean } | null;
    };
  });

export type CertificateVerification =
  | { found: false }
  | {
      found: true;
      certificate_number: string;
      status: string;
      certificate_type: string;
      issue_date: string;
      program: string;
      holder: string;
    };

/** Public lookup of one exact certificate number (no login). The holder name is masked. */
export const verifyCertificate = createServerFn({ method: "GET" })
  .validator((d) => z.object({ number: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data }): Promise<CertificateVerification> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("verify_certificate", { _number: data.number });
    if (error) throw new Error(toFriendlyLearningError(error.message));
    return (result ?? { found: false }) as unknown as CertificateVerification;
  });

export const listMyCertificates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("certificates")
      .select(
        "id, certificate_type, certificate_number, issue_date, verification_reference, certificate_status, course_offerings(offering_code, offering_title, master_courses(title))",
      )
      .eq("learner_id", context.userId)
      .eq("certificate_status", "issued")
      .order("issue_date", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

// Per-user rollback: switch the current user's local pilot back to the legacy
// experience by marking their enrolment withdrawn. Server data is preserved.
export const rollbackOwnEnrolment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ enrolmentId: z.string().uuid(), reason: z.string().max(500).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await callLearningRpc(context, "learning_enrolment_withdraw", {
      _enrolment_id: data.enrolmentId,
      _reason: data.reason ?? null,
    });
    return { ok: true };
  });

export type PublishedModuleDocument = {
  type: string;
  name: string;
  size: number;
  fileType: string | null;
  downloadUrl: string | null;
};

export type PublishedModuleTrainer = {
  name: string;
  headline: string | null;
  institution: string | null;
  avatarUrl: string | null;
  slug: string | null;
};

export type CustomQuizQuestion = {
  id: number | string;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation?: string;
};

export type PublishedModuleDetail = {
  id: string;
  title: string;
  summary: string;
  moduleType: string;
  language: string;
  hours: number;
  targetParticipants: string | null;
  learningObjectives: string[];
  competencyOutcomes: string | null;
  topic: string;
  competency: string;
  assessmentMethod: string;
  passingScore: number;
  /** Final quiz time limit set by the trainer (minutes); null = no limit. */
  quizTimeLimitMinutes: number | null;
  trainer: PublishedModuleTrainer;
  documents: PublishedModuleDocument[];
  publishedAt: string;
  /** Questions only — answer keys never leave the server (see gradePublishedModuleQuiz). */
  quizQuestions?: PublicQuizQuestion[];
  /** True for the public summary: documents have no download links and quiz questions are omitted. */
  contentLocked?: boolean;
  /** Set when quizQuestions are in the participant's own order; sent back when grading. */
  quizOrderVersion?: "u1";
};

export type PublicQuizQuestion = Omit<CustomQuizQuestion, "correctAnswer" | "explanation">;

/**
 * Public preview of a published module: metadata and the cover image only. The
 * learning material (documents, quiz) is served by getEnrolledModuleContent.
 */
export const getPublishedModuleDetail = createServerFn({ method: "GET" })
  .validator((d) => z.object({ moduleId: z.string() }).parse(d))
  .handler(async ({ data }): Promise<PublishedModuleDetail | null> => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.moduleId);
    if (!isUuid) return null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { buildPublishedModuleDetail } = await import("./published-module.server");
      return await buildPublishedModuleDetail(supabaseAdmin, data.moduleId, "preview");
    } catch (err) {
      console.error("Error in getPublishedModuleDetail:", err);
      return null;
    }
  });

/**
 * Who may open a module's learning material is decided by the database
 * (public.can_access_module_content, migration 20261020020000): a participant
 * whose enrollment in this module was approved, the module's author, and an
 * admin/approver. Demo Mode and browser storage never grant it.
 */
async function assertModuleContentAccess(userId: string, moduleId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabaseAdmin as any).rpc("can_access_module_content", {
    _uid: userId,
    _module_id: moduleId,
  });
  if (error) {
    if (/Could not find the function|schema cache/.test(error.message)) {
      throw new Error("Fitur ini membutuhkan migrasi database 20261020020000. Jalankan supabase/check_migrations.sql.");
    }
    throw new Error(`Gagal memeriksa hak akses modul: ${error.message}`);
  }
  if (data !== true) {
    const { COURSE_ACCESS_DENIED_MESSAGE } = await import("./course-access.server");
    throw new Error(COURSE_ACCESS_DENIED_MESSAGE);
  }
}

/** Full learning material of a published module (every document link and the quiz questions). */
export const getEnrolledModuleContent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ moduleId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<PublishedModuleDetail> => {
    await assertModuleContentAccess(context.userId, data.moduleId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { buildPublishedModuleDetail } = await import("./published-module.server");
    const detail = await buildPublishedModuleDetail(supabaseAdmin, data.moduleId, "content");
    if (!detail) throw new Error("Modul tidak ditemukan atau tidak sedang tayang.");
    // Final quiz in this participant's own order (questions and options); grading
    // recomputes the same order from the session user, never from the browser.
    if (detail.quizQuestions?.length) {
      const { QUIZ_ORDER_VERSION, applyQuizOrder, quizOrderFor } = await import("./quiz-shuffle");
      const order = quizOrderFor(context.userId, data.moduleId, detail.quizQuestions.map((q) => q.options.length));
      detail.quizQuestions = applyQuizOrder(detail.quizQuestions, order);
      detail.quizOrderVersion = QUIZ_ORDER_VERSION;
    }
    return detail;
  });

export type QuizGradeResult = {
  score: number;
  passed: boolean;
  passingScore: number;
  /** Per-question keys: only after a pass (a failed attempt must not hand out the answers). */
  results: Array<{ correct: boolean; correctAnswer: number; explanation: string | null }> | null;
  /** The server learning record of this attempt (migration 20261021100000). */
  record: import("./quiz-record.server").QuizRecordResult;
};

/**
 * Grades a published module quiz on the server and records the attempt; a pass
 * here is the only way the module becomes "passed" (decision 21 Okt 2026: only
 * the trainer's official quiz counts). Answer keys live in module_quiz_answer_keys
 * (service role only) and are revealed only after a pass.
 */
export const gradePublishedModuleQuiz = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        moduleId: z.string().uuid(),
        /** Display order; null = unanswered (allowed only when the time limit ran out). */
        answers: z.array(z.number().int().min(0).max(100).nullable()).min(1).max(500),
        /** Sent by clients that show the per-participant order; absent = stored order (older open tabs). */
        orderVersion: z.literal("u1").optional(),
        /** Sent by clients that use the quiz session (migration 20261209010000). */
        session: z.literal(true).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<QuizGradeResult> => {
    // Grading reveals the answer keys, so it follows the same rule as the material.
    await assertModuleContentAccess(context.userId, data.moduleId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // A module with an interactive video: the final quiz opens after the video.
    const { assertVideoDoneBeforeQuiz } = await import("./interactive-video.server");
    await assertVideoDoneBeforeQuiz(supabaseAdmin, context.userId, data.moduleId);
    const { parseQuizQuestions, publishedQuizSource } = await import("./published-module.server");
    const { data: mod, error: modErr } = await supabaseAdmin
      .from("module_registry")
      .select("id, title, estimated_learning_hours, current_status, visibility, metadata, assessment_approach")
      .eq("id", data.moduleId)
      .maybeSingle();
    if (modErr) throw new Error(`Gagal memuat modul: ${modErr.message}`);
    if (!mod || mod.current_status !== "published" || mod.visibility !== "public") {
      throw new Error("Modul tidak ditemukan atau tidak sedang tayang.");
    }

    const questions = parseQuizQuestions(publishedQuizSource(mod as unknown as Record<string, unknown>));
    if (!questions?.length) throw new Error("Modul ini belum memiliki kuis resmi dari trainer.");
    if (data.answers.length !== questions.length) {
      throw new Error("Jawab semua pertanyaan kuis sebelum mengirim.");
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: keyRow, error: keyErr } = await (supabaseAdmin as any)
      .from("module_quiz_answer_keys")
      .select("questions")
      .eq("module_id", data.moduleId)
      .maybeSingle();
    if (keyErr) throw new Error(`Gagal memuat kunci jawaban: ${keyErr.message}`);
    const keys = Array.isArray(keyRow?.questions) ? (keyRow.questions as Array<Record<string, unknown>>) : [];
    const keyAt = new Map(keys.map((k) => [Number(k.index), k]));

    const { identityOrder, quizOrderFor, toDisplayChoice, toOriginalChoice } = await import("./quiz-shuffle");
    const counts = questions.map((q) => q.options.length);
    const order = data.orderVersion ? quizOrderFor(context.userId, data.moduleId, counts) : identityOrder(counts);
    // A missing key must not silently grade every question against option A (checked
    // before the session is closed, so a module without keys never eats an attempt).
    for (const orig of order.questions) {
      const key = keyAt.get(questions[orig].rawIndex);
      if (!key || !Number.isInteger(Number(key.correctAnswer))) {
        throw new Error("Kunci jawaban kuis modul ini belum tersedia. Hubungi admin BARUNA.");
      }
    }

    const assessment = (mod.assessment_approach as Record<string, unknown>) ?? {};
    const rawPassing = Number(assessment.passing_score ?? 70);
    const passingScore = Number.isFinite(rawPassing) ? Math.min(100, Math.max(0, Math.round(rawPassing))) : 70;

    // Quiz session (migration 20261209010000, PB-ACA-04 "Assessment Submission"): closing
    // it is atomic, so a double submit cannot record two attempts; a timed quiz must have
    // one; a late submit is graded from the answers the server saved before the deadline.
    const { parseQuizTimeLimit, parseQuizMaxAttempts, parseShowReview, answersForGrading } = await import("./quiz-session");
    const { finishQuizSession, reopenQuizSession, QUIZ_SESSION_MIGRATION_MESSAGE, QUIZ_ATTEMPTS_EXHAUSTED_MESSAGE } =
      await import("./quiz-session.server");
    const timeLimit = parseQuizTimeLimit(assessment.time_limit_minutes);
    // Set by the trainer (migration 20261209020000); enforced by learning_record_quiz_attempt.
    const maxAttempts = parseQuizMaxAttempts(assessment.max_attempts);
    const showReview = parseShowReview(assessment.show_review);
    const session = await finishQuizSession(supabaseAdmin, context.userId, data.moduleId);
    if (session === null && timeLimit) throw new Error(QUIZ_SESSION_MIGRATION_MESSAGE);
    // A scheduled module (20261209030000) also needs a session: no submit outside the schedule.
    if (session && !session.found && (timeLimit || data.session || session.scheduled)) {
      throw new Error("Jawaban kuis ini sudah dikirim, atau sesi kuis belum dimulai. Muat ulang halaman untuk melihat hasilnya.");
    }
    const open = session?.found ? session : null;

    try {
      if (open && open.questionCount !== questions.length) {
        throw new Error("Kuis modul ini baru saja diperbarui trainer. Muat ulang halaman lalu mulai kuis lagi.");
      }
      const flags = { timeUp: Boolean(open?.timeUp), late: Boolean(open?.late) };
      const answers = open
        ? answersForGrading(data.answers, open.answers ?? {}, questions.length, flags)
        : data.answers;
      if (!flags.timeUp && answers.some((a) => a === null || a === undefined)) {
        throw new Error("Jawab semua pertanyaan kuis sebelum mengirim.");
      }

      // Results follow the order the participant saw (display position i); unanswered = wrong.
      const results = order.questions.map((orig, i) => {
        const q = questions[orig];
        const key = keyAt.get(q.rawIndex)!;
        const correctOriginal = Math.max(0, Math.min(q.options.length - 1, Number(key.correctAnswer)));
        const picked = answers[i];
        return {
          correct: picked !== null && picked !== undefined && toOriginalChoice(order, i, picked) === correctOriginal,
          correctAnswer: toDisplayChoice(order, i, correctOriginal),
          explanation: typeof key.explanation === "string" && key.explanation.trim() ? key.explanation.trim() : null,
        };
      });

      const correctCount = results.filter((r) => r.correct).length;
      const score = Math.round((correctCount / results.length) * 100);
      const passed = score >= passingScore;

      const { recordServerQuizAttempt } = await import("./quiz-record.server");
      const record = await recordServerQuizAttempt(supabaseAdmin, {
        userId: context.userId,
        code: data.moduleId,
        kind: "published",
        correct: correctCount,
        total: results.length,
        passMark: passingScore,
        maxAttempts,
        title: (mod as { title?: string | null }).title ?? null,
        hours: (mod as { estimated_learning_hours?: number | null }).estimated_learning_hours ?? null,
      });
      // The trainer may hide the answer review (simultaneous test: keys must not be shared).
      return { score, passed, passingScore, results: passed && showReview ? results : null, record };
    } catch (err) {
      // Nothing was recorded: give the participant their session (and answers) back,
      // unless no attempt is left (the session could never be graded).
      const exhausted = err instanceof Error && err.message === QUIZ_ATTEMPTS_EXHAUSTED_MESSAGE;
      if (open?.sessionId && !exhausted) await reopenQuizSession(supabaseAdmin, context.userId, open.sessionId);
      throw err;
    }
  });

/**
 * The catalogue is public. Keys that describe the learning content itself (quiz questions,
 * attachment lists with storage paths, assessment details) never leave the server here;
 * they are served by getEnrolledModuleContent to people with access.
 */
const CATALOG_HIDDEN_METADATA_KEYS = [
  "quiz_questions",
  "attached_resources",
  "documents",
  "assessment_approach",
  "read_notification_ids",
];

function publicCatalogMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...meta };
  for (const key of CATALOG_HIDDEN_METADATA_KEYS) delete out[key];
  return out;
}

export type PublishedCatalogModule = {
  id: string;
  title: string;
  summary: string;
  language: string;
  estimated_learning_hours: number;
  created_at: string;
  author_expert_id: string | null;
  authorName: string;
  authorAvatar: string | null;
  authorSlug: string | null;
  coverUrl: string | null;
  topic: string;
  competency: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  metadata: Record<string, any>;
};

export const getPublishedModulesCatalog = createServerFn({ method: "GET" })
  .handler(async (): Promise<PublishedCatalogModule[]> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { resolvePublicAvatarUrl } = await import("@/lib/experts/publishing.server");
      const { data: dbMods, error } = await supabaseAdmin
        .from("module_registry")
        .select("id, title, summary, language, estimated_learning_hours, created_at, author_expert_id, metadata, content_outline, current_status, visibility")
        .eq("current_status", "published")
        .eq("visibility", "public")
        .order("created_at", { ascending: false });

      if (error || !dbMods || dbMods.length === 0) return [];

      const expertIds = Array.from(new Set(dbMods.map((m) => m.author_expert_id).filter(Boolean))) as string[];
      let expertMap: Record<string, { name: string; avatarUrl: string | null; slug: string | null }> = {};
      if (expertIds.length > 0) {
        const { data: expList } = await supabaseAdmin
          .from("experts_directory_v")
          .select("id, display_name, avatar_url, slug")
          .in("id", expertIds);
        if (expList && expList.length > 0) {
          const resolvedExpList = await Promise.all(
            expList.map(async (e) => [
              e.id,
              {
                name: e.display_name || "BARUNA Trainer",
                avatarUrl: await resolvePublicAvatarUrl(e.avatar_url, e.id),
                slug: e.slug,
              },
            ] as const),
          );
          expertMap = Object.fromEntries(resolvedExpList);
        } else {
          const { data: profList } = await supabaseAdmin
            .from("profiles")
            .select("id, display_name")
            .in("id", expertIds);
          if (profList) {
            for (const p of profList) {
              if (p.display_name) {
                expertMap[p.id] = { name: p.display_name, avatarUrl: null, slug: null };
              }
            }
          }
        }
      }

      // Concurrently sign cover URLs
      const catalog: PublishedCatalogModule[] = await Promise.all(
        dbMods.map(async (m) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const meta = ((m.metadata as Record<string, any>) || {}) as Record<string, any>;
          const outline = ((m.content_outline as Record<string, any>) || {}) as Record<string, any>;
          let coverUrl: string | null = null;

          // 1. Direct cover_image_url
          if (typeof meta.cover_image_url === "string" && meta.cover_image_url.trim()) {
            const url = meta.cover_image_url.trim();
            coverUrl = await getModuleStorageSignedUrl(supabaseAdmin, url, 86400);
          }

          // 2. Extract from attached_resources or documents
          if (!coverUrl) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const attached: Array<Record<string, any>> = Array.isArray(meta.attached_resources)
              ? meta.attached_resources
              : Array.isArray(meta.documents)
              ? meta.documents
              : [];

            const coverDoc = attached.find((item) => {
              const type = String(item.type || item.category || "").toLowerCase();
              const name = String(item.name || item.fileName || "").toLowerCase();
              const isImageExt = /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(name);
              return (
                type.includes("cover") ||
                (type.includes("image") && isImageExt) ||
                (isImageExt && !type.includes("doc") && !type.includes("slide") && !type.includes("pdf"))
              );
            });

            if (coverDoc) {
              const directUrl = typeof coverDoc.url === "string" ? coverDoc.url : "";
              const storagePath = typeof coverDoc.path === "string" ? coverDoc.path : "";

              if (directUrl && (directUrl.startsWith("http://") || directUrl.startsWith("https://"))) {
                coverUrl = directUrl;
              } else if (storagePath) {
                coverUrl = await getModuleStorageSignedUrl(
                  supabaseAdmin,
                  storagePath,
                  86400,
                  typeof coverDoc.bucket === "string" ? coverDoc.bucket : undefined,
                );
              }
            }
          }

          const exp = m.author_expert_id ? expertMap[m.author_expert_id] : null;
          // The catalog is public: learning material (file links, quiz) stays behind enrollment.
          return {
            id: String(m.id),
            title: String(m.title),
            summary: String(m.summary || ""),
            language: String(m.language || "English"),
            estimated_learning_hours: Number(m.estimated_learning_hours || 2),
            created_at: String(m.created_at),
            author_expert_id: m.author_expert_id ? String(m.author_expert_id) : null,
            authorName: exp?.name || "BARUNA Trainer",
            authorAvatar: exp?.avatarUrl || null,
            authorSlug: exp?.slug || null,
            coverUrl,
            topic: typeof outline.topic === "string" ? outline.topic : "",
            competency: typeof outline.competency === "string" ? outline.competency : "",
            metadata: publicCatalogMetadata(meta),
          };
        })
      );

      return catalog;
    } catch (err) {
      console.error("Error in getPublishedModulesCatalog:", err);
      return [];
    }
  });



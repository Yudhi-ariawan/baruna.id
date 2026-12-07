// ============================================================================
// Tagihan Course Offering (3.3 hari 2, Slide 46). Console: daftar offering yang
// ditagih, ringkasan tagihan, terbitkan, batalkan. Peserta: tagihannya sendiri.
// Semua aturan (hak akses, siapa ditagih, status) ada di migrasi 20261207020000;
// fungsi di sini memanggil RPC dengan sesi pengguna (bukan service role).
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  PAYMENT_PROOF_BUCKET,
  PAYMENT_PROOF_PDF_MAX,
  billingErrorText,
  paymentProofProblem,
  paymentProofType,
  type BillableOffering,
  type BillsOverview,
  type MyBill,
  type PaymentReport,
} from "./billing";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function rpc<T>(context: { supabase: unknown }, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (context.supabase as Db).rpc(fn, args);
  if (error) throw new Error(billingErrorText(error.message));
  return data as T;
}

export const listBillableOfferings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<BillableOffering[]>(context, "payment_billable_offerings"));

export const getBillsOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ offeringId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => rpc<BillsOverview>(context, "payment_bills_overview", { _offering_id: data.offeringId }));

export const issueBills = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ offeringId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) =>
    rpc<{ created: number; existing: number }>(context, "payment_bills_issue", { _offering_id: data.offeringId }),
  );

export const cancelBill = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z.object({ id: z.string().uuid(), note: z.string().trim().min(1).max(2000), expectedUpdatedAt: z.string().min(10) }).parse(d),
  )
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context, "payment_bill_cancel", {
      _id: data.id,
      _note: data.note,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

/** The signed-in participant's bills for one offering (row-level security: own rows only). */
export const getMyOfferingBills = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ offeringId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<MyBill[]> => {
    const BASE = "id, reference, status, payer_type, payer_name, share_percent, amount, currency, issued_at, updated_at, decision_note, payment_for";
    const read = (cols: string) =>
      (context.supabase as Db)
        .from("payment_transactions")
        .select(cols)
        .eq("course_offering_id", data.offeringId)
        .eq("learner_id", context.userId)
        .neq("status", "cancelled")
        .order("issued_at", { ascending: true });
    let res = await read(`${BASE}, paid_at, proof_name, payer_reference`);
    // Before migration 20261207030000 the proof columns do not exist yet.
    if (res.error && /proof_name|payer_reference/.test(res.error.message)) res = await read(BASE);
    if (res.error) {
      // Before migration 20261207020000 there are no bills to show.
      if (/payment_transactions/.test(res.error.message)) return [];
      throw new Error(billingErrorText(res.error.message));
    }
    return (res.data ?? []) as MyBill[];
  });

/** Reconciliation across offerings (3.3 hari 4, migration 20261207050000). */
export const getPaymentReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
        status: z.enum(["pending", "paid", "verified", "rejected", "cancelled"]).nullable(),
        offeringId: z.string().uuid().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    rpc<PaymentReport>(context, "payment_transactions_report", {
      _from: data.from,
      _to: data.to,
      _status: data.status,
      _offering_id: data.offeringId,
    }),
  );

// ------------------------------------------------------------- bukti bayar (3.3 hari 3)
/**
 * Signed upload URL for a proof of payment. Only the bill's participant or a program
 * manager gets one (checked here with the service role; the database checks again when
 * the proof is submitted: owner, path, type and size).
 */
export const createPaymentProofUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        billId: z.string().uuid(),
        fileName: z.string().trim().min(1).max(200),
        size: z.number().int().min(1).max(PAYMENT_PROOF_PDF_MAX),
        contentType: z.string().max(100),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const problem = paymentProofProblem({ name: data.fileName, type: data.contentType, size: data.size });
    const type = paymentProofType({ name: data.fileName, type: data.contentType, size: data.size });
    if (problem || !type) throw new Error(problem?.id ?? "Jenis berkas tidak didukung.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as Db;
    const { data: bill, error } = await db.from("payment_transactions").select("id, learner_id, status").eq("id", data.billId).maybeSingle();
    if (error) throw new Error(billingErrorText(error.message));
    let allowed = bill?.learner_id === context.userId;
    if (bill && !allowed) {
      const { data: manager } = await db.rpc("_program_can_manage", { _uid: context.userId });
      allowed = Boolean(manager);
    }
    if (!bill || !allowed) throw new Error(billingErrorText("payment_not_found"));
    if (!["pending", "rejected"].includes(bill.status)) throw new Error(billingErrorText("payment_proof_not_expected"));
    const { randomUUID } = await import("node:crypto");
    const path = `proofs/${data.billId}/${randomUUID().replace(/-/g, "")}.${type.ext}`;
    const { data: signed, error: upErr } = await db.storage.from(PAYMENT_PROOF_BUCKET).createSignedUploadUrl(path);
    if (upErr || !signed?.token) {
      throw new Error(
        /not.?found|does not exist/i.test(upErr?.message ?? "")
          ? "Penyimpanan bukti bayar belum aktif (migrasi 20261207030000 belum dijalankan)."
          : `Gagal menyiapkan unggahan: ${upErr?.message ?? "tidak diketahui"}`,
      );
    }
    return { path, token: signed.token as string, contentType: type.contentType };
  });

export const submitPaymentProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        billId: z.string().uuid(),
        path: z.string().trim().min(1).max(200),
        fileName: z.string().trim().min(1).max(200),
        reference: z.string().trim().max(120).optional(),
        expectedUpdatedAt: z.string().min(10),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context, "payment_proof_submit", {
      _id: data.billId,
      _path: data.path,
      _file_name: data.fileName,
      _reference: data.reference ?? null,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

export const decidePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        billId: z.string().uuid(),
        decision: z.enum(["verify", "reject"]),
        note: z.string().trim().max(2000).nullable(),
        expectedUpdatedAt: z.string().min(10),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context, "payment_verify", {
      _id: data.billId,
      _decision: data.decision,
      _note: data.note,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

/** Short-lived link to the proof (the database decides who may open it). */
export const getPaymentProofUrl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ billId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const path = await rpc<string>(context, "payment_proof_path", { _id: data.billId });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await (supabaseAdmin as Db).storage.from(PAYMENT_PROOF_BUCKET).createSignedUrl(path, 600);
    if (error || !signed?.signedUrl) throw new Error(`Bukti tidak bisa dibuka: ${error?.message ?? "tidak diketahui"}`);
    return { url: signed.signedUrl as string };
  });

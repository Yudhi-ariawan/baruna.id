// ============================================================================
// Tagihan Course Offering (3.3 hari 2, Slide 46). Console: daftar offering yang
// ditagih, ringkasan tagihan, terbitkan, batalkan. Peserta: tagihannya sendiri.
// Semua aturan (hak akses, siapa ditagih, status) ada di migrasi 20261207020000;
// fungsi di sini memanggil RPC dengan sesi pengguna (bukan service role).
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { billingErrorText, type BillableOffering, type BillsOverview, type MyBill } from "./billing";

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
    const { data: rows, error } = await (context.supabase as Db)
      .from("payment_transactions")
      .select("id, reference, status, payer_type, payer_name, share_percent, amount, currency, issued_at")
      .eq("course_offering_id", data.offeringId)
      .eq("learner_id", context.userId)
      .neq("status", "cancelled")
      .order("issued_at", { ascending: true });
    if (error) {
      // Before migration 20261207020000 there are no bills to show.
      if (/payment_transactions/.test(error.message)) return [];
      throw new Error(billingErrorText(error.message));
    }
    return (rows ?? []) as MyBill[];
  });

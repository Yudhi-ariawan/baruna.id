// The participant's own bills on the course page (Slide 46 "Lihat Status Billing/Pembayaran"):
// status, who is billed, sending a proof of payment (3.3 hari 3) and the reason of a rejection.
// Read through row-level security (own rows only).
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Lock } from "lucide-react";
import { barunaToast } from "@/lib/downloads";
import { getPaymentProofUrl } from "@/lib/academy/billing.functions";
import { BILL_PAYER_PUBLIC, BILL_PURPOSE_PUBLIC, BILL_STATUS_PUBLIC, billAmountText } from "@/lib/academy/billing";
import { paymentHold, useMyOfferingBills } from "@/lib/academy/use-my-offering-bills";
import { paymentProfile, type PaymentSchemeInput } from "@/lib/academy/payment-scheme";
import { PaymentProofForm } from "./PaymentProofForm";

const HOLD_TEXT = {
  not_billed: "This is a paid course. Your bill is being prepared by the BARUNA team; you will be notified when it is issued. Learning opens after the payment is verified.",
  unpaid: "Learning opens after your payment is verified. Send the proof of payment in the bill panel (Your bill).",
  verifying: "Your payment proof is being verified. Learning opens once the payment is verified.",
} as const;

/** Notice above the course while learning is held for payment (see paymentHold). */
export function PaymentAccessNotice({ offering }: { offering: PaymentSchemeInput & { id: string } }) {
  const q = useMyOfferingBills(offering.id, true);
  const hold = q.isLoading ? null : paymentHold(paymentProfile(offering), q.data);
  if (!hold) return null;
  return (
    <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950" data-testid="payment-access-notice">
      <Lock className="mt-0.5 h-4 w-4 shrink-0" />
      {HOLD_TEXT[hold]}
    </p>
  );
}

export function MyBillsInfo({ offeringId }: { offeringId: string }) {
  const qc = useQueryClient();
  const urlFn = useServerFn(getPaymentProofUrl);
  const q = useMyOfferingBills(offeringId, true);
  const bills = q.data ?? [];
  if (q.isLoading || q.isError || bills.length === 0) return null;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["my-offering-bills", offeringId] });
    void qc.invalidateQueries({ queryKey: ["learning", "detail"] });
  };
  const openProof = async (id: string) => {
    try {
      const { url } = await urlFn({ data: { billId: id } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      barunaToast(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div data-testid="my-bills">
      <div className="mt-4 text-xs uppercase tracking-wide text-muted-foreground">Your bill{bills.length > 1 ? "s" : ""}</div>
      <ul className="mt-1 space-y-2">
        {bills.map((b) => (
          <li key={b.id} className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs" data-bill={b.reference}>
            <p className="font-mono text-[11px] font-semibold text-navy">{b.reference}</p>
            <p className="text-[11px] text-muted-foreground">{BILL_PURPOSE_PUBLIC[b.payment_for ?? "enrolment"]}</p>
            <p className={`mt-0.5 font-semibold ${b.status === "verified" ? "text-emerald-700" : b.status === "rejected" ? "text-red-700" : "text-navy"}`}>
              {BILL_STATUS_PUBLIC[b.status]}
            </p>
            <p className="text-muted-foreground">
              Billed to: {BILL_PAYER_PUBLIC[b.payer_type]}{b.payer_type !== "participant" && b.payer_name ? ` (${b.payer_name})` : ""} · {b.share_percent}% of the fee
            </p>
            <p className="text-muted-foreground">Amount: {billAmountText(b.amount, b.currency, "en")}</p>
            {b.status === "rejected" && b.decision_note ? (
              <p className="mt-1 rounded-md bg-red-50 px-2 py-1 text-red-800">Reason: {b.decision_note}</p>
            ) : null}
            {(b.status === "paid" || b.status === "verified") && b.proof_name ? (
              <button type="button" onClick={() => void openProof(b.id)} className="mt-1 inline-flex items-center gap-1 text-marine underline">
                <ExternalLink className="h-3 w-3" /> View proof ({b.proof_name})
              </button>
            ) : null}
            {b.status === "pending" || b.status === "rejected" ? (
              <PaymentProofForm bill={{ id: b.id, updatedAt: b.updated_at }} lang="en"
                onDone={() => { barunaToast("Proof sent. It will be verified by the BARUNA team."); refresh(); }}
                onError={(m) => { barunaToast(m); refresh(); }} />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

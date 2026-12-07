// "Cost" on the course page (Slide 46 "Lihat Tarif/Biaya"): whether participants pay and
// who covers the fee. No amount yet: the tariff waits for the PNBP decision (3.3).
import { paymentProfile, paymentPublicSummary, type PaymentSchemeInput } from "@/lib/academy/payment-scheme";

export function OfferingCostInfo({ offering }: { offering: PaymentSchemeInput }) {
  // Older offerings loaded before the payment columns existed carry no model: show nothing.
  if (!offering.learning_model) return null;
  const { label, detail } = paymentPublicSummary(paymentProfile(offering));
  return (
    <div data-testid="offering-cost">
      <div className="mt-4 text-xs uppercase tracking-wide text-muted-foreground">Cost</div>
      <div className="mt-1 text-sm font-semibold text-navy">{label}</div>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}

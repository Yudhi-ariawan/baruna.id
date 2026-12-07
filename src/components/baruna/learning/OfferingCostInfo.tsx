// "Cost" on the course page (Slide 46 "Lihat Tarif/Biaya"): whether participants pay and
// who covers the fee. No amount yet: the tariff waits for the PNBP decision (3.3).
import { paymentProfile, paymentPublicSummary, type PaymentSchemeInput } from "@/lib/academy/payment-scheme";

/**
 * "full": block in the side panel. "compact": one line under the enrol button, only below
 * the xl breakpoint where the side panel is pushed to the bottom of the page (phones,
 * tablets), so the cost is seen before enrolling without showing it twice on desktop.
 */
export function OfferingCostInfo({ offering, variant = "full" }: { offering: PaymentSchemeInput; variant?: "full" | "compact" }) {
  // Older offerings loaded before the payment columns existed carry no model: show nothing.
  if (!offering.learning_model) return null;
  const { label, detail } = paymentPublicSummary(paymentProfile(offering));
  if (variant === "compact") {
    return (
      <p className="mt-2 text-xs text-muted-foreground xl:hidden" data-testid="offering-cost-compact" title={detail}>
        Cost: <span className="font-semibold text-navy">{label}</span>
      </p>
    );
  }
  return (
    <div data-testid="offering-cost">
      <div className="mt-4 text-xs uppercase tracking-wide text-muted-foreground">Cost</div>
      <div className="mt-1 text-sm font-semibold text-navy">{label}</div>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}

// The participant's own bills on the course page (Slide 46 "Lihat Status Billing/Pembayaran").
// Read through row-level security (own rows only). Paying and sending proof: 3.3 hari 3.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyOfferingBills } from "@/lib/academy/billing.functions";
import { BILL_PAYER_PUBLIC, BILL_STATUS_PUBLIC, billAmountText } from "@/lib/academy/billing";

export function MyBillsInfo({ offeringId }: { offeringId: string }) {
  const fn = useServerFn(getMyOfferingBills);
  const q = useQuery({ queryKey: ["my-offering-bills", offeringId], queryFn: () => fn({ data: { offeringId } }), staleTime: 30_000 });
  const bills = q.data ?? [];
  if (q.isLoading || q.isError || bills.length === 0) return null;
  return (
    <div data-testid="my-bills">
      <div className="mt-4 text-xs uppercase tracking-wide text-muted-foreground">Your bill{bills.length > 1 ? "s" : ""}</div>
      <ul className="mt-1 space-y-2">
        {bills.map((b) => (
          <li key={b.id} className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs">
            <p className="font-mono text-[11px] font-semibold text-navy">{b.reference}</p>
            <p className="mt-0.5 font-semibold text-navy">{BILL_STATUS_PUBLIC[b.status]}</p>
            <p className="text-muted-foreground">
              Billed to: {BILL_PAYER_PUBLIC[b.payer_type]}{b.payer_type !== "participant" && b.payer_name ? ` (${b.payer_name})` : ""} · {b.share_percent}% of the fee
            </p>
            <p className="text-muted-foreground">Amount: {billAmountText(b.amount, b.currency, "en")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

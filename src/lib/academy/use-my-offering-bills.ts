// The signed-in participant's bills of one offering, shared by the bill panel, the course
// tabs and the "learning opens after payment" notice (one request through React Query).
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyOfferingBills } from "@/lib/academy/billing.functions";
import { waitingOnBilling, type MyBill } from "@/lib/academy/billing";
import { refreshWhileWaiting } from "@/lib/live/refresh-while-waiting";

export { paymentHold } from "@/lib/academy/billing";

export function useMyOfferingBills(offeringId: string, enabled: boolean, expectBill = false) {
  const fn = useServerFn(getMyOfferingBills);
  return useQuery({
    queryKey: ["my-offering-bills", offeringId],
    queryFn: () => fn({ data: { offeringId } }),
    staleTime: 30_000,
    enabled,
    // Verified bills and newly issued ones appear without pressing refresh (CATATAN 2dv).
    ...refreshWhileWaiting<MyBill[]>((bills) => waitingOnBilling(bills, expectBill)),
  });
}

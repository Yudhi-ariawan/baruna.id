// The signed-in participant's bills of one offering, shared by the bill panel and the
// "learning opens after payment" notice (one request through React Query).
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyOfferingBills } from "@/lib/academy/billing.functions";
import type { MyBill } from "@/lib/academy/billing";

export function useMyOfferingBills(offeringId: string, enabled: boolean) {
  const fn = useServerFn(getMyOfferingBills);
  return useQuery({ queryKey: ["my-offering-bills", offeringId], queryFn: () => fn({ data: { offeringId } }), staleTime: 30_000, enabled });
}

/** Learning is held while an enrolment bill is not verified (same rule as _payment_access_open). */
export const billsHoldLearning = (bills: MyBill[]) => bills.some((b) => b.status !== "verified");

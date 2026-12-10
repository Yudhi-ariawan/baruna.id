// "BARUNA recommendation" on the requester's training request page (Slide 25): after
// the Training Needs Analysis is approved the requester sees where to go next.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Compass } from "lucide-react";
import { getMyTrainingRequestOutcome, type RequestOutcomeOffering } from "@/lib/training-requests/outcome.functions";
import { refreshWhileWaiting } from "@/lib/live/refresh-while-waiting";

const STAGE_TEXT: Record<"preparing" | "in_review" | "approved" | "stopped", string> = {
  preparing: "The BARUNA team is designing the programme.",
  in_review: "The programme design is being reviewed for approval.",
  approved: "The programme has been approved. You will be able to enrol once a schedule (course offering) is published.",
  stopped: "The programme preparation has been stopped. The BARUNA team will contact you.",
};

export function OutcomeCard({ requestId }: { requestId: string }) {
  const fetchOutcome = useServerFn(getMyTrainingRequestOutcome);
  const q = useQuery({
    queryKey: ["training-requests", "outcome", requestId],
    queryFn: () => fetchOutcome({ data: { id: requestId } }),
    staleTime: 30_000,
    retry: false,
    // While the new programme is being designed or approved, its opening appears by itself (CATATAN 2dv).
    ...refreshWhileWaiting<Awaited<ReturnType<typeof fetchOutcome>>>(
      (o) =>
        Boolean(o) &&
        o!.recommendation === "new_master_course" &&
        Boolean(o!.newProgramme) &&
        o!.newProgramme!.offerings.length === 0 &&
        (o!.newProgramme!.stage === "preparing" || o!.newProgramme!.stage === "in_review"),
    ),
  });
  const o = q.data;
  if (!o || o.recommendation === "close") return null;

  return (
    <div className="mt-6 rounded-2xl border border-marine/30 bg-marine/5 p-5">
      <p className="flex items-center gap-2 font-display text-sm font-bold text-navy">
        <Compass className="h-4 w-4 text-marine" /> BARUNA recommendation
        <span className="font-mono text-xs font-semibold text-marine">{o.reference}</span>
      </p>
      {o.recommendation === "existing_offering" && o.offering ? (
        <>
          <p className="mt-2 text-sm text-foreground/90">
            Your training need can be met by an existing BARUNA programme:
          </p>
          <OfferingLink offering={o.offering} />
        </>
      ) : null}
      {o.recommendation === "new_master_course" && o.newProgramme ? (
        <>
          <p className="mt-2 text-sm text-foreground/90">
            BARUNA is preparing a new programme for this need{o.newProgramme.title ? <>: <b>{o.newProgramme.title}</b></> : null}.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {o.newProgramme.offerings.length > 0 ? "The programme is now open:" : STAGE_TEXT[o.newProgramme.stage]}
          </p>
          {o.newProgramme.offerings.map((offering) => <OfferingLink key={offering.id} offering={offering} />)}
        </>
      ) : null}
    </div>
  );
}

function OfferingLink({ offering }: { offering: RequestOutcomeOffering }) {
  if (!offering.available || !offering.path) {
    return (
      <p className="mt-2 text-sm font-semibold text-navy">
        {offering.title} <span className="font-normal text-muted-foreground">(currently not open for enrolment)</span>
      </p>
    );
  }
  return (
    <a
      href={offering.path}
      className="mt-3 inline-flex items-center gap-2 rounded-xl bg-marine px-5 py-2.5 text-sm font-semibold text-marine-foreground transition-colors hover:bg-navy"
    >
      {offering.title} <ArrowRight className="h-4 w-4" />
    </a>
  );
}

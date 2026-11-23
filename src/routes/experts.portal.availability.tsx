// Trainer Portal: availability (Slide 38 "Cek Availability Expert", migration 20261123030000).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarCheck } from "lucide-react";
import { PageShell } from "@/components/baruna/page/PageShell";
import { ListSkeleton } from "@/components/baruna/loading/Skeletons";
import { GeneralAvailabilityForm } from "@/components/baruna/experts/availability/GeneralAvailabilityForm";
import { UnavailablePeriods } from "@/components/baruna/experts/availability/UnavailablePeriods";
import { trainerPortalNav, EXPERTS_SIDEBAR_META } from "@/data/expertsNav";
import { getTrainerAvailability } from "@/lib/experts/availability.functions";
import { getActiveUserId } from "@/lib/authSession";

export const Route = createFileRoute("/experts/portal/availability")({
  head: () => ({ meta: [{ title: "Availability — Trainer Portal" }, { name: "description", content: "Tell the BARUNA team when you can take assignments." }] }),
  component: AvailabilityPage,
});

function AvailabilityPage() {
  const load = useServerFn(getTrainerAvailability);
  const client = useQueryClient();
  const userId = getActiveUserId();
  const key = ["experts", "trainer-availability", userId ?? "guest"];
  const query = useQuery({ queryKey: key, queryFn: () => load(), retry: false, staleTime: 0, refetchOnMount: "always" });
  const refresh = async () => { await client.invalidateQueries({ queryKey: ["experts", "trainer-availability"] }); };

  return (
    <PageShell
      sidebar={{ ...EXPERTS_SIDEBAR_META, title: "Trainer Portal", subtitle: "Your availability for assignments.", sections: trainerPortalNav("/experts/portal/availability") }}
      cta={{ icon: CalendarCheck, title: "Assignments follow your dates", description: "The team checks these dates before proposing you.", button: "Service Requests", href: "/experts/portal/service-requests" }}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-navy">Availability</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Before an assignment, the BARUNA team checks your availability. Dates you mark as unavailable block a proposal for an activity on those dates; your general status is shown to the team as guidance.
          </p>
        </div>
        {query.isLoading ? (
          <ListSkeleton rows={3} label="Loading availability…" />
        ) : query.isError || !query.data ? (
          <p className="rounded-xl bg-destructive/10 p-5 text-sm text-destructive">{query.error instanceof Error ? query.error.message : "Unable to load availability."}</p>
        ) : (
          <>
            <GeneralAvailabilityForm key={query.data.updatedAt ?? "new"} data={query.data} onSaved={refresh} />
            <UnavailablePeriods data={query.data} onChanged={refresh} />
          </>
        )}
      </div>
    </PageShell>
  );
}

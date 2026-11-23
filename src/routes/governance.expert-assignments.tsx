// Penugasan Expert in the curation console (Slide 38): Operators propose candidates,
// Approvers approve a proposal made by someone else (migration 20261123040000).
import { createFileRoute } from "@tanstack/react-router";
import { ServiceRequestConsole } from "@/components/admin/service-requests/ServiceRequestConsole";

export const Route = createFileRoute("/governance/expert-assignments")({
  head: () => ({ meta: [{ title: "Penugasan Expert — Konsol Kurasi" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: ServiceRequestConsole,
});

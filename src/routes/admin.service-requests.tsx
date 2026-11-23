import { createFileRoute } from "@tanstack/react-router";
import { ServiceRequestConsole } from "@/components/admin/service-requests/ServiceRequestConsole";

export const Route = createFileRoute("/admin/service-requests")({
  head: () => ({
    meta: [
      { title: "Penugasan Expert — BARUNA Administration" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ServiceRequestConsole,
});

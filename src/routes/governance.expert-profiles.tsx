// Profil Expert Tanpa Akun in the curation console (Slide 37 Candidate Expert Draft,
// Slide 38 "Konversi ke Expert Draft"; migration 20261124010000).
import { createFileRoute } from "@tanstack/react-router";
import { ExpertProfilesConsole } from "@/components/admin/expert-profiles/ExpertProfilesConsole";

export const Route = createFileRoute("/governance/expert-profiles")({
  head: () => ({ meta: [{ title: "Profil Expert Tanpa Akun — Konsol Kurasi" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: ExpertProfilesConsole,
});

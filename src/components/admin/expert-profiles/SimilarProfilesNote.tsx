// Duplicate Check (Slide 37): profiles that may be the same person.
import { AlertTriangle } from "lucide-react";
import type { ExpertProfileState, SimilarExpertProfile } from "@/lib/admin/expert-profiles.functions";

const STATE_TEXT: Record<ExpertProfileState, string> = {
  draft: "draf tanpa akun",
  published: "tayang, belum punya akun",
  linked: "sudah tertaut ke akun",
  archived: "diarsipkan",
};
const REASON_TEXT: Record<SimilarExpertProfile["matchReason"], string> = {
  email: "email sama",
  name: "nama sama",
  similar_name: "nama mirip",
};

export function SimilarProfilesNote({ items }: { items: SimilarExpertProfile[] }) {
  if (!items.length) return null;
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
      <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> Mungkin orang yang sama sudah punya profil</p>
      <ul className="mt-1 space-y-0.5">
        {items.map((d) => (
          <li key={d.id}>
            <b>{d.displayName}</b> · {REASON_TEXT[d.matchReason]} · {STATE_TEXT[d.state]}
            {d.state === "published" || d.state === "linked" ? (
              <> · <a href={`/experts/${d.slug}`} target="_blank" rel="noreferrer" className="underline">lihat</a></>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

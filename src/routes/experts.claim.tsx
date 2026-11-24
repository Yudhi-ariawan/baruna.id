// Profile Claim entry (Slide 37, migration 20261124020000): opened from the claim link
// the BARUNA team sends (?code=) or from "Claim this profile" on a public profile
// (?profile=slug). Shows the profile, then continues to the Join form prefilled with it.
import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, BadgeCheck, ShieldCheck } from "lucide-react";
import { Navbar } from "@/components/baruna/Navbar";
import { PageSkeleton } from "@/components/baruna/loading/Skeletons";
import { supabase } from "@/integrations/supabase/client";
import { ClaimSearch, getClaimTarget, type ClaimSearchParams } from "@/lib/experts/claim.functions";

const STORAGE_KEY = "baruna.expert-claim";

export const Route = createFileRoute("/experts/claim")({
  validateSearch: (search: Record<string, unknown>): ClaimSearchParams => ClaimSearch.parse(search),
  head: () => ({ meta: [{ title: "Claim Your Expert Profile — BARUNA" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: ClaimPage,
});

// The claim link survives the sign-in round trip (the sign-in page only returns to a path).
function rememberedParams(search: ClaimSearchParams): ClaimSearchParams {
  if (search.code || search.profile) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(search));
    } catch {
      /* private mode: the link simply has to be opened again after signing in */
    }
    return search;
  }
  try {
    return ClaimSearch.parse(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}"));
  } catch {
    return {};
  }
}

function ClaimPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const targetFn = useServerFn(getClaimTarget);
  const [params, setParams] = useState<ClaimSearchParams | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const p = rememberedParams(search);
    setParams(p);
    void supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        navigate({ to: "/auth", search: { mode: "signin", redirect: "/experts/claim" }, replace: true });
        return;
      }
      setSignedIn(true);
    });
  }, [search, navigate]);

  const hasParams = Boolean(params?.code || params?.profile);
  const target = useQuery({
    queryKey: ["experts", "claim-target", params?.code ?? null, params?.profile ?? null],
    queryFn: () => targetFn({ data: params ?? {} }),
    enabled: Boolean(signedIn && hasParams),
    retry: false,
    staleTime: 60_000,
  });

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">{children}</main>
    </div>
  );

  if (!signedIn || !params || (hasParams && target.isLoading)) return shell(<PageSkeleton label="Loading the profile…" withStats={false} />);
  if (!hasParams || target.isError) {
    return shell(
      <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-navy">
        <p className="font-display text-lg font-bold">This profile cannot be claimed</p>
        <p className="mt-2 text-muted-foreground">
          {target.error instanceof Error ? target.error.message : "The claim link is incomplete. Open the link sent by the BARUNA team again."}
        </p>
        <Link to="/experts/join" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-marine hover:underline">
          Register as a new expert instead <ArrowRight className="h-4 w-4" />
        </Link>
      </div>,
    );
  }

  const t = target.data!;
  return shell(
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-navy">Claim your expert profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t.state === "draft"
            ? "The BARUNA team prepared this profile for you. Claim it to complete and manage it yourself."
            : "This public profile was added by the BARUNA team and is not linked to an account yet."}
        </p>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-marine"><BadgeCheck className="h-4 w-4" /> Profile to claim</p>
        <p className="mt-2 font-display text-xl font-bold text-navy">{t.displayName}</p>
        <p className="text-sm text-marine">{[t.headline, t.institution, t.country].filter(Boolean).join(" · ") || "—"}</p>
        {t.expertiseAreas.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{t.expertiseAreas.join(", ")}</p>}
      </div>
      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-5 text-sm text-sky-950">
        <p className="flex items-center gap-1.5 font-bold"><ShieldCheck className="h-4 w-4" /> How it works</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed">
          <li>The expert form opens with this profile's data. Check and complete it.</li>
          <li>Write a short claim statement and upload proof of identity or affiliation (staff card, assignment letter, official e-mail…).</li>
          <li>The BARUNA team verifies it. When approved, the profile is linked to your account and you manage it from then on; its address and history stay.</li>
        </ol>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => {
            try {
              sessionStorage.removeItem(STORAGE_KEY);
            } catch {
              /* ignore */
            }
            navigate({ to: "/experts/join", search: { code: t.code ?? undefined, profile: t.code ? undefined : t.slug } });
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-marine px-5 py-3 text-sm font-semibold text-white hover:bg-navy"
        >
          Continue to the claim form <ArrowRight className="h-4 w-4" />
        </button>
        <Link to="/experts" className="inline-flex items-center rounded-xl border border-border px-5 py-3 text-sm font-semibold text-navy hover:bg-muted">
          Not me
        </Link>
      </div>
    </div>,
  );
}

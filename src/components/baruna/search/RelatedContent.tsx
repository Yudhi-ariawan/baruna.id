// "Konten terkait" panel for detail pages (kurikulum 4.2 hari 3, CATATAN 2ep): publications,
// programmes and modules, and experts that share topics, keywords or title words with
// the page. Reads the shared live catalog (useLiveCatalog); shows nothing when nothing is
// related enough, so a page never gets random filler.
import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, GraduationCap, Users } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { hitHref } from "@/lib/search/search-index";
import { fallbackHit, findHitFor, relatedHits, type RelatedCategory, type RelatedFallback, type RelatedRef } from "@/lib/search/related";
import { useLiveCatalog } from "@/lib/search/useLiveCatalog";

const ICONS: Record<RelatedCategory, typeof BookOpen> = { "knowledge-hub": BookOpen, courses: GraduationCap, experts: Users };

export function RelatedContent({
  target, fallback, exclude, excludeRefs, categories, limit = 6, perCategory = 3, title, className,
}: {
  target: RelatedRef;
  fallback?: RelatedFallback;
  /** Catalog ids already shown on the page ("kh-…", "mod-…"). */
  exclude?: string[];
  /** Pages already linked elsewhere on the page (e.g. the author's expert profile). */
  excludeRefs?: RelatedRef[];
  categories?: RelatedCategory[];
  limit?: number;
  perCategory?: number;
  title?: { id: string; en: string };
  className?: string;
}) {
  const { isId } = useLanguage();
  const catalog = useLiveCatalog();
  const excludeKey = [...(exclude ?? []), ...(excludeRefs ?? []).map((r) => `${r.kind}:${r.key}`)].join("|");
  const items = useMemo(() => {
    const self = findHitFor(catalog.hits, target) ?? (fallback ? fallbackHit(target, fallback) : undefined);
    if (!self) return [];
    const ids = (exclude ?? []).concat(
      (excludeRefs ?? []).map((r) => findHitFor(catalog.hits, r)?.id).filter((id): id is string => Boolean(id)),
    );
    return relatedHits(catalog.hits, self, { categories, limit, perCategory, exclude: ids });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.hits, target.kind, target.key, fallback?.label, excludeKey, categories?.join(), limit, perCategory]);

  if (catalog.isLoading || items.length === 0) return null;

  const groupLabel: Record<RelatedCategory, string> = {
    "knowledge-hub": isId ? "Publikasi Knowledge Hub" : "Knowledge Hub publications",
    courses: isId ? "Program dan modul" : "Programmes and modules",
    experts: "Experts",
  };
  const groups = (["knowledge-hub", "courses", "experts"] as RelatedCategory[])
    .map((c) => ({ c, rows: items.filter((r) => r.hit.category === c) }))
    .filter((g) => g.rows.length > 0);

  return (
    <section aria-labelledby="related-content-title" className={className ?? "rounded-2xl border border-border bg-card p-6 shadow-soft"} data-testid="related-content">
      <h2 id="related-content-title" className="font-display text-lg font-bold text-navy">
        {title ? (isId ? title.id : title.en) : isId ? "Konten terkait" : "Related content"}
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {isId ? "Dipilih dari topik, kata kunci, dan judul yang sama." : "Chosen by shared topics, keywords and title words."}
      </p>
      <div className="mt-4 space-y-4">
        {groups.map(({ c, rows }) => {
          const Icon = ICONS[c];
          return (
            <div key={c}>
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                <Icon className="h-3.5 w-3.5" /> {groupLabel[c]}
              </p>
              <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border">
                {rows.map((r) => (
                  <li key={r.hit.id}>
                    <Link to={hitHref(r.hit)} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/60">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-navy">{r.hit.label}</p>
                        {r.shared.length > 0 && (
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                            {isId ? "Kesamaan: " : "In common: "}{r.shared.join(", ")}
                          </p>
                        )}
                      </div>
                      <span className="hidden shrink-0 rounded-full bg-marine/10 px-2.5 py-0.5 text-[11px] font-bold text-marine sm:inline">{r.hit.kind}</span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-marine" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// Site search (/search, Slide 8 "pencarian dan penelusuran terintegrasi"; Feature Gap
// Matrix A10; CATATAN_PERBAIKAN 2cs). Pure functions: the page loads the live sources
// (Knowledge Hub, modules, Course Offerings, experts, CMS pages) and the sample data,
// turns them into hits with facets here, then filters and ranks them here. Tested
// without a browser or database by scripts/test-search-index.mjs.

export type SearchCategory = "all" | "knowledge-hub" | "courses" | "experts" | "events" | "community" | "pages";

export type SearchFacets = {
  /** What it is, in the reader's language (e.g. "Policy Brief", "Expert"). */
  type: string;
  topics: string[];
  language: string | null;
  year: number | null;
  country: string | null;
};

export type SearchHit = {
  id: string;
  category: Exclude<SearchCategory, "all">;
  kind: string;
  label: string;
  summary?: string;
  to: string;
  params?: Record<string, string>;
  hint?: string;
  keywords?: string[];
  /** live = read from the database; sample = example data still kept in code (A12). */
  source: "live" | "sample";
  facets: SearchFacets;
};

export type SearchFilters = {
  type?: string;
  topic?: string;
  language?: string;
  year?: number;
  country?: string;
  /** Only records from the database. */
  verified?: boolean;
};

/** Lower case, accents removed, single spaces: "Pêche  Côtière" -> "peche cotiere". */
export function normalize(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", id: "Bahasa Indonesia", fr: "French", es: "Spanish", ar: "Arabic", pt: "Portuguese",
  zh: "Chinese", ja: "Japanese", ru: "Russian", de: "German",
  english: "English", indonesian: "Bahasa Indonesia", "bahasa indonesia": "Bahasa Indonesia", indonesia: "Bahasa Indonesia",
};

/** One spelling per language, so "en", "EN" and "English" are the same filter value. */
export function languageName(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  return LANGUAGE_NAMES[v.toLowerCase()] ?? v.charAt(0).toUpperCase() + v.slice(1);
}

const clean = (xs: Array<string | null | undefined>) => [...new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))];
const facet = (f: Partial<SearchFacets> & { type: string }): SearchFacets => ({
  topics: [], language: null, year: null, country: null, ...f,
});

/* ----------------------------------------------------------- live sources */

export type KnowledgeSource = {
  id: string; type: string; typeLabel?: string; title: string; summary?: string; category?: string; author?: string;
  organization?: string; year?: number; language?: string; country?: string; keywords?: string[]; moduleCode?: string;
};
export type ModuleSource = { id: string; title: string; summary?: string; topic?: string; competency?: string; authorName?: string; language?: string; estimated_learning_hours?: number | null; created_at?: string };
export type OfferingSource = { offeringCode: string; offeringTitle: string; courseTitle: string; description: string | null; languageName: string | null; year: number | null; learningModel?: string; enrolmentState?: string };
export type ExpertSource = { id: string; slug?: string | null; displayName: string; headline?: string | null; institution?: string | null; country?: string | null; expertiseAreas?: string[]; languages?: string[] };

export type SourceLabels = { selfPaced: string; course: string; expert: string; knowledgeHub: string };

export function buildLiveHits(src: {
  modules: ModuleSource[];
  knowledge: KnowledgeSource[];
  offerings: OfferingSource[];
  experts: ExpertSource[];
}, labels: SourceLabels): SearchHit[] {
  const hits: SearchHit[] = [];
  const courseTitles = new Set<string>();
  const khTitles = new Set<string>();

  for (const o of src.offerings) {
    courseTitles.add(normalize(o.courseTitle));
    hits.push({
      id: `off-${o.offeringCode}`, category: "courses", kind: labels.course,
      label: o.offeringTitle && normalize(o.offeringTitle) !== normalize(o.courseTitle) ? `${o.courseTitle} — ${o.offeringTitle}` : o.courseTitle,
      summary: o.description ?? undefined, to: "/academy/course/$code", params: { code: o.offeringCode },
      hint: clean([o.languageName, o.year ? String(o.year) : null]).join(" • ") || undefined,
      keywords: clean([o.offeringCode, o.offeringTitle]), source: "live",
      facets: facet({ type: labels.course, language: languageName(o.languageName), year: o.year ?? null }),
    });
  }
  for (const m of src.modules) {
    courseTitles.add(normalize(m.title));
    hits.push({
      id: `mod-${m.id}`, category: "courses", kind: labels.selfPaced, label: m.title, summary: m.summary,
      to: "/academy/self-paced/$code", params: { code: m.id },
      hint: clean([m.authorName, `${m.estimated_learning_hours || 2} Hours`, m.language]).join(" • "),
      keywords: clean([m.topic, m.competency, m.authorName, m.language]), source: "live",
      facets: facet({ type: labels.selfPaced, topics: clean([m.topic]), language: languageName(m.language),
        year: m.created_at ? Number(m.created_at.slice(0, 4)) || null : null }),
    });
  }
  for (const r of src.knowledge) {
    const norm = normalize(r.title);
    const isModule = r.type === "learning-modules";
    if ((isModule && courseTitles.has(norm)) || khTitles.has(norm)) continue;
    khTitles.add(norm);
    const type = r.typeLabel || labels.knowledgeHub;
    hits.push({
      id: `kh-${r.id}`, category: isModule ? "courses" : "knowledge-hub", kind: type, label: r.title, summary: r.summary,
      to: isModule && r.moduleCode ? "/academy/self-paced/$code" : "/knowledge-hub/resource/$id",
      params: isModule && r.moduleCode ? { code: r.moduleCode } : { id: r.id },
      hint: `${r.author ?? ""} • ${r.organization ?? ""}${r.year ? ` (${r.year})` : ""}`,
      keywords: clean([...(r.keywords ?? []), r.category, r.author, r.organization, r.country]), source: "live",
      facets: facet({ type, topics: clean([r.category]), language: languageName(r.language), year: r.year || null, country: r.country?.trim() || null }),
    });
  }
  for (const e of src.experts) {
    hits.push({
      id: `exp-${e.id}`, category: "experts", kind: labels.expert, label: e.displayName, summary: e.headline || undefined,
      to: "/experts/$slug", params: { slug: e.slug || e.id },
      hint: clean([e.institution, e.country]).join(" • "),
      keywords: clean([...(e.expertiseAreas ?? []), e.institution, e.country, ...(e.languages ?? [])]), source: "live",
      facets: facet({ type: labels.expert, topics: clean(e.expertiseAreas ?? []), country: e.country?.trim() || null }),
    });
  }
  return hits;
}

/* --------------------------------------------------------- search & facets */

type Field = { text: string; weight: number };
function fields(h: SearchHit): Field[] {
  return [
    { text: normalize(h.label), weight: 5 },
    { text: normalize((h.keywords ?? []).join(" ")), weight: 3 },
    { text: normalize(`${h.kind} ${h.hint ?? ""} ${h.facets.topics.join(" ")} ${h.facets.country ?? ""}`), weight: 2 },
    { text: normalize(h.summary), weight: 1 },
  ];
}

/** 0 = no match. Every word must appear somewhere; title matches rank highest. */
export function scoreHit(h: SearchHit, query: string): number {
  const q = normalize(query);
  if (!q) return 1;
  const words = q.split(" ");
  const f = fields(h);
  let score = 0;
  for (const w of words) {
    const best = Math.max(0, ...f.filter((x) => x.text.includes(w)).map((x) => x.weight));
    if (!best) return 0;
    score += best;
  }
  const label = f[0].text;
  if (label === q) score += 20;
  else if (label.startsWith(q)) score += 12;
  else if (words.length > 1 && label.includes(q)) score += 8;
  return score;
}

function passes(h: SearchHit, f: SearchFilters, skip?: keyof SearchFilters): boolean {
  if (f.verified && skip !== "verified" && h.source !== "live") return false;
  if (f.type && skip !== "type" && h.facets.type !== f.type) return false;
  if (f.topic && skip !== "topic" && !h.facets.topics.includes(f.topic)) return false;
  if (f.language && skip !== "language" && h.facets.language !== f.language) return false;
  if (f.year && skip !== "year" && h.facets.year !== f.year) return false;
  if (f.country && skip !== "country" && h.facets.country !== f.country) return false;
  return true;
}

export type FacetOption = { value: string; count: number };
export type FacetOptions = Record<"type" | "topic" | "language" | "year" | "country", FacetOption[]>;

export type SearchResult = {
  hits: SearchHit[];
  /** Per category, after the query and the filters. */
  categoryCounts: Record<SearchCategory, number>;
  /** Values each filter can take given the query, the category and the OTHER filters. */
  facets: FacetOptions;
};

export function searchHits(all: SearchHit[], query: string, category: SearchCategory, filters: SearchFilters): SearchResult {
  const scored = all.map((h) => ({ h, s: scoreHit(h, query) })).filter((x) => x.s > 0);
  const filtered = scored.filter((x) => passes(x.h, filters));
  const categoryCounts: Record<SearchCategory, number> = { all: filtered.length, "knowledge-hub": 0, courses: 0, experts: 0, events: 0, community: 0, pages: 0 };
  for (const x of filtered) categoryCounts[x.h.category] += 1;

  const inCategory = (h: SearchHit) => category === "all" || h.category === category;
  const facets = {} as FacetOptions;
  const pick: Record<keyof FacetOptions, (h: SearchHit) => string[]> = {
    type: (h) => [h.facets.type],
    topic: (h) => h.facets.topics,
    language: (h) => (h.facets.language ? [h.facets.language] : []),
    year: (h) => (h.facets.year ? [String(h.facets.year)] : []),
    country: (h) => (h.facets.country ? [h.facets.country] : []),
  };
  for (const key of Object.keys(pick) as Array<keyof FacetOptions>) {
    const counts = new Map<string, number>();
    for (const x of scored) {
      if (!inCategory(x.h) || !passes(x.h, filters, key)) continue;
      for (const v of pick[key](x.h)) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    facets[key] = [...counts].map(([value, count]) => ({ value, count }))
      .sort((a, b) => (key === "year" ? Number(b.value) - Number(a.value) : b.count - a.count || a.value.localeCompare(b.value)));
  }

  const hits = filtered.filter((x) => inCategory(x.h))
    // With a query: best match first. Without: database records before samples, original order.
    .sort((a, b) => (query.trim() ? b.s - a.s : 0) || (a.h.source === b.h.source ? 0 : a.h.source === "live" ? -1 : 1))
    .map((x) => x.h);
  return { hits, categoryCounts, facets };
}

/** Filters from the URL (?type=&topic=&lang=&year=&country=&verified=1), ignoring junk. */
export function filtersFromSearch(s: Record<string, unknown>): SearchFilters {
  const str = (v: unknown) => (typeof v === "string" && v.trim() && v.length <= 120 ? v.trim() : undefined);
  const year = Number(s.year);
  return {
    type: str(s.type), topic: str(s.topic), language: str(s.lang), country: str(s.country),
    year: Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : undefined,
    verified: s.verified === "1" || s.verified === 1 || s.verified === true,
  };
}

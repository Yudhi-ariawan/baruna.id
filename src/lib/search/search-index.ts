// Site search (/search, Slide 8 "pencarian dan penelusuran terintegrasi"; Feature Gap
// Matrix A10; CATATAN_PERBAIKAN 2cs). Pure functions: the page loads the live sources
// (Knowledge Hub, modules, Course Offerings, experts, CMS pages) and the sample data,
// turns them into hits with facets here, then filters and ranks them here. Tested
// without a browser or database by scripts/test-search-index.mjs.
//
// Kurikulum 4.2 hari 2 (CATATAN 2eo): words are matched as words, through the same word
// handling as Asisten BARUNA (affixes, stopwords, typo correction, Indonesian-English
// terms); records from the database always come before sample data; the batches of one
// programme are one result; the Panduan Layanan topics are searchable.
import { correctTypos, glossaryAlternatives, normalizeText, sameStem, tokenize, type SourceDoc, type TypoFix } from "../assistant/retrieval.ts";
import type { GuideTopic } from "../../data/helpGuide.types.ts";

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
  /** Names of people and institutions in `keywords` (author, publisher, institution):
   *  searchable, but not a subject for related content (CATATAN 2ep). */
  affiliation?: string[];
  /** Longer text that is searched but not shown (Panduan Layanan paragraphs). */
  body?: string;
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

const LANGUAGE_VALUES = new Set(Object.values(LANGUAGE_NAMES).map((v) => v.toLowerCase()));
/** "English", "en", "Bahasa Indonesia": a language, not a topic (related content skips it). */
export function isLanguageName(value: string | null | undefined): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return Boolean(v) && (Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, v) || LANGUAGE_VALUES.has(v));
}

/** One spelling per language, so "en", "EN" and "English" are the same filter value. */
export function languageName(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  return LANGUAGE_NAMES[v.toLowerCase()] ?? v.charAt(0).toUpperCase() + v.slice(1);
}

/** The page address of an entry: "/academy/course/$code" + { code: "A 1" } -> "/academy/course/A%201". */
export const hitHref = (h: Pick<SearchHit, "to" | "params">): string =>
  Object.entries(h.params ?? {}).reduce((out, [k, v]) => out.replace("$" + k, encodeURIComponent(v)), h.to);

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

export type SourceLabels = {
  selfPaced: string; course: string; expert: string; knowledgeHub: string;
  /** "{n} angkatan" for a programme with several batches (default Indonesian). */
  batches?: (n: number) => string;
};

const OPEN_FIRST: Record<string, number> = { open: 0, upcoming: 1, closed: 2 };

export function buildLiveHits(src: {
  modules: ModuleSource[];
  knowledge: KnowledgeSource[];
  offerings: OfferingSource[];
  experts: ExpertSource[];
}, labels: SourceLabels): SearchHit[] {
  const hits: SearchHit[] = [];
  const courseTitles = new Set<string>();
  const khTitles = new Set<string>();

  // One result per programme (S7): the batch whose enrolment is open (then upcoming,
  // then the latest) is the link; every batch title and code stays searchable.
  const byCourse = new Map<string, OfferingSource[]>();
  for (const o of src.offerings) {
    const key = normalize(o.courseTitle);
    byCourse.set(key, [...(byCourse.get(key) ?? []), o]);
  }
  for (const [key, group] of byCourse) {
    courseTitles.add(key);
    const o = [...group].sort((a, b) =>
      (OPEN_FIRST[a.enrolmentState ?? ""] ?? 3) - (OPEN_FIRST[b.enrolmentState ?? ""] ?? 3) || (b.year ?? 0) - (a.year ?? 0))[0];
    const many = group.length > 1;
    hits.push({
      id: `off-${o.offeringCode}`, category: "courses", kind: labels.course,
      label: !many && o.offeringTitle && normalize(o.offeringTitle) !== key ? `${o.courseTitle} — ${o.offeringTitle}` : o.courseTitle,
      summary: o.description ?? undefined, to: "/academy/course/$code", params: { code: o.offeringCode },
      hint: clean([many ? (labels.batches ?? ((n: number) => `${n} angkatan`))(group.length) : null, o.languageName, o.year ? String(o.year) : null]).join(" • ") || undefined,
      keywords: clean(group.flatMap((g) => [g.offeringCode, g.offeringTitle])), source: "live",
      facets: facet({ type: labels.course, language: languageName(o.languageName), year: o.year ?? null }),
    });
  }
  for (const m of src.modules) {
    courseTitles.add(normalize(m.title));
    hits.push({
      id: `mod-${m.id}`, category: "courses", kind: labels.selfPaced, label: m.title, summary: m.summary,
      to: "/academy/self-paced/$code", params: { code: m.id },
      hint: clean([m.authorName, `${m.estimated_learning_hours || 2} Hours`, m.language]).join(" • "),
      keywords: clean([m.topic, m.competency, m.authorName, m.language]), affiliation: clean([m.authorName]), source: "live",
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
      keywords: clean([...(r.keywords ?? []), r.category, r.author, r.organization, r.country]), affiliation: clean([r.author, r.organization]), source: "live",
      facets: facet({ type, topics: clean([r.category]), language: languageName(r.language), year: r.year || null, country: r.country?.trim() || null }),
    });
  }
  for (const e of src.experts) {
    hits.push({
      id: `exp-${e.id}`, category: "experts", kind: labels.expert, label: e.displayName, summary: e.headline || undefined,
      to: "/experts/$slug", params: { slug: e.slug || e.id },
      hint: clean([e.institution, e.country]).join(" • "),
      keywords: clean([...(e.expertiseAreas ?? []), e.institution, e.country, ...(e.languages ?? [])]), affiliation: clean([e.institution]), source: "live",
      facets: facet({ type: labels.expert, topics: clean(e.expertiseAreas ?? []), country: e.country?.trim() || null }),
    });
  }
  return hits;
}

/** Panduan Layanan topics as site-search entries (S8), in the reader's language; the
 *  other language's title and keywords are searchable too. */
export function buildGuideHits(topics: GuideTopic[], other: GuideTopic[], kind: string): SearchHit[] {
  return topics.map((t) => {
    const o = other.find((x) => x.id === t.id);
    return {
      id: `guide-${t.id}`, category: "pages" as const, kind, label: t.title,
      summary: t.paragraphs[0], body: t.paragraphs.join(" "),
      to: "/help/panduan/$topic", params: { topic: t.id }, hint: t.group,
      keywords: clean([...t.keywords, ...(o ? [o.title, ...o.keywords] : [])]), source: "live" as const,
      facets: facet({ type: kind }),
    };
  });
}

/* --------------------------------------------------------- search & facets */

type Indexed = {
  hit: SearchHit;
  /** Stemmed words per field, by weight: title 5, keywords 3, kind/hint/topics 2, text 1. */
  fields: Array<{ weight: number; stems: string[]; words: string[] }>;
  label: string;
};
type Corpus = { items: Indexed[]; docs: SourceDoc[]; words: Set<string>; stems: Set<string> };
const corpusCache = new WeakMap<SearchHit[], Corpus>();

function corpusOf(all: SearchHit[]): Corpus {
  const hit = corpusCache.get(all);
  if (hit) return hit;
  const words = new Set<string>();
  const stems = new Set<string>();
  const items = all.map((h) => {
    const texts: Array<[number, string]> = [
      [5, h.label],
      [3, (h.keywords ?? []).join(" ")],
      [2, `${h.kind} ${h.hint ?? ""} ${h.facets.topics.join(" ")} ${h.facets.country ?? ""}`],
      [1, `${h.summary ?? ""} ${h.body ?? ""}`],
    ];
    const fields = texts.map(([weight, text]) => {
      const w = normalizeText(text).split(" ").filter(Boolean);
      const st = tokenize(text);
      w.forEach((x) => words.add(x));
      st.forEach((x) => stems.add(x));
      return { weight, stems: st, words: w };
    });
    return { hit: h, fields, label: normalizeText(h.label) };
  });
  // The typo corrector of Asisten BARUNA learns its vocabulary from these documents.
  const docs: SourceDoc[] = all.map((h) => ({
    key: h.id, kind: "page", title: h.label, url: h.to, tags: [...(h.keywords ?? []), h.kind, ...h.facets.topics],
    body: `${h.summary ?? ""} ${h.body ?? ""} ${h.hint ?? ""}`,
  }));
  const c = { items, docs, words, stems };
  corpusCache.set(all, c);
  return c;
}

export type ParsedQuery = {
  /** Stemmed words to match (stopwords dropped, typos corrected). */
  tokens: string[];
  /** The last word while it is still being typed ("terum"): matched as the start of a word. */
  prefix: string | null;
  /** Normalised query after typo correction, for the "did you mean" line. */
  corrected: string;
  fixes: TypoFix[];
  /** Something was typed (even if every word was a stopword). */
  typed: boolean;
};

/** Splits the query into words to match, correcting typos against the indexed words. */
export function parseQuery(all: SearchHit[], query: string): ParsedQuery {
  const c = corpusOf(all);
  const words = normalizeText(query).split(" ").filter(Boolean);
  if (words.length === 0) return { tokens: [], prefix: null, corrected: "", fixes: [], typed: false };
  // A last word without a space after it may be unfinished: when it is not a word of
  // its own but starts one ("terum" -> "terumbu"), it is matched as a prefix (3+ letters).
  let prefix: string | null = null;
  let rest = words;
  const last = words[words.length - 1];
  if (!/\s$/.test(query) && last.length >= 3 && tokenize(last).length > 0 && !c.words.has(last)) {
    for (const w of c.words) {
      if (w.length > last.length && w.startsWith(last)) { prefix = last; rest = words.slice(0, -1); break; }
    }
  }
  const fixed = correctTypos(c.docs, rest.join(" "));
  const tokens = [...new Set(tokenize(fixed.text))];
  const corrected = [fixed.text, prefix].filter(Boolean).join(" ");
  return { tokens, prefix, corrected, fixes: fixed.fixes, typed: true };
}

function matcherFor(t: string, c: Corpus): (x: string) => boolean {
  // A word the index contains exactly matches only exactly ("ikan" is not "ikannya"
  // spelt differently, "trainerok" is not "trainer"); otherwise the same stem.
  const base = c.stems.has(t) ? (x: string) => x === t : (x: string) => sameStem(t, x);
  const alt = glossaryAlternatives(t);
  return alt ? (x) => base(x) || alt.has(x) : base;
}

type Scored = { h: SearchHit; s: number; i: number };

function scoreAll(all: SearchHit[], query: string): { scored: Scored[]; parsed: ParsedQuery } {
  const parsed = parseQuery(all, query);
  const c = corpusOf(all);
  if (!parsed.typed) return { scored: c.items.map((x, i) => ({ h: x.hit, s: 1, i })), parsed };
  type Term = { match: (f: Indexed["fields"][number]) => boolean; idf: number };
  const n = c.items.length;
  const terms: Term[] = [];
  const allTerms: Array<(f: Indexed["fields"][number]) => boolean> = [
    ...parsed.tokens.map((t) => { const m = matcherFor(t, c); return (f: Indexed["fields"][number]) => f.stems.some(m); }),
    ...(parsed.prefix ? [(f: Indexed["fields"][number]) => f.words.some((w) => w.startsWith(parsed.prefix!))] : []),
  ];
  let unknown = 0;
  for (const match of allTerms) {
    const df = c.items.filter((x) => x.fields.some(match)).length;
    if (df === 0) { unknown++; continue; }
    terms.push({ match, idf: Math.log(1 + (n + 1) / (df + 0.5)) });
  }
  // Words BARUNA does not contain ("penyuluh" in "pelatihan budidaya untuk penyuluh")
  // are ignored, unless they are most of the query (then it is about something else).
  if (terms.length === 0 || terms.length < unknown) return { scored: [], parsed };
  const needed = terms.length <= 2 ? terms.length : Math.ceil(terms.length * 0.6);
  const q = normalizeText(parsed.corrected);
  // The rarest word says most about what is wanted ("sertifikat" in "sertifikat pelatihan").
  const rarest = terms.reduce((best, t) => (t.idf > best.idf ? t : best), terms[0]);
  const scored: Scored[] = [];
  const partial: Scored[] = [];
  c.items.forEach((x, i) => {
    let s = 0;
    let matched = 0;
    let hasRarest = false;
    for (const t of terms) {
      const w = Math.max(0, ...x.fields.filter(t.match).map((f) => f.weight));
      if (w) { matched++; s += w * t.idf; if (t === rarest) hasRarest = true; }
    }
    if (matched < needed && !(hasRarest && terms.length >= 2)) return;
    if (q) {
      if (x.label === q) s += 20;
      else if (x.label.startsWith(q)) s += 12;
      else if (q.includes(" ") && x.label.includes(q)) s += 8;
    }
    // Share of the query matched counts first: "fisheries management" puts what has both words above what has one.
    (matched < needed ? partial : scored).push({ h: x.hit, s: s + 100 * (matched / terms.length), i });
  });
  // Too few full matches: also show what has the rarest word, below them (CATATAN 2eo).
  // "Kelulusan dan sertifikat" does not say "pelatihan" but answers "sertifikat pelatihan".
  if (scored.length < 3) scored.push(...partial);
  return { scored, parsed };
}

/** Relevance of one hit for a query (0 = no match), scored within `all` (default: itself). */
export function scoreHit(h: SearchHit, query: string, all: SearchHit[] = [h]): number {
  const found = scoreAll(all, query).scored.find((x) => x.h === h);
  return found ? found.s : 0;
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
  /** The corrected query when a typo was fixed ("budidya" -> "budidaya"), else null. */
  correctedQuery: string | null;
  /** Per category, after the query and the filters. */
  categoryCounts: Record<SearchCategory, number>;
  /** Values each filter can take given the query, the category and the OTHER filters. */
  facets: FacetOptions;
};

export function searchHits(all: SearchHit[], query: string, category: SearchCategory, filters: SearchFilters): SearchResult {
  const { scored, parsed } = scoreAll(all, query);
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
    // Database records always before sample data (S5); then best match; then original order.
    .sort((a, b) => (a.h.source === b.h.source ? 0 : a.h.source === "live" ? -1 : 1) || b.s - a.s || a.i - b.i)
    .map((x) => x.h);
  const correctedQuery = parsed.fixes.some((f) => f.to) ? parsed.corrected : null;
  return { hits, categoryCounts, facets, correctedQuery };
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

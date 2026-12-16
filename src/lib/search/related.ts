// "Konten terkait" on detail pages (kurikulum 4.2 hari 3, CATATAN 2ep; Slide 8 "pencarian
// dan penelusuran terintegrasi", Slide 26-34 Knowledge Hub terhubung dengan Academy dan
// Experts). Pure functions over the same entries as site search (search-index.ts), so a
// publication, a programme, a self-paced module and an expert profile find each other by
// shared topics, keywords and title words. Words go through the Asisten BARUNA word
// handling: affixes ("pemantauan" ~ "pantau"), and Indonesian-English terms count as one
// word ("budidaya" ~ "aquaculture"). Tested by scripts/test-related-content.mjs.
import { glossaryAlternatives, normalizeText, tokenize } from "../assistant/retrieval.ts";
import { isLanguageName, type SearchHit } from "./search-index.ts";

export type RelatedCategory = "knowledge-hub" | "courses" | "experts";
export const RELATED_CATEGORIES: RelatedCategory[] = ["knowledge-hub", "courses", "experts"];

/** Which page the related content is for: the id used by that page's route. */
export type RelatedRef = { kind: "knowledge" | "module" | "offering" | "expert"; key: string };

/** What the page knows about itself, used when it is not in the catalog (yet). */
export type RelatedFallback = { label: string; summary?: string | null; keywords?: Array<string | null | undefined>; topics?: Array<string | null | undefined> };

export type RelatedHit = {
  hit: SearchHit;
  score: number;
  /** Words both share, as written on the page itself, most telling first (max 3). */
  shared: string[];
};

export type RelatedOptions = {
  /** At most this many in total (default 6) and per kind (default 3). */
  limit?: number;
  perCategory?: number;
  categories?: RelatedCategory[];
  /** Entry ids already shown on the page (e.g. an expert's own publications). */
  exclude?: string[];
};

/** Least score shown: one shared title or keyword word, or a shared topic. A few shared
 *  summary words alone are not enough. */
export const MIN_RELATED_SCORE = 6;
/** A word in more than this share of the catalog ("perikanan", "marine") says little. */
const COMMON_SHARE = 0.25;
/** With strong matches on the page, a match weaker than this share of the best is noise. */
const RELATIVE_FLOOR = 0.3;
/** Words about the form or setting of a resource, not its subject ("Pedoman Teknis ...
 *  Berbasis ...", "Angkatan 1", "Video", "pembelajaran"). Found on the real data (2ep). */
const FORM_WORDS = new Set(
  ["berbasis", "based", "teknis", "technical", "teknik", "technique", "techniques", "pedoman", "guideline", "panduan", "guide",
    "program", "programme", "pelatihan", "training", "kursus", "course", "modul", "module", "dasar", "basic", "pengantar",
    "introduction", "standar", "standard", "angkatan", "batch", "video", "belajar", "pembelajaran", "learning", "teknologi",
    "technology", "pengembangan", "development", "praktik", "practice", "integrasi", "integration", "coba", "mencoba",
    "kementerian", "ministry", "profesional", "professional", "professionals"].map((w) => tokenize(w)[0]).filter(Boolean),
);

/** The catalog entry of a detail page. Programmes are one entry for all their batches. */
export function findHitFor(all: SearchHit[], ref: RelatedRef): SearchHit | undefined {
  const key = ref.key;
  switch (ref.kind) {
    case "knowledge":
      return all.find((h) => h.id === `kh-${key}`);
    case "module":
      return all.find((h) => h.id === `mod-${key}`) ?? all.find((h) => h.to === "/academy/self-paced/$code" && h.params?.code === key);
    case "offering":
      return all.find((h) => h.id === `off-${key}`) ?? all.find((h) => h.id.startsWith("off-") && (h.keywords ?? []).includes(key));
    case "expert":
      return all.find((h) => h.id === `exp-${key}`) ?? all.find((h) => h.category === "experts" && h.params?.slug === key);
  }
}

/** A stand-in entry for a page that is not in the catalog (a code-defined master module). */
export function fallbackHit(ref: RelatedRef, f: RelatedFallback): SearchHit {
  const clean = (xs?: Array<string | null | undefined>) => (xs ?? []).map((x) => (x ?? "").trim()).filter(Boolean);
  return {
    id: `page-${ref.kind}-${ref.key}`, category: ref.kind === "expert" ? "experts" : ref.kind === "knowledge" ? "knowledge-hub" : "courses",
    kind: "", label: f.label, summary: f.summary ?? undefined, to: "", keywords: clean(f.keywords), source: "live",
    facets: { type: "", topics: clean(f.topics), language: null, year: null, country: null },
  };
}

type Profile = Map<string, { w: number; word: string }>;
const profileCache = new WeakMap<SearchHit, Profile>();

/** Indonesian and English words of one glossary group share one key. */
function canonical(stem: string): string {
  const alts = glossaryAlternatives(stem);
  return alts ? [stem, ...alts].sort()[0] : stem;
}

/** Weighted words of an entry: topics 3, title and keywords 2, summary 1 (2 when the entry
 *  has no topics). Languages, the country, names of people and institutions, numbers and
 *  codes such as "BRL-1" are not topics. */
export function profileOf(h: SearchHit): Profile {
  const hit = profileCache.get(h);
  if (hit) return hit;
  const p: Profile = new Map();
  const add = (text: string | null | undefined, w: number) => {
    for (const word of normalizeText(text).split(" ")) {
      if (!word || /\d/.test(word)) continue;
      const s = tokenize(word)[0];
      if (!s || FORM_WORDS.has(s)) continue;
      const key = canonical(s);
      const cur = p.get(key);
      if (!cur || cur.w < w) p.set(key, { w, word });
    }
  };
  const country = (h.facets.country ?? "").trim().toLowerCase();
  const names = new Set((h.affiliation ?? []).map((x) => x.trim().toLowerCase()));
  const topical = (x: string) => !isLanguageName(x) && x.trim().toLowerCase() !== country && !names.has(x.trim().toLowerCase());
  const topics = h.facets.topics.filter(topical);
  // Programmes have no topic field: their description is what they are about.
  add(h.summary, topics.length === 0 && h.category !== "experts" ? 2 : 1);
  for (const k of (h.keywords ?? []).filter(topical)) add(k, 2);
  // An expert's name is not a subject; their areas of expertise are.
  if (h.category !== "experts") add(h.label, 2);
  for (const t of topics) add(t, 3);
  profileCache.set(h, p);
  return p;
}

/**
 * Entries most related to `target`, best first. Each shared word counts its weight on
 * both sides times how rare it is in the catalog (idf); words found in more than a
 * quarter of the catalog are skipped. Only database records ("live") of the three kinds
 * are candidates: sample data and site pages are never suggested.
 */
export function relatedHits(all: SearchHit[], target: SearchHit, opts: RelatedOptions = {}): RelatedHit[] {
  const categories = opts.categories ?? RELATED_CATEGORIES;
  const limit = opts.limit ?? 6;
  const perCategory = opts.perCategory ?? 3;
  const exclude = new Set(opts.exclude ?? []);
  const pool = all.filter((h) => h.source === "live" && (RELATED_CATEGORIES as string[]).includes(h.category));
  const inPool = pool.includes(target);
  const n = pool.length + (inPool ? 0 : 1);
  const df = new Map<string, number>();
  for (const h of inPool ? pool : [...pool, target]) for (const k of profileOf(h).keys()) df.set(k, (df.get(k) ?? 0) + 1);

  const tp = profileOf(target);
  const scored: RelatedHit[] = [];
  for (const h of pool) {
    if (h === target || h.id === target.id || exclude.has(h.id) || !(categories as string[]).includes(h.category)) continue;
    const cp = profileOf(h);
    let score = 0;
    // At least one shared word must be a title, keyword or topic word on both sides:
    // summaries alone share too many everyday words ("cara", "riset", "perairan").
    let strong = false;
    const parts: Array<{ word: string; part: number }> = [];
    for (const [k, t] of tp) {
      const c = cp.get(k);
      if (!c) continue;
      const d = df.get(k) ?? 1;
      // Small catalogs (tests, a new installation) keep every word.
      if (n >= 8 && d / n > COMMON_SHARE) continue;
      const part = t.w * c.w * Math.log((n + 1) / d);
      score += part;
      if (t.w >= 2 && c.w >= 2) strong = true;
      parts.push({ word: t.word, part });
    }
    if (!strong || score < MIN_RELATED_SCORE) continue;
    const shared = parts.sort((a, b) => b.part - a.part).map((x) => x.word);
    scored.push({ hit: h, score, shared: [...new Set(shared)].slice(0, 3) });
  }
  scored.sort((a, b) => b.score - a.score || a.hit.label.localeCompare(b.hit.label));

  const floor = (scored[0]?.score ?? 0) * RELATIVE_FLOOR;
  const out: RelatedHit[] = [];
  const perCat = new Map<string, number>();
  for (const r of scored) {
    if (out.length >= limit || r.score < floor) break;
    const used = perCat.get(r.hit.category) ?? 0;
    if (used >= perCategory) continue;
    perCat.set(r.hit.category, used + 1);
    out.push(r);
  }
  return out;
}

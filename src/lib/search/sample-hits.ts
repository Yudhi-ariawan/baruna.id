// Example data still kept in code (src/data/demo; Feature Gap Matrix A12) as search
// hits, marked source "sample" so the page labels them and "only verified" hides them.
// Entries that the database already has (same expert or course title) are left out.
import {
  DEMO_CATEGORIES,
  DEMO_COMMUNITIES,
  DEMO_EVENTS,
  DEMO_EXPERTS,
  DEMO_FELLOWSHIPS,
  DEMO_MODULES,
  DEMO_PARTNERS,
  DEMO_SHORT_COURSES,
} from "@/data/demo";
import { normalize, type SearchHit } from "./search-index";

export type SampleLabels = {
  expert: string; selfPaced: string; learningModules: string; event: string;
  fellowship: string; partnership: string; community: string; category: string;
};

const sample = (h: Omit<SearchHit, "source" | "facets"> & { country?: string | null; topics?: string[] }): SearchHit => {
  const { country, topics, ...rest } = h;
  return { ...rest, source: "sample", facets: { type: h.kind, topics: topics ?? [], language: null, year: null, country: country ?? null } };
};

export function buildSampleHits(live: SearchHit[], labels: SampleLabels): SearchHit[] {
  const liveExperts = new Set(live.filter((h) => h.category === "experts").flatMap((h) => [normalize(h.label), normalize(h.params?.slug)]));
  const liveCourses = new Set(live.filter((h) => h.category === "courses" || h.category === "knowledge-hub").map((h) => normalize(h.label)));
  const out: SearchHit[] = [];

  for (const e of DEMO_EXPERTS) {
    if (liveExperts.has(normalize(e.slug)) || liveExperts.has(normalize(e.fullName))) continue;
    out.push(sample({ id: `demo-exp-${e.slug}`, category: "experts", kind: labels.expert, label: e.fullName,
      to: "/experts/$slug", params: { slug: e.slug }, hint: `${e.organization} • ${e.country}`, country: e.country }));
  }
  for (const c of DEMO_SHORT_COURSES) {
    if (liveCourses.has(normalize(c.title))) continue;
    liveCourses.add(normalize(c.title));
    out.push(sample({ id: `demo-sc-${c.code}`, category: "courses", kind: labels.selfPaced, label: c.title,
      to: "/academy/self-paced/$code", params: { code: c.code }, hint: `${c.code} • ${c.instructionalHours} IH`,
      keywords: [c.code, c.category], topics: [c.category].filter(Boolean) }));
  }
  for (const m of DEMO_MODULES) {
    if (liveCourses.has(normalize(m.title))) continue;
    out.push(sample({ id: `demo-mod-${m.code}`, category: "courses", kind: labels.learningModules, label: m.title,
      to: "/academy/self-paced/$code", params: { code: m.code }, hint: m.code, keywords: [m.code, m.category], topics: [m.category].filter(Boolean) }));
  }
  for (const e of DEMO_EVENTS) {
    out.push(sample({ id: `demo-ev-${e.slug}`, category: "events", kind: labels.event, label: e.title,
      to: "/events/$slug", params: { slug: e.slug }, hint: `${e.date} • ${e.location}` }));
  }
  for (const f of DEMO_FELLOWSHIPS) {
    out.push(sample({ id: `demo-fel-${f.title}`, category: "events", kind: labels.fellowship, label: f.title, to: "/fellowship", hint: f.duration }));
  }
  for (const p of DEMO_PARTNERS) {
    out.push(sample({ id: `demo-part-${p.name}`, category: "community", kind: labels.partnership, label: p.name, to: "/partnership", hint: p.country, country: p.country }));
  }
  for (const c of DEMO_COMMUNITIES) {
    out.push(sample({ id: `demo-comm-${c.name}`, category: "community", kind: labels.community, label: c.name, to: "/community", hint: `${c.members} members` }));
  }
  for (const c of DEMO_CATEGORIES) {
    out.push(sample({ id: `demo-cat-${c.slug}`, category: "community", kind: labels.category, label: c.name,
      to: "/academy/category/$slug", params: { slug: c.slug }, hint: c.tagline }));
  }
  return out;
}

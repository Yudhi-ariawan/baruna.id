// Asisten BARUNA (kurikulum 4.1, CATATAN 2ed): the published content the assistant may
// quote. Read with the PUBLIC (anon) client, so the assistant can never see anything a
// visitor cannot see: drafts, private resources, biodata, scores and payments stay out
// by row level security, not by a filter here. Kept in memory for 5 minutes per server
// process; a newly published item appears within 5 minutes.
import { cmsBlocksText } from "@/lib/cms/cms-search";
import { cmsPagePath, type CmsBlock, type CmsDomain } from "@/lib/cms/cms-types";
import { linkAuthorship, type Author, type AuthoredWork, type ExpertRef } from "./authorship";
import { PLATFORM_DOCS } from "./platform-docs";
import type { SourceDoc } from "./retrieval";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const TTL_MS = 5 * 60_000;
let cache: { at: number; docs: SourceDoc[] } | null = null;
let loading: Promise<SourceDoc[]> | null = null;

const join = (xs: Array<string | null | undefined>) => xs.map((x) => (x ?? "").trim()).filter(Boolean).join(". ");
const idDate = (v: unknown): string | null => {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00+07:00` : v);
  return Number.isNaN(d.getTime()) ? null
    : new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" }).format(d);
};
/** "Masa pendaftaran: 1 Januari 2027 sampai 31 Januari 2027" (or only one end), null without dates. */
const dateRange = (label: string, from: unknown, to: unknown): string | null => {
  const a = idDate(from), b = idDate(to);
  if (a && b) return `${label}: ${a} sampai ${b}`;
  if (a) return `${label}: mulai ${a}`;
  if (b) return `${label}: sampai ${b}`;
  return null;
};
const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);

async function publicDb(): Promise<Db> {
  const { supabase } = await import("@/integrations/supabase/client");
  return supabase;
}

async function loadKnowledge(db: Db): Promise<{ works: AuthoredWork[]; authorsLoaded: boolean }> {
  const [res, authorRows] = await Promise.all([
    db.from("knowledge_resources")
      .select("id, title, subtitle, abstract, summary, keywords, topics, publisher, publication_year")
      .eq("current_status", "published").eq("visibility", "public").limit(2000),
    // Author rows of public published resources are readable by anyone (policy kra_read_public).
    db.from("knowledge_resource_authors").select("resource_id, expert_id, display_name, display_order").limit(5000),
  ]);
  if (res.error) throw new Error(`knowledge_resources: ${res.error.message}`);
  const authors = new Map<string, Author[]>();
  const rows = ((authorRows.error ? [] : authorRows.data) ?? []) as Array<Record<string, unknown>>;
  rows.sort((a, b) => Number(a.display_order ?? 0) - Number(b.display_order ?? 0));
  for (const a of rows) {
    const id = String(a.resource_id);
    authors.set(id, [...(authors.get(id) ?? []), { expertId: (a.expert_id as string) ?? null, name: String(a.display_name ?? "") }]);
  }
  const works = (res.data ?? []).map((r: Record<string, unknown>) => ({
    doc: {
      key: `kh-${r.id}`, kind: "knowledge" as const, title: String(r.title ?? ""),
      url: `/knowledge-hub/resource/${r.id}`,
      tags: [...list(r.keywords), ...list(r.topics)],
      body: join([
        list(r.topics).length || list(r.keywords).length ? `Topik dan kata kunci: ${[...list(r.topics), ...list(r.keywords)].join(", ")}` : null,
        r.subtitle as string, r.abstract as string,
        r.summary && r.summary !== r.abstract ? (r.summary as string) : null,
        r.publisher ? `Penerbit: ${r.publisher}${r.publication_year ? ` (${r.publication_year})` : ""}` : null]),
    },
    authors: authors.get(String(r.id)) ?? [],
  }));
  return { works, authorsLoaded: !authorRows.error };
}

async function loadCourses(db: Db): Promise<SourceDoc[]> {
  const [offerings, flags] = await Promise.all([
    db.from("course_offerings")
      .select("id, offering_code, offering_title, cohort_name, year, enrolment_start_date, enrolment_end_date, opening_date, closing_date, master_courses(title, description, status, legacy_course_id)")
      .eq("status", "published").limit(1000),
    db.from("learning_feature_flags").select("course_offering_id, engine_version, enabled"),
  ]);
  if (offerings.error) throw new Error(`course_offerings: ${offerings.error.message}`);
  // Same rule as the public catalog: only offerings with a working course page.
  const shared = new Set((flags.data ?? []).filter((f: Record<string, unknown>) => f.enabled && f.engine_version === "shared_v1")
    .map((f: Record<string, unknown>) => f.course_offering_id));
  return (offerings.data ?? [])
    .filter((o: Record<string, unknown>) => {
      const c = o.master_courses as Record<string, unknown> | null;
      return c && c.status === "active" && !c.legacy_course_id && shared.has(o.id);
    })
    .map((o: Record<string, unknown>) => {
      const c = o.master_courses as Record<string, unknown>;
      const title = o.offering_title && o.offering_title !== c.title ? `${c.title} — ${o.offering_title}` : String(c.title ?? "");
      return {
        key: `off-${o.offering_code}`, kind: "course" as const, title,
        url: `/academy/course/${encodeURIComponent(String(o.offering_code))}`,
        tags: [o.cohort_name as string, o.year ? String(o.year) : ""].filter(Boolean),
        // Dates first: the prompt keeps the first 1500 characters (CATATAN 2eh).
        body: join([
          dateRange("Masa pendaftaran", o.enrolment_start_date, o.enrolment_end_date),
          dateRange("Pelaksanaan", o.opening_date, o.closing_date),
          c.description as string,
        ]),
      };
    });
}

async function loadModules(db: Db): Promise<AuthoredWork[]> {
  const { data, error } = await db.from("module_registry")
    .select("id, title, summary, language, author_expert_id")
    .eq("current_status", "published").eq("visibility", "public").limit(1000);
  if (error) throw new Error(`module_registry: ${error.message}`);
  return (data ?? []).map((m: Record<string, unknown>) => ({
    doc: {
      key: `mod-${m.id}`, kind: "module" as const, title: String(m.title ?? ""),
      url: `/academy/self-paced/${m.id}`, tags: [m.language as string].filter(Boolean), body: join([m.summary as string]),
    },
    authors: m.author_expert_id ? [{ expertId: String(m.author_expert_id), name: "" }] : [],
  }));
}

async function loadExperts(db: Db): Promise<ExpertRef[]> {
  const { data, error } = await db.from("experts_directory_v")
    .select("id, slug, display_name, headline, bio, expertise_areas, institution, country, trainer_status, trainer_level").limit(2000);
  if (error) throw new Error(`experts_directory_v: ${error.message}`);
  return (data ?? []).map((e: Record<string, unknown>) => {
    const areas = list(e.expertise_areas);
    return {
      id: String(e.id),
      doc: {
        key: `exp-${e.id}`, kind: "expert" as const, title: String(e.display_name ?? ""),
        url: `/experts/${encodeURIComponent(String(e.slug || e.id))}`,
        tags: areas,
        // Areas and trainer status are written in the body too: the AI reads the body,
        // not the tags (CATATAN 2eh).
        body: join([
          areas.length ? `Bidang keahlian: ${areas.join(", ")}` : null,
          e.trainer_status === "active" ? `Trainer BARUNA aktif${e.trainer_level ? `, jenjang ${e.trainer_level}` : ""}` : null,
          e.headline as string, e.institution ? `Instansi: ${e.institution}` : null, e.country as string, e.bio as string,
        ]),
      },
    };
  });
}

async function loadPages(db: Db): Promise<SourceDoc[]> {
  const { data, error } = await db.from("cms_pages_public_v")
    .select("id, domain, slug, title_id, summary_id, blocks").limit(200);
  // Before the CMS migration the view does not exist: no pages, not an error.
  if (error) return [];
  return (data ?? []).map((p: Record<string, unknown>) => ({
    key: `cms-${p.id}`, kind: "page" as const, title: String(p.title_id ?? ""),
    url: cmsPagePath({ domain: p.domain as CmsDomain, slug: String(p.slug) }),
    tags: [],
    body: join([p.summary_id as string, cmsBlocksText((p.blocks as CmsBlock[]) ?? []).text_id]),
  }));
}

async function loadAll(): Promise<SourceDoc[]> {
  const db = await publicDb();
  const [knowledge, courses, modules, experts, pages] = await Promise.allSettled([
    loadKnowledge(db), loadCourses(db), loadModules(db), loadExperts(db), loadPages(db),
  ]);
  const parts = [knowledge, courses, modules, experts, pages];
  const failed = parts.filter((p) => p.status === "rejected");
  // One source failing should not take the assistant down; all failing is an error.
  if (failed.length === parts.length) throw new Error("Sumber BARUNA tidak dapat dibaca.");
  for (const f of failed) console.error("assistant corpus:", (f as PromiseRejectedResult).reason);
  const ok = <T,>(p: PromiseSettledResult<T>, empty: T): T => (p.status === "fulfilled" ? p.value : empty);
  const kh = ok(knowledge, { works: [], authorsLoaded: false });
  const linked = linkAuthorship(ok(experts, []), ok(modules, []), kh.works, {
    modules: modules.status === "fulfilled",
    knowledge: knowledge.status === "fulfilled" && kh.authorsLoaded,
  });
  return [...PLATFORM_DOCS, ...linked.knowledge, ...ok(courses, []), ...linked.modules, ...linked.experts, ...ok(pages, [])]
    .filter((d) => d.title.trim());
}

/** Published sources (cached 5 minutes; concurrent callers share one load). */
export async function getCorpus(): Promise<SourceDoc[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.docs;
  if (!loading) {
    loading = loadAll()
      .then((docs) => { cache = { at: Date.now(), docs }; return docs; })
      .finally(() => { loading = null; });
  }
  try {
    return await loading;
  } catch (e) {
    // Keep answering from the last good copy when a reload fails.
    if (cache) return cache.docs;
    throw e;
  }
}

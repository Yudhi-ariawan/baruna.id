// Asisten BARUNA (kurikulum 4.1, CATATAN 2ed): the published content the assistant may
// quote. Read with the PUBLIC (anon) client, so the assistant can never see anything a
// visitor cannot see: drafts, private resources, biodata, scores and payments stay out
// by row level security, not by a filter here. Kept in memory for 5 minutes per server
// process; a newly published item appears within 5 minutes.
import { cmsBlocksText } from "@/lib/cms/cms-search";
import { cmsPagePath, type CmsBlock, type CmsDomain } from "@/lib/cms/cms-types";
import { PLATFORM_DOCS } from "./platform-docs";
import type { SourceDoc } from "./retrieval";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const TTL_MS = 5 * 60_000;
let cache: { at: number; docs: SourceDoc[] } | null = null;
let loading: Promise<SourceDoc[]> | null = null;

const join = (xs: Array<string | null | undefined>) => xs.map((x) => (x ?? "").trim()).filter(Boolean).join(". ");
const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);

async function publicDb(): Promise<Db> {
  const { supabase } = await import("@/integrations/supabase/client");
  return supabase;
}

async function loadKnowledge(db: Db): Promise<SourceDoc[]> {
  const { data, error } = await db.from("knowledge_resources")
    .select("id, title, subtitle, abstract, summary, keywords, topics, publisher, publication_year")
    .eq("current_status", "published").eq("visibility", "public").limit(2000);
  if (error) throw new Error(`knowledge_resources: ${error.message}`);
  return (data ?? []).map((r: Record<string, unknown>) => ({
    key: `kh-${r.id}`, kind: "knowledge" as const, title: String(r.title ?? ""),
    url: `/knowledge-hub/resource/${r.id}`,
    tags: [...list(r.keywords), ...list(r.topics)],
    body: join([r.subtitle as string, r.abstract as string,
      r.summary && r.summary !== r.abstract ? (r.summary as string) : null,
      r.publisher ? `Penerbit: ${r.publisher}${r.publication_year ? ` (${r.publication_year})` : ""}` : null]),
  }));
}

async function loadCourses(db: Db): Promise<SourceDoc[]> {
  const [offerings, flags] = await Promise.all([
    db.from("course_offerings")
      .select("id, offering_code, offering_title, cohort_name, year, master_courses(title, description, status, legacy_course_id)")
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
        body: join([c.description as string]),
      };
    });
}

async function loadModules(db: Db): Promise<SourceDoc[]> {
  const { data, error } = await db.from("module_registry")
    .select("id, title, summary, language")
    .eq("current_status", "published").eq("visibility", "public").limit(1000);
  if (error) throw new Error(`module_registry: ${error.message}`);
  return (data ?? []).map((m: Record<string, unknown>) => ({
    key: `mod-${m.id}`, kind: "module" as const, title: String(m.title ?? ""),
    url: `/academy/self-paced/${m.id}`, tags: [m.language as string].filter(Boolean), body: join([m.summary as string]),
  }));
}

async function loadExperts(db: Db): Promise<SourceDoc[]> {
  const { data, error } = await db.from("experts_directory_v")
    .select("id, slug, display_name, headline, bio, expertise_areas, institution, country").limit(2000);
  if (error) throw new Error(`experts_directory_v: ${error.message}`);
  return (data ?? []).map((e: Record<string, unknown>) => ({
    key: `exp-${e.id}`, kind: "expert" as const, title: String(e.display_name ?? ""),
    url: `/experts/${encodeURIComponent(String(e.slug || e.id))}`,
    tags: list(e.expertise_areas),
    body: join([e.headline as string, e.institution ? `Instansi: ${e.institution}` : null, e.country as string, e.bio as string]),
  }));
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
  const parts = await Promise.allSettled([loadKnowledge(db), loadCourses(db), loadModules(db), loadExperts(db), loadPages(db)]);
  const failed = parts.filter((p) => p.status === "rejected");
  // One source failing should not take the assistant down; all failing is an error.
  if (failed.length === parts.length) throw new Error("Sumber BARUNA tidak dapat dibaca.");
  for (const f of failed) console.error("assistant corpus:", (f as PromiseRejectedResult).reason);
  return [...PLATFORM_DOCS, ...parts.flatMap((p) => (p.status === "fulfilled" ? p.value : []))].filter((d) => d.title.trim());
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

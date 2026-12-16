import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, BookOpen, CalendarDays, GraduationCap, Handshake, LayoutTemplate, MessageSquareText, Search as SearchIcon, Database, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ListSkeleton } from "@/components/baruna/loading/Skeletons";
import { PageShell } from "@/components/baruna/page/PageShell";
import { SearchFilters } from "@/components/baruna/search/SearchFilters";
import { getKnowledgeHubOverview } from "@/lib/knowledge-hub/knowledge-hub.functions";
import { getPublishedModulesCatalog } from "@/lib/learning/learning.functions";
import { listCatalogOfferings } from "@/lib/academy/catalog.functions";
import { listPublicExperts } from "@/lib/experts/directory.functions";
import { listPublicCmsPages } from "@/lib/cms/cms-public.functions";
import { cmsSearchHits } from "@/lib/cms/cms-search";
import { useLanguage } from "@/lib/i18n";
import { buildGuideHits, buildLiveHits, filtersFromSearch, searchHits, type SearchCategory, type SearchFilters as Filters, type SearchHit } from "@/lib/search/search-index";
import { GUIDE_EN } from "@/data/helpGuide.en";
import { GUIDE_ID } from "@/data/helpGuide.id";
import { buildSampleHits } from "@/lib/search/sample-hits";

const CATEGORIES: SearchCategory[] = ["all", "knowledge-hub", "courses", "experts", "events", "community", "pages"];

// Slide 8 "pencarian dan penelusuran terintegrasi", Feature Gap Matrix A10 (CATATAN_PERBAIKAN 2cs).
// The query, the category and the filters live in the URL, so a search can be shared or bookmarked.
type SearchParams = {
  q?: string; category?: SearchCategory; type?: string; topic?: string; lang?: string; year?: number; country?: string; verified?: "1";
};

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>): SearchParams => {
    const f = filtersFromSearch(s);
    const q = typeof s.q === "string" ? s.q.slice(0, 200) : undefined;
    const category = CATEGORIES.includes(s.category as SearchCategory) ? (s.category as SearchCategory) : undefined;
    return {
      q: q || undefined, category: category && category !== "all" ? category : undefined,
      type: f.type, topic: f.topic, lang: f.language, year: f.year, country: f.country, verified: f.verified ? "1" : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Search — BARUNA" },
      { name: "description", content: "Search across BARUNA Knowledge Hub publications, training programmes, self-paced courses, verified experts, events, fellowships, partners, and communities." },
    ],
  }),
  component: SearchPage,
});

const buildHref = (pattern: string, params?: Record<string, string>) =>
  Object.entries(params ?? {}).reduce((out, [k, v]) => out.replace("$" + k, encodeURIComponent(v)), pattern);

function SearchPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const { t, language } = useLanguage();
  const isId = language === "id";
  const category: SearchCategory = search.category ?? "all";
  const filters: Filters = { type: search.type, topic: search.topic, language: search.lang, year: search.year, country: search.country, verified: search.verified === "1" };

  // Typing stays local and reaches the URL shortly after, so every key press is not a history entry.
  const [q, setQ] = useState(search.q ?? "");
  useEffect(() => { setQ(search.q ?? ""); }, [search.q]);
  useEffect(() => {
    const id = setTimeout(() => {
      if ((search.q ?? "") !== q) navigate({ search: (prev) => ({ ...prev, q: q || undefined }), replace: true });
    }, 300);
    return () => clearTimeout(id);
  }, [q, search.q, navigate]);
  const setCategory = (c: SearchCategory) => navigate({ search: (prev) => ({ ...prev, category: c === "all" ? undefined : c }), replace: true });
  const setFilters = (f: Filters) => navigate({
    search: (prev) => ({ ...prev, type: f.type, topic: f.topic, lang: f.language, year: f.year, country: f.country, verified: f.verified ? "1" : undefined }),
    replace: true,
  });

  const cache = { staleTime: 60_000, gcTime: 5 * 60_000 };
  const khFn = useServerFn(getKnowledgeHubOverview);
  const modFn = useServerFn(getPublishedModulesCatalog);
  const offFn = useServerFn(listCatalogOfferings);
  const expFn = useServerFn(listPublicExperts);
  const cmsFn = useServerFn(listPublicCmsPages);
  const kh = useQuery({ queryKey: ["global-search", "knowledge-hub"], queryFn: () => khFn(), ...cache });
  const mods = useQuery({ queryKey: ["global-search", "published-modules"], queryFn: () => modFn(), ...cache });
  const offs = useQuery({ queryKey: ["global-search", "course-offerings"], queryFn: () => offFn(), ...cache });
  const exps = useQuery({ queryKey: ["global-search", "public-experts"], queryFn: () => expFn(), ...cache });
  const cms = useQuery({ queryKey: ["global-search", "cms-pages"], queryFn: () => cmsFn({ data: { domain: null, withText: true } }), staleTime: 5 * 60_000, gcTime: 30 * 60_000 });
  const isLoadingLive = kh.isLoading || mods.isLoading || offs.isLoading || exps.isLoading;

  const allHits: SearchHit[] = useMemo(() => {
    const live = buildLiveHits(
      { modules: mods.data ?? [], knowledge: kh.data?.resources ?? [], offerings: offs.data ?? [], experts: exps.data ?? [] },
      { selfPaced: t("sidebar.selfPacedCourse"), course: isId ? "Program Pelatihan" : "Training Programme", expert: t("nav.experts"), knowledgeHub: "Knowledge Hub",
        batches: (n: number) => (isId ? `${n} angkatan` : `${n} batches`) },
    );
    // Panduan Layanan (kurikulum 4.2, CATATAN 2eo): "cara daftar", "sertifikat", "biaya" find the guide.
    const guides = buildGuideHits(isId ? GUIDE_ID : GUIDE_EN, isId ? GUIDE_EN : GUIDE_ID, isId ? "Panduan Layanan" : "Service Guide");
    const pages: SearchHit[] = cmsSearchHits(cms.data ?? [], language).map((h) => ({
      ...h, source: "live" as const, facets: { type: h.kind.split(" · ")[0], topics: [], language: null, year: null, country: null },
    }));
    const samples = buildSampleHits(live, {
      expert: t("nav.experts"), selfPaced: t("sidebar.selfPacedCourse"), learningModules: t("sidebar.learningModules"), event: t("nav.events"),
      fellowship: t("nav.fellowship"), partnership: t("nav.partnership"), community: t("nav.community"), category: t("sidebar.byCategory"),
    });
    return [...live, ...pages, ...guides, ...samples];
  }, [mods.data, kh.data, offs.data, exps.data, cms.data, language, isId, t]);

  const result = useMemo(() => searchHits(allHits, q, category, filters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allHits, q, category, filters.type, filters.topic, filters.language, filters.year, filters.country, filters.verified]);
  const anyFilter = Boolean(q.trim() || filters.type || filters.topic || filters.language || filters.year || filters.country || filters.verified);
  const shown = !anyFilter && category === "all" ? result.hits.slice(0, 30) : result.hits;

  const tabs: { id: SearchCategory; label: string; icon: typeof SearchIcon }[] = [
    { id: "all", label: isId ? "Semua hasil" : "All results", icon: SearchIcon },
    { id: "knowledge-hub", label: "Knowledge Hub", icon: BookOpen },
    { id: "courses", label: isId ? "Program & Kursus" : "Programmes & Courses", icon: GraduationCap },
    { id: "experts", label: "Experts", icon: Users },
    { id: "events", label: "Events", icon: CalendarDays },
    { id: "community", label: "Partners", icon: Handshake },
    { id: "pages", label: isId ? "Halaman situs" : "Site pages", icon: LayoutTemplate },
  ];

  return (
    <PageShell
      sidebar={{
        icon: SearchIcon,
        title: isId ? "Pencarian" : "Global Search",
        subtitle: isId
          ? "Cari publikasi, program pelatihan, modul, expert, halaman, dan panduan BARUNA."
          : "Search BARUNA publications, programmes, modules, experts, pages and guides.",
        sections: [
          { label: isId ? "Kategori" : "Filters", items: tabs.map((tab) => ({ label: tab.label, icon: tab.icon, count: result.categoryCounts[tab.id], active: category === tab.id, onClick: () => setCategory(tab.id) })) },
          { label: isId ? "Jelajahi" : "Browse", items: [
            { label: "Knowledge Hub", to: "/knowledge-hub", icon: BookOpen },
            { label: isId ? "Modul Mandiri" : "Self-Paced Courses", to: "/academy/self-paced", icon: GraduationCap },
            { label: isId ? "Direktori Expert" : "Expert Directory", to: "/experts/directory", icon: Users },
            { label: isId ? "Semua Kegiatan" : "All Events", to: "/events", icon: CalendarDays },
            // Kurikulum 4.1 (CATATAN 2ed): questions answered from these same sources.
            { label: isId ? "Asisten BARUNA" : "BARUNA Assistant", to: "/assistant", icon: MessageSquareText },
          ] },
        ],
      }}
      cta={{
        icon: SearchIcon,
        title: isId ? "Mencari sesuatu yang spesifik?" : "Looking for something specific?",
        description: isId ? "Jelajahi BARUNA Academy atau sumber kelautan dan perikanan yang terverifikasi." : "Browse the BARUNA Academy or explore verified marine & fisheries resources.",
        button: isId ? "Buka Academy" : "Browse Academy",
        href: "/academy",
      }}
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl font-extrabold text-navy">{t("search.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("search.subtitle")}</p>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${isLoadingLive ? "bg-slate-100 text-slate-600" : "border border-emerald-200/60 bg-emerald-50 text-emerald-700"}`}>
            {isLoadingLive
              ? (isId ? "Memuat katalog…" : "Syncing live catalog…")
              : <><Database className="h-3.5 w-3.5" />{isId ? `${allHits.length} entri terindeks` : `${allHits.length} indexed items`}</>}
          </span>
        </div>

        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search.placeholder")} maxLength={200}
            className="w-full rounded-xl border border-border bg-card py-3 pl-11 pr-10 text-sm outline-none transition-colors focus:border-marine" />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute right-3 top-3 cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = category === tab.id;
            return (
              <button key={tab.id} type="button" onClick={() => setCategory(tab.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${active ? "bg-marine text-white shadow-sm" : "border border-border bg-card text-foreground/75 hover:border-marine/40 hover:text-marine"}`}>
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                <span className={`ml-0.5 rounded-full px-1.5 text-[10px] ${active ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"}`}>{result.categoryCounts[tab.id]}</span>
              </button>
            );
          })}
        </div>

        {result.correctedQuery ? (
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {isId ? "Menampilkan hasil untuk " : "Showing results for "}
            <strong className="text-navy">{result.correctedQuery}</strong>
          </p>
        ) : null}

        <SearchFilters facets={result.facets} filters={filters} language={language} onChange={setFilters} />

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          <ul className="divide-y divide-border">
            {shown.length === 0 && isLoadingLive && <li className="p-4"><ListSkeleton rows={3} label={isId ? "Memuat katalog…" : "Syncing live catalog…"} /></li>}
            {shown.length === 0 && !isLoadingLive && (
              <li className="p-8 text-center">
                <p className="text-sm font-semibold text-navy">{t("search.noResults")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{isId ? "Coba kata lain, ganti kategori, atau hapus filter." : "Try another keyword, switch the category, or clear the filters."}</p>
              </li>
            )}
            {shown.map((h) => (
              <li key={h.id}>
                <Link to={buildHref(h.to, h.params)} className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-muted/60">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-navy">{h.label}</p>
                      {h.source === "live" ? (
                        <span className="shrink-0 rounded-full border border-emerald-200/60 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">{isId ? "Terverifikasi" : "Verified"}</span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800" title={isId ? "Data contoh, belum dari database" : "Sample data, not from the database yet"}>
                          {isId ? "Contoh" : "Sample"}
                        </span>
                      )}
                    </div>
                    {h.summary && <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">{h.summary}</p>}
                    {h.hint && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{h.hint}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    <span className="rounded-full bg-marine/10 px-2.5 py-0.5 font-bold text-marine">{h.kind}</span>
                    <ArrowRight className="h-4 w-4 text-marine" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {!anyFilter && category === "all" && result.hits.length > shown.length ? (
          <p className="text-center text-xs text-muted-foreground">
            {isId ? `Menampilkan 30 dari ${result.hits.length}. Ketik kata kunci atau pilih filter untuk mempersempit.` : `Showing 30 of ${result.hits.length}. Type a keyword or pick a filter to narrow down.`}
          </p>
        ) : null}
      </div>
    </PageShell>
  );
}

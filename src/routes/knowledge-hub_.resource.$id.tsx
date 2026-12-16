import { copyText } from "@/lib/browser-safe";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Bookmark, Share2, Download, Play, Users, GraduationCap, CalendarDays, MessagesSquare,
  Building2, FileText, ArrowRight, ArrowLeft, AlertCircle, Eye, Clock, Layers, Award,
  BookOpen, ExternalLink, Loader2, X, Volume2, Check,
} from "lucide-react";
import { PageShell } from "@/components/baruna/page/PageShell";
import { Panel } from "@/components/baruna/page/primitives";
import {
  getResourceById, relatedResources, BEST_PRACTICE_STRUCTURE, CASE_STUDY_STRUCTURE, TOOLKIT_TOOLS,
} from "@/data/demo/knowledgeHub";
import type { KhResource } from "@/data/demo/knowledgeHub";
import {
  DEMO_EXPERTS, DEMO_CATEGORIES, DEMO_SHORT_COURSES, DEMO_EVENTS, DEMO_COMMUNITIES, DEMO_PARTNERS, DEMO_MODULES,
} from "@/data/demo";
import { masterByCode, masterByKhCode, MINUTES_PER_JP } from "@/data/masterModules";
import { useShortCourses } from "@/lib/shortCourses";
import { AccessNotificationModal } from "@/components/baruna/knowledge/AccessNotificationModal";
import { ProfileAvatar } from "@/components/baruna/ProfileAvatar";
import { KH_SIDEBAR_META, knowledgeHubSidebarSections } from "@/data/khNav";
import { ResourceCard, DemoDataBadge, AccessBadge } from "@/components/baruna/knowledge/ResourceCard";
import { toggleSaved, useIsSaved, shareResource } from "@/lib/khSaved";
import { courseImages } from "@/data/pages";
import { getPublishedModuleDetail } from "@/lib/learning/learning.functions";
import {
  getPublishedLearningModules,
  getKnowledgeHubOverview,
  getKnowledgeResourceDownload,
  recordKnowledgeResourceMetric,
} from "@/lib/knowledge-hub/knowledge-hub.functions";
import { getVideoEmbedUrl, isDirectMediaUrl } from "@/lib/knowledge-hub/video-utils";
import { buildLiveHits } from "@/lib/search/search-index";
import { fallbackHit, findHitFor, relatedHits } from "@/lib/search/related";
import { RelatedContent } from "@/components/baruna/search/RelatedContent";

export const Route = createFileRoute("/knowledge-hub_/resource/$id")({
  staleTime: 0,
  gcTime: 0,
  loader: async ({ params }) => {
    let sidebarCounts: Partial<Record<string, number>> | undefined;
    let dbResources: any[] = [];
    try {
      const overview = await getKnowledgeHubOverview();
      sidebarCounts = overview.counts;
      dbResources = overview.resources ?? [];
      const match = overview.resources.find((item) => item.id === params.id);
      if (match) return { resource: match, sidebarCounts, dbResources };
    } catch (err) {
      console.warn("Failed to find resource in knowledge hub overview:", err);
    }

    try {
      const canonicalResource = (await getPublishedLearningModules()).find((item) => item.id === params.id);
      if (canonicalResource) return { resource: canonicalResource, sidebarCounts, dbResources };

      const pubMod = await getPublishedModuleDetail({ data: { moduleId: params.id } });
      if (pubMod) {
        const coverDoc = pubMod.documents.find(
          (d) =>
            d.type.toLowerCase().includes("cover") ||
            d.fileType?.includes("image") ||
            d.name.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/),
        );

        const resource: any = {
          id: pubMod.id,
          type: "learning-modules",
          typeLabel: "Learning Module",
          title: pubMod.title,
          coverImage: coverDoc?.downloadUrl || courseImages[0],
          category: "fisheries-management",
          summary: pubMod.summary || "Approved BARUNA learning module connected to Self-Paced Courses.",
          abstract: pubMod.summary || "Approved BARUNA learning module.",
          author: pubMod.trainer.name || "BARUNA Trainer",
          contributor: "BARUNA Academy",
          organization: pubMod.trainer.institution || "BARUNA Network",
          year: new Date(pubMod.publishedAt).getFullYear() || 2026,
          language: pubMod.language || "English",
          country: "Indonesia",
          keywords: ["Learning Module", "Self-Paced", pubMod.title.toLowerCase()],
          access: "Completion Required",
          status: "Published",
          fileType: "Module Package",
          pages: (pubMod.hours || 2) * 12,
          version: "1.0",
          moduleCode: `BARUNA-MOD-${pubMod.id.slice(0, 8).toUpperCase()}`,
          shortCourseCode: pubMod.id,
          expertId: "",
          relatedExpert: pubMod.trainer.slug
            ? {
                slug: pubMod.trainer.slug,
                name: pubMod.trainer.name,
                title: pubMod.trainer.headline || "Verified BARUNA Expert",
                avatarUrl: pubMod.trainer.avatarUrl,
              }
            : null,
          metrics: { views: 1, uniqueViewers: 1, downloads: 0, saves: 0, shares: 0 },
          citation: `${pubMod.trainer.name || "BARUNA Trainer"} (${new Date(pubMod.publishedAt).getFullYear() || 2026}). ${pubMod.title}. BARUNA Knowledge Hub.`,
          createdAt: pubMod.publishedAt,
          updatedAt: pubMod.publishedAt,
        };

        return { resource, sidebarCounts, dbResources };
      }
    } catch (err) {
      console.warn("Failed to load module detail from database:", err);
    }

    const demoResource = getResourceById(params.id);
    if (demoResource) return { resource: demoResource, sidebarCounts, dbResources };

    throw notFound();
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: "Resource not found — BARUNA" }, { name: "robots", content: "noindex" }] };
    }
    const r = loaderData.resource;
    return {
      meta: [
        { title: `${r.title} — ${r.typeLabel} — BARUNA` },
        { name: "description", content: r.summary },
        { property: "og:title", content: r.title },
        { property: "og:description", content: r.summary },
      ],
      links: [{ rel: "canonical", href: `/knowledge-hub/resource/${r.id}` }],
    };
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-2xl p-10 text-center">
      <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
      <h1 className="mt-3 font-display text-2xl font-bold text-navy">Resource not found</h1>
      <Link to="/knowledge-hub/$type" params={{ type: "library" }} className="mt-4 inline-flex rounded-xl bg-marine px-4 py-2 text-sm font-semibold text-marine-foreground">Browse the Resource Library</Link>
    </div>
  ),
  errorComponent: ({ error }: { error: any }) => (
    <div className="mx-auto max-w-2xl p-10 text-center">
      <h1 className="font-display text-2xl font-bold text-navy">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted-foreground">{error?.message || String(error)}</p>
    </div>
  ),
  component: ResourceDetailPage,
});

// Claim one view per resource per browser tab. The server remains authoritative
// for the atomic counter; sessionStorage only suppresses refresh inflation.
const VIEW_KEY = "baruna:kh-viewed";
function markViewed(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const set = new Set<string>(JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? "[]") as string[]);
    if (!set.has(id)) {
      set.add(id);
      sessionStorage.setItem(VIEW_KEY, JSON.stringify([...set]));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function formatMetadataDate(dateStr?: string, fallbackYear?: number): string {
  if (!dateStr) return fallbackYear ? String(fallbackYear) : "—";
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return dateStr;
  return new Date(parsed).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function ResourceDetailPage() {
  const { resource: r, sidebarCounts, dbResources } = Route.useLoaderData();
  const saved = useIsSaved(r.id);
  const isUuidResource = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.id);
  const metricFn = useServerFn(recordKnowledgeResourceMetric);

  const [liveMetrics, setLiveMetrics] = useState(() => ({
    views: Math.max(1, Number(r.metrics?.views ?? 0)),
    uniqueViewers: Math.max(1, Number(r.metrics?.uniqueViewers ?? 0)),
    downloads: Number(r.metrics?.downloads ?? 0),
    saves: Number(r.metrics?.saves ?? 0),
    shares: Number(r.metrics?.shares ?? 0),
  }));

  useEffect(() => {
    setLiveMetrics({
      views: Math.max(1, Number(r.metrics?.views ?? 0)),
      uniqueViewers: Math.max(1, Number(r.metrics?.uniqueViewers ?? 0)),
      downloads: Number(r.metrics?.downloads ?? 0),
      saves: Number(r.metrics?.saves ?? 0),
      shares: Number(r.metrics?.shares ?? 0),
    });

    const isFirstInSession = markViewed(r.id);
    if (isUuidResource) {
      void metricFn({
        data: { resourceId: r.id, action: "view", isUniqueView: isFirstInSession },
      })
        .then((updated) => {
          if (updated) {
            setLiveMetrics((prev) => ({
              ...prev,
              views: Math.max(prev.views, updated.views),
              uniqueViewers: Math.max(prev.uniqueViewers, updated.uniqueViewers),
              downloads: Math.max(prev.downloads, updated.downloads),
              saves: Math.max(prev.saves, updated.saves),
              shares: Math.max(prev.shares, updated.shares),
            }));
          }
        })
        .catch(() => {});
    } else if (isFirstInSession) {
      setLiveMetrics((prev) => ({
        ...prev,
        views: prev.views + 1,
        uniqueViewers: prev.uniqueViewers + 1,
      }));
    }
  }, [r.id]);

  const effectiveSaves = saved ? Math.max(1, liveMetrics.saves) : liveMetrics.saves;

  const handleToggleSave = () => {
    const nextSaved = toggleSaved(r.id);
    setLiveMetrics((prev) => ({
      ...prev,
      saves: nextSaved ? prev.saves + 1 : Math.max(0, prev.saves - 1),
    }));
    toast.success(
      nextSaved
        ? "Materi disimpan ke halaman Saved Items (/saved)."
        : "Materi dihapus dari halaman Saved Items.",
    );
    if (isUuidResource) {
      void metricFn({
        data: { resourceId: r.id, action: nextSaved ? "save" : "unsave" },
      })
        .then((updated) => {
          if (updated) {
            setLiveMetrics((prev) => ({ ...prev, saves: updated.saves }));
          }
        })
        .catch(() => {});
    }
  };

  const handleShare = async () => {
    await shareResource(r.title, `/knowledge-hub/resource/${r.id}`);
    setLiveMetrics((prev) => ({ ...prev, shares: prev.shares + 1 }));
    toast.success("Tautan materi berhasil disalin untuk dibagikan.");
    if (isUuidResource) {
      void metricFn({ data: { resourceId: r.id, action: "share" } }).catch(() => {});
    }
  };

  const demoExpert = DEMO_EXPERTS.find((e) => e.id === r.expertId);
  const expert = r.relatedExpert ?? (demoExpert
    ? {
        slug: demoExpert.slug,
        name: demoExpert.fullName,
        title: demoExpert.title,
        avatarUrl: null,
      }
    : null);
  const category = DEMO_CATEGORIES.find((c) => c.slug === r.category);
  const module = r.moduleCode ? DEMO_MODULES.find((m) => m.code === r.moduleCode) : undefined;
  const course = r.shortCourseCode ? DEMO_SHORT_COURSES.find((c) => c.code === r.shortCourseCode) : undefined;
  // Fisheries master module lookup (13 modules): resolve by KH code OR SC code.
  const masterModule =
    (r.moduleCode && masterByKhCode[r.moduleCode]) ||
    (r.shortCourseCode && masterByCode[r.shortCourseCode]) ||
    undefined;
  const learningId = masterModule?.code || r.shortCourseCode || r.id;
  const { isCompleted, priorLearning } = useShortCourses();
  const scCompleted = masterModule ? isCompleted(masterModule.code) : false;
  const scPrior = masterModule ? priorLearning(masterModule.code) : false;
  const event = r.relatedEventId ? DEMO_EVENTS.find((e) => e.id === r.relatedEventId) : undefined;
  const community = r.relatedCommunitySlug ? DEMO_COMMUNITIES.find((c) => c.slug === r.relatedCommunitySlug) : undefined;
  const partner = r.relatedPartnerSlug ? DEMO_PARTNERS.find((p) => p.slug === r.relatedPartnerSlug) : undefined;
  // Kurikulum 4.2 hari 3 (CATATAN 2ep): most related by shared topics, keywords and title
  // words first, then the same category or type; no unrelated filler.
  const related = useMemo(() => {
    const others = (dbResources ?? []).filter((item: any) => item.id !== r.id);
    if (others.length === 0) return relatedResources(r, 4);
    const hits = buildLiveHits({ knowledge: dbResources, modules: [], offerings: [], experts: [] },
      { selfPaced: "Self-Paced Course", course: "Training Programme", expert: "Expert", knowledgeHub: "Knowledge Hub" });
    const ref = { kind: "knowledge" as const, key: r.id };
    const self = findHitFor(hits, ref) ?? fallbackHit(ref, { label: r.title, summary: r.summary, keywords: r.keywords, topics: [r.category] });
    const ranked = relatedHits(hits, self, { categories: ["knowledge-hub", "courses"], limit: 4, perCategory: 4 })
      .map((x) => others.find((o: any) => `kh-${o.id}` === x.hit.id))
      .filter(Boolean);
    const sameCatOrType = others.filter((item: any) => !ranked.includes(item) && (item.category === r.category || item.type === r.type));
    return [...ranked, ...sameCatOrType].slice(0, 4);
  }, [dbResources, r]);

  const isDemo = r.id.startsWith("pub-") || r.id.startsWith("lm-") || r.id.startsWith("bp-") || r.id.startsWith("vid-") || r.id.startsWith("pb-") || r.id.startsWith("info-") || r.id.startsWith("cs-") || r.id.startsWith("tk-") || r.id.startsWith("res-");
  const cover = r.coverImage || courseImages[(r.id.charCodeAt(r.id.length - 1)) % courseImages.length];
  const downloadFn = useServerFn(getKnowledgeResourceDownload);
  const [downloading, setDownloading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [inlineMedia, setInlineMedia] = useState<{ url: string; kind: "embed" | "video" | "audio" } | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [citationCopied, setCitationCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");

  useEffect(() => {
    setIsPlaying(false);
    setInlineMedia(null);
    setShowTranscript(false);
    setCitationCopied(false);
    setReportOpen(false);
    setReportReason("");
  }, [r.id]);

  const handlePlayMedia = async () => {
    const embedUrl = getVideoEmbedUrl(r.externalUrl, true);
    if (embedUrl) {
      setInlineMedia({ url: embedUrl, kind: "embed" });
      setIsPlaying(true);
      return;
    }

    const directKind = isDirectMediaUrl(r.externalUrl);
    if (directKind && r.externalUrl) {
      setInlineMedia({ url: r.externalUrl, kind: directKind });
      setIsPlaying(true);
      return;
    }

    if (!isUuidResource) {
      if (r.externalUrl) {
        window.open(r.externalUrl, "_blank", "noopener,noreferrer");
        return;
      }
      toast.info("Ini adalah video percontohan (demo). Untuk video asli yang diunggah atau ditautkan ke YouTube/Vimeo, pemutar video tampil langsung di halaman ini.");
      return;
    }

    setLoadingMedia(true);
    try {
      const res = await downloadFn({ data: { resourceId: r.id, inline: true } });
      if (res.downloadUrl) {
        const isAudio =
          res.mimeType?.startsWith("audio/") ||
          isDirectMediaUrl(res.fileName) === "audio" ||
          r.videoKind === "Podcast";
        setInlineMedia({ url: res.downloadUrl, kind: isAudio ? "audio" : "video" });
        setIsPlaying(true);
      } else if (res.externalUrl) {
        const extEmbed = getVideoEmbedUrl(res.externalUrl, true);
        const extDirect = isDirectMediaUrl(res.externalUrl);
        if (extEmbed) {
          setInlineMedia({ url: extEmbed, kind: "embed" });
          setIsPlaying(true);
        } else if (extDirect) {
          setInlineMedia({ url: res.externalUrl, kind: extDirect });
          setIsPlaying(true);
        } else {
          window.open(res.externalUrl, "_blank", "noopener,noreferrer");
          toast.info("Membuka tautan media eksternal...");
        }
      } else {
        toast.error("Tidak ada berkas video/audio atau tautan streaming pada materi ini.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memuat pemutar media.");
    } finally {
      setLoadingMedia(false);
    }
  };

  const handleDownload = async () => {
    if (!isUuidResource) {
      if (r.downloadUrl) {
        window.open(r.downloadUrl, "_blank", "noopener,noreferrer");
        setLiveMetrics((prev) => ({ ...prev, downloads: prev.downloads + 1 }));
        return;
      }
      toast.info("Ini adalah data percontohan (demo resource).");
      return;
    }

    setDownloading(true);
    try {
      const res = await downloadFn({ data: { resourceId: r.id } });
      if (res.downloadCount != null) {
        const nextDownloadCount = res.downloadCount;
        setLiveMetrics((prev) => ({ ...prev, downloads: Math.max(prev.downloads + 1, nextDownloadCount) }));
      }
      if (res.downloadUrl) {
        window.open(res.downloadUrl, "_blank", "noopener,noreferrer");
        if (res.downloadCount == null) {
          setLiveMetrics((prev) => ({ ...prev, downloads: prev.downloads + 1 }));
        }
        toast.success("Membuka tautan berkas dokumen...");
      } else if (res.externalUrl) {
        window.open(res.externalUrl, "_blank", "noopener,noreferrer");
        if (res.downloadCount == null) {
          setLiveMetrics((prev) => ({ ...prev, downloads: prev.downloads + 1 }));
        }
        toast.info("Membuka repositori eksternal materi.");
      } else {
        toast.error("Tidak ada berkas fisik yang dilampirkan pada materi ini.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mengunduh berkas materi.");
    } finally {
      setDownloading(false);
    }
  };

  // Gated-access modal state (shown when a locked module action is clicked).
  const [gateOpen, setGateOpen] = useState(false);
  const gated = r.type === "learning-modules" && !!masterModule && !scCompleted;

  return (
    <PageShell
      sidebar={{ ...KH_SIDEBAR_META, sections: knowledgeHubSidebarSections(r.type, sidebarCounts) }}
      cta={{
        icon: BookOpen,
        title: "Contribute to the Knowledge Hub",
        description: "Verified experts, trainers, and partners may submit resources.",
        button: "Submit a Resource",
        href: "/knowledge-hub/submit-resource",
      }}
    >
      <div className="space-y-6">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
          <Link to="/knowledge-hub" className="hover:text-marine">Knowledge Hub</Link>
          <span className="mx-1.5">/</span>
          <Link to="/knowledge-hub/$type" params={{ type: r.type }} className="hover:text-marine">{r.typeLabel}s</Link>
          <span className="mx-1.5">/</span>
          <span className="font-semibold text-navy">{r.title}</span>
        </nav>

        <Link to="/knowledge-hub/$type" params={{ type: r.type }} className="inline-flex items-center gap-1 text-xs font-semibold text-marine">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to {r.typeLabel}s
        </Link>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
          <div className="space-y-6">
            <Panel className="overflow-hidden p-0">
              {isPlaying && inlineMedia && inlineMedia.kind !== "audio" ? (
                <div className="relative aspect-video w-full bg-slate-950">
                  {inlineMedia.kind === "embed" ? (
                    <iframe
                      src={inlineMedia.url}
                      title={r.title}
                      className="h-full w-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      src={inlineMedia.url}
                      controls
                      autoPlay
                      className="h-full w-full object-contain bg-black"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setIsPlaying(false)}
                    className="absolute top-3 right-3 z-10 inline-flex items-center gap-1 rounded-full bg-navy/85 px-3 py-1.5 text-xs font-semibold text-white shadow-md hover:bg-navy transition"
                  >
                    <X className="h-3.5 w-3.5" /> Tutup Pemutar
                  </button>
                </div>
              ) : (
                <div className="relative h-56 sm:h-72">
                  <img
                    src={cover}
                    alt={r.title}
                    className="h-full w-full object-cover"
                    width={1600}
                    height={720}
                    onError={(e) => {
                      const fallback = courseImages[(r.id.charCodeAt(r.id.length - 1)) % courseImages.length];
                      if (e.currentTarget.src !== fallback) {
                        e.currentTarget.src = fallback;
                      }
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-navy/85 to-transparent" />
                  <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4">
                    <span className="inline-flex rounded-md bg-navy px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-navy-foreground">{r.typeLabel}</span>
                    {isDemo ? (
                      <DemoDataBadge />
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-green-500/15 px-1.5 py-0.5 text-[0.55rem] font-bold uppercase tracking-wider text-green-700">
                        {r.type === "learning-modules" ? "Verified Module" : "Verified Resource"}
                      </span>
                    )}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 text-navy-foreground">
                    <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{r.title}</h1>
                    <p className="mt-1 text-xs text-navy-foreground/80">{r.author} · {r.organization} · {r.year} · {r.language}</p>
                  </div>
                  {r.type === "videos" && !isPlaying && (
                    <button
                      type="button"
                      onClick={() => void handlePlayMedia()}
                      disabled={loadingMedia}
                      className="absolute inset-0 grid place-items-center group cursor-pointer"
                      aria-label="Play video"
                    >
                      <span className="grid h-16 w-16 place-items-center rounded-full bg-accent text-accent-foreground shadow-lg transition-transform group-hover:scale-110">
                        {loadingMedia ? (
                          <Loader2 className="h-7 w-7 animate-spin" />
                        ) : (
                          <Play className="h-7 w-7 fill-current ml-0.5" />
                        )}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {isPlaying && inlineMedia?.kind === "audio" && (
                <div className="flex flex-wrap items-center gap-3 bg-slate-900 px-5 py-3.5 text-white border-t border-slate-800">
                  <Volume2 className="h-5 w-5 text-accent shrink-0" />
                  <span className="text-xs font-semibold truncate max-w-xs">{r.title}</span>
                  <audio src={inlineMedia.url} controls autoPlay className="h-9 flex-1 min-w-[220px]" />
                  <button
                    type="button"
                    onClick={() => setIsPlaying(false)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Tutup Pemutar Audio"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
                <AccessBadge level={r.access} />
                {category && (
                  <Link to="/academy/category/$slug" params={{ slug: category.slug }} className="inline-flex rounded-md bg-muted px-2 py-1 text-[0.7rem] font-semibold text-navy hover:bg-marine/10">
                    {category.name}
                  </Link>
                )}
                <span className="ml-auto flex flex-wrap gap-2">
                  <button
                    onClick={handleToggleSave}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${saved ? "border-marine bg-marine text-marine-foreground" : "border-border text-marine hover:border-marine"}`}
                  >
                    <Bookmark className={`h-3.5 w-3.5 ${saved ? "fill-current" : ""}`} /> {saved ? "Saved" : "Save"}
                  </button>
                  <button
                    onClick={() => void handleShare()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-marine hover:border-marine"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                  {r.type === "learning-modules" ? (
                    <Link
                      to="/academy/self-paced/$code"
                      params={{ code: learningId }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-3 py-2 text-xs font-semibold text-marine-foreground"
                    >
                      <GraduationCap className="h-3.5 w-3.5" />
                      Buka Program di Academy
                    </Link>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {r.type === "videos" && (
                        <button
                          type="button"
                          onClick={() => void handlePlayMedia()}
                          disabled={loadingMedia}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-foreground transition-colors hover:opacity-90 disabled:opacity-50"
                        >
                          {loadingMedia ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5 fill-current" />
                          )}
                          {isPlaying ? "Putar Ulang" : r.videoKind === "Podcast" ? "Dengarkan Podcast" : "Tonton Video"}
                        </button>
                      )}
                      {r.externalUrl && (
                        <a
                          href={r.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-marine hover:border-marine hover:bg-marine/5 transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Repositori Eksternal
                        </a>
                      )}
                      <button
                        onClick={() => void handleDownload()}
                        disabled={downloading}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-3 py-2 text-xs font-semibold text-marine-foreground transition-colors hover:bg-navy disabled:opacity-50"
                      >
                        {downloading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Download
                      </button>
                    </div>
                  )}
                </span>
              </div>
            </Panel>

            <Panel>
              <h2 className="font-display text-base font-bold text-navy">Abstract</h2>
              <p className="mt-2 text-sm leading-relaxed text-foreground/85">{r.abstract}</p>
              {r.summary && r.summary !== r.abstract && (
                <p className="mt-3 text-sm leading-relaxed text-foreground/85">{r.summary}</p>
              )}
            </Panel>

            {r.type === "learning-modules" && masterModule && (
              <Panel>
                {scPrior && (
                  <div className="mb-3 rounded-xl border border-green-600/40 bg-green-600/10 p-3 text-xs font-semibold text-green-800">
                    Prior Learning Recognised — you completed this module inside the Full Training Program.
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-navy px-2 py-1 text-[0.65rem] font-bold text-navy-foreground">{masterModule.khCode}</span>
                  <span className="rounded-md bg-marine/10 px-2 py-1 text-[0.65rem] font-semibold text-marine">{masterModule.subCategory}</span>
                  <span className="rounded-md bg-muted px-2 py-1 text-[0.65rem] font-semibold text-navy">{masterModule.level}</span>
                  <span className="rounded-md bg-muted px-2 py-1 text-[0.65rem] font-semibold text-navy">{masterModule.language}</span>
                </div>
                <h2 className="mt-3 font-display text-base font-bold text-navy">Learning Objectives</h2>
                <ul className="mt-2 space-y-1 text-sm text-foreground/85">
                  {masterModule.objectives.map((o: string, i: number) => (
                    <li key={i} className="flex gap-2"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-marine" />{o}</li>
                  ))}
                </ul>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat label="Instructional Hours" value={`${masterModule.hours}h`} />
                  <Stat label="Jam Pelajaran" value={`${masterModule.jp} JP`} icon={Clock} />
                  <Stat label="Self-Paced Course" value={masterModule.code} />
                  <Stat label="Version" value={masterModule.version} />
                </div>
                <div className="mt-4 rounded-xl border border-marine/30 bg-marine/5 p-3 text-xs text-navy">
                  <p className="font-semibold">Also part of the Full Training Program</p>
                  <p className="mt-1 text-foreground/80">
                    This module is included in the <strong>International Training on Fisheries for African Countries</strong>
                    {masterModule.pathways.length > 0 && (
                      <> · Pathway: {masterModule.pathways.join(", ")}</>
                    )}
                    <> · 1 JP = {MINUTES_PER_JP} minutes</>
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => (gated ? setGateOpen(true) : undefined)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-marine/40 bg-card px-3 py-2 text-xs font-semibold text-marine hover:border-marine"
                  >
                    <BookOpen className="h-3.5 w-3.5" /> Open Learning Materials
                  </button>
                  <button
                    onClick={() => (gated ? setGateOpen(true) : void handleDownload())}
                    disabled={downloading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-marine/40 bg-card px-3 py-2 text-xs font-semibold text-marine hover:border-marine"
                  >
                    {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    Download Module
                  </button>
                  <button
                    onClick={() => (gated ? setGateOpen(true) : undefined)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-marine/40 bg-card px-3 py-2 text-xs font-semibold text-marine hover:border-marine"
                  >
                    <FileText className="h-3.5 w-3.5" /> Take Assessment
                  </button>
                </div>
              </Panel>
            )}

            {r.type === "learning-modules" && !masterModule && module && (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Learning Outcomes</h2>
                <ul className="mt-2 space-y-1 text-sm text-foreground/85">
                  {module.learningOutcomes.map((o, i) => (
                    <li key={i} className="flex gap-2"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-marine" />{o}</li>
                  ))}
                </ul>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat label="Instructional Hours" value={`${module.instructionalHours}h`} />
                  <Stat label="Version" value={module.version} />
                  <Stat label="Enrollments" value={course ? course.enrollments.toLocaleString() : "—"} />
                  <Stat label="Completion" value={course ? `${course.completionRatePct}%` : "—"} />
                </div>
              </Panel>
            )}

            {r.type === "best-practices" && r.practiceStructure && Object.values(r.practiceStructure).some((v) => typeof v === "string" && v.trim()) ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Practice Structure</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {r.practiceStructure.challenge && <Field term="Challenge" desc={r.practiceStructure.challenge} />}
                  {r.practiceStructure.context && <Field term="Context" desc={r.practiceStructure.context} />}
                  {r.practiceStructure.intervention && <Field term="Intervention" desc={r.practiceStructure.intervention} />}
                  {r.practiceStructure.steps && <Field term="Steps" desc={r.practiceStructure.steps} />}
                  {r.practiceStructure.stakeholders && <Field term="Stakeholders" desc={r.practiceStructure.stakeholders} />}
                  {r.practiceStructure.results && <Field term="Results" desc={r.practiceStructure.results} />}
                  {r.practiceStructure.lessons && <Field term="Lessons" desc={r.practiceStructure.lessons} />}
                  {r.practiceStructure.replication && <Field term="Replication" desc={r.practiceStructure.replication} />}
                </dl>
              </Panel>
            ) : r.type === "best-practices" && isDemo ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Practice Structure</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field term="Challenge" desc={BEST_PRACTICE_STRUCTURE.challenge} />
                  <Field term="Context" desc={BEST_PRACTICE_STRUCTURE.context} />
                  <Field term="Intervention" desc={BEST_PRACTICE_STRUCTURE.intervention} />
                  <Field term="Steps" desc={BEST_PRACTICE_STRUCTURE.steps.join(" → ")} />
                  <Field term="Stakeholders" desc={BEST_PRACTICE_STRUCTURE.stakeholders.join(", ")} />
                  <Field term="Results" desc={BEST_PRACTICE_STRUCTURE.results} />
                  <Field term="Lessons" desc={BEST_PRACTICE_STRUCTURE.lessons} />
                  <Field term="Replication" desc={BEST_PRACTICE_STRUCTURE.replication} />
                </dl>
              </Panel>
            ) : null}

            {r.type === "case-studies" &&
            r.caseStudyStructure &&
            Object.values(r.caseStudyStructure).some((v) => typeof v === "string" && v.trim()) ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Case Study</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {r.caseStudyStructure.background && <Field term="Background" desc={r.caseStudyStructure.background} />}
                  {r.caseStudyStructure.problem && <Field term="Problem" desc={r.caseStudyStructure.problem} />}
                  {r.caseStudyStructure.intervention && <Field term="Intervention" desc={r.caseStudyStructure.intervention} />}
                  {r.caseStudyStructure.process && <Field term="Process" desc={r.caseStudyStructure.process} />}
                  {r.caseStudyStructure.results && <Field term="Results" desc={r.caseStudyStructure.results} />}
                  {r.caseStudyStructure.challenges && <Field term="Challenges" desc={r.caseStudyStructure.challenges} />}
                  {r.caseStudyStructure.lessons && <Field term="Lessons" desc={r.caseStudyStructure.lessons} />}
                  {r.caseStudyStructure.recommendations && <Field term="Recommendations" desc={r.caseStudyStructure.recommendations} />}
                </dl>
              </Panel>
            ) : r.type === "case-studies" && isDemo ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Case Study</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field term="Background" desc={CASE_STUDY_STRUCTURE.background} />
                  <Field term="Problem" desc={CASE_STUDY_STRUCTURE.problem} />
                  <Field term="Intervention" desc={CASE_STUDY_STRUCTURE.intervention} />
                  <Field term="Process" desc={CASE_STUDY_STRUCTURE.process.join(" → ")} />
                  <Field term="Results" desc={CASE_STUDY_STRUCTURE.results} />
                  <Field term="Challenges" desc={CASE_STUDY_STRUCTURE.challenges.join(", ")} />
                  <Field term="Lessons" desc={CASE_STUDY_STRUCTURE.lessons} />
                  <Field term="Recommendations" desc={CASE_STUDY_STRUCTURE.recommendations} />
                </dl>
              </Panel>
            ) : null}

            {r.type === "toolkits" &&
            r.toolkitStructure &&
            Object.values(r.toolkitStructure).some((v) => typeof v === "string" && v.trim()) ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Toolkit &amp; Included Tools</h2>
                {r.toolkitStructure.includedTools && (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {String(r.toolkitStructure.includedTools)
                      .split(/\r?\n|,|•/)
                      .map((s: string) => s.trim())
                      .filter(Boolean)
                      .map((t: string, idx: number) => (
                        <div key={idx} className="flex items-center gap-2 rounded-lg border border-border p-2.5 text-sm">
                          <Layers className="h-4 w-4 shrink-0 text-marine" /> {t}
                        </div>
                      ))}
                  </div>
                )}
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {r.toolkitStructure.targetUsers && <Field term="Target Users" desc={r.toolkitStructure.targetUsers} />}
                  {r.toolkitStructure.prerequisites && <Field term="Prerequisites & Software" desc={r.toolkitStructure.prerequisites} />}
                  {r.toolkitStructure.usageSteps && <Field term="Usage Guide" desc={r.toolkitStructure.usageSteps} />}
                </dl>
              </Panel>
            ) : r.type === "toolkits" && isDemo ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Included Tools</h2>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {TOOLKIT_TOOLS.map((t) => (
                    <div key={t} className="flex items-center gap-2 rounded-lg border border-border p-2.5 text-sm">
                      <Layers className="h-4 w-4 text-marine" /> {t}
                    </div>
                  ))}
                </div>
              </Panel>
            ) : null}

            {r.type === "policy-briefs" &&
            r.policyBriefStructure &&
            Object.values(r.policyBriefStructure).some((v) => typeof v === "string" && v.trim()) ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Policy Brief</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {r.policyBriefStructure.policyIssue && <Field term="Policy Issue" desc={r.policyBriefStructure.policyIssue} />}
                  {r.policyBriefStructure.keyFindings && <Field term="Key Findings" desc={r.policyBriefStructure.keyFindings} />}
                  {r.policyBriefStructure.recommendedActions && (
                    <Field term="Recommended Actions" desc={r.policyBriefStructure.recommendedActions} />
                  )}
                  {r.policyBriefStructure.intendedAudience && (
                    <Field term="Intended Audience" desc={r.policyBriefStructure.intendedAudience} />
                  )}
                </dl>
              </Panel>
            ) : r.type === "policy-briefs" && isDemo ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Policy Brief</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field term="Policy Issue" desc={`Advancing ${category?.name.toLowerCase()} practice across the region.`} />
                  <Field term="Key Findings" desc="Practitioner surveys highlight recurring capacity gaps addressed by BARUNA training." />
                  <Field term="Recommended Actions" desc="Fund national trainer cohorts and mainstream BARUNA modules into partner curricula." />
                  <Field term="Intended Audience" desc="Ministry staff, donor partners, and civil-society leaders." />
                </dl>
              </Panel>
            ) : null}

            {r.type === "infographics" &&
            r.infographicStructure &&
            Object.values(r.infographicStructure).some((v) => typeof v === "string" && v.trim()) ? (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Infographic &amp; Visual Summary</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {r.infographicStructure.keyTakeaways && <Field term="Key Takeaways" desc={r.infographicStructure.keyTakeaways} />}
                  {r.infographicStructure.dataSource && <Field term="Data Source" desc={r.infographicStructure.dataSource} />}
                  {r.infographicStructure.targetAudience && <Field term="Target Audience" desc={r.infographicStructure.targetAudience} />}
                  {r.infographicStructure.visualFormat && <Field term="Visual Format" desc={r.infographicStructure.visualFormat} />}
                </dl>
              </Panel>
            ) : null}

            {r.type === "videos" && (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Video Details</h2>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat label="Duration" value={r.duration || "—"} />
                  <Stat label="Type" value={r.videoKind || "Video"} />
                  <Stat label="Speaker" value={r.speaker || r.author || "—"} />
                  <Stat label="Language" value={r.language} />
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTranscript((prev) => !prev)}
                    className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-marine hover:border-marine transition-colors"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {showTranscript ? "Hide Transcript / Notes" : "View Transcript / Notes"}
                  </button>
                </div>
                {showTranscript && (
                  <div className="mt-3 rounded-xl border border-border bg-muted/40 p-4 text-xs leading-relaxed text-foreground/85 whitespace-pre-line">
                    <p className="font-bold text-navy mb-1.5">
                      Ringkasan & Catatan Materi ({r.videoKind || "Video"} — {r.speaker || r.author})
                    </p>
                    {r.abstract || r.summary || "Tidak ada catatan transkrip tambahan untuk materi video ini."}
                  </div>
                )}
              </Panel>
            )}

            {related.length > 0 && (
              <Panel>
                <h2 className="font-display text-base font-bold text-navy">Related Resources</h2>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {related.map((rr: any, i: number) => <ResourceCard key={rr.id} r={rr} index={i} />)}
                </div>
              </Panel>
            )}

            {/* Programmes, modules and experts on the same subject (CATATAN 2ep). */}
            <RelatedContent
              target={{ kind: "knowledge", key: r.id }}
              fallback={{ label: r.title, summary: r.summary, keywords: r.keywords, topics: [r.category] }}
              categories={["courses", "experts"]}
              excludeRefs={expert ? [{ kind: "expert", key: expert.slug }] : undefined}
              title={{ id: "Program, modul, dan expert terkait", en: "Related programmes, modules and experts" }}
            />
          </div>

          <aside className="space-y-5">
            {expert && (
              <Panel>
                <h3 className="font-display text-sm font-bold text-navy">Related Expert</h3>
                <Link to="/experts/$slug" params={{ slug: expert.slug }} className="mt-2 flex items-center gap-3 rounded-lg p-1 hover:bg-muted">
                  <ProfileAvatar name={expert.name} url={expert.avatarUrl ?? null} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy">{expert.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{expert.title}</p>
                  </div>
                  <ArrowRight className="ml-auto h-4 w-4 text-marine" />
                </Link>
              </Panel>
            )}

            <Panel>
              <h3 className="font-display text-sm font-bold text-navy">Connected Learning</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {masterModule ? (
                  <RelLink to="/academy/self-paced/$code" params={{ code: masterModule.code }} icon={GraduationCap}
                    title="Related Self-Paced Course" subtitle={`${masterModule.code} · ${masterModule.shortCourseTitle}`} />
                ) : course && (
                  <RelLink to="/academy/self-paced/$code" params={{ code: course.code }} icon={GraduationCap}
                    title="Related Self-Paced Course" subtitle={course.title} />
                )}
                {!masterModule && !course && r.type === "learning-modules" && (
                  <RelLink to="/academy/self-paced/$code" params={{ code: learningId }} icon={GraduationCap}
                    title="Related Self-Paced Course" subtitle={r.title} />
                )}
                {!masterModule && module && (
                  <RelLink to="/academy/self-paced/$code" params={{ code: module.code }} icon={Award}
                    title="Master Module" subtitle={`${module.code} · ${module.title}`} />
                )}
                {r.trainingProgram && (
                  <RelLink to="/academy/training/$slug" params={{ slug: "international-training-fisheries-african-countries" }} icon={Users}
                    title="Training Program" subtitle={r.trainingProgram} />
                )}
                {event && (
                  <RelLink to="/events/$slug" params={{ slug: event.slug }} icon={CalendarDays}
                    title="Related Event" subtitle={event.title} />
                )}
                {community && (
                  <RelLink to="/community" icon={MessagesSquare} title="Community of Practice" subtitle={community.name} />
                )}
                {partner && (
                  <RelLink to="/partnership" icon={Building2} title="Partner" subtitle={partner.name} />
                )}
                {r.relatedArchive && (
                  <RelLink to="/academy/archive" icon={FileText} title="Training Archive" subtitle={r.relatedArchive} />
                )}
                {!masterModule && !course && !module && !r.trainingProgram && !event && !community && !partner && !r.relatedArchive && (
                  <>
                    {category && (
                      <RelLink
                        to="/knowledge-hub/category/$slug"
                        params={{ slug: category.slug }}
                        icon={Layers}
                        title="Thematic Category"
                        subtitle={category.name}
                      />
                    )}
                    <RelLink
                      to="/knowledge-hub/$type"
                      params={{ type: r.type }}
                      icon={BookOpen}
                      title={`${r.typeLabel}s Collection`}
                      subtitle={`Browse all ${r.typeLabel.toLowerCase()}s`}
                    />
                    <RelLink
                      to="/academy/self-paced"
                      icon={GraduationCap}
                      title="BARUNA Academy"
                      subtitle="Explore Self-Paced Courses"
                    />
                  </>
                )}
              </ul>
            </Panel>

            <Panel>
              <h3 className="font-display text-sm font-bold text-navy">Resource Analytics</h3>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Stat label="Views" value={liveMetrics.views.toLocaleString()} icon={Eye} />
                <Stat label="Unique" value={liveMetrics.uniqueViewers.toLocaleString()} icon={Users} />
                <Stat label="Downloads" value={liveMetrics.downloads.toLocaleString()} icon={Download} />
                <Stat label="Saves" value={effectiveSaves.toLocaleString()} icon={Bookmark} />
              </div>
              <Link to="/analytics" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-marine">
                Open Analytics <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Panel>

            <Panel>
              <h3 className="font-display text-sm font-bold text-navy">File & Metadata</h3>
              <dl className="mt-3 space-y-1.5 text-xs text-foreground/80">
                <MetaRow k="File type" v={r.fileType} />
                {r.fileSize && <MetaRow k="File size" v={r.fileSize} />}
                {r.pages && <MetaRow k="Pages" v={String(r.pages)} />}
                {r.duration && <MetaRow k="Duration" v={r.duration} />}
                <MetaRow k="Version" v={r.version} />
                <MetaRow k="Country" v={r.country} />
                <MetaRow k="Updated" v={formatMetadataDate(r.updatedAt, r.year)} />
              </dl>
            </Panel>

            <Panel>
              <h3 className="font-display text-sm font-bold text-navy">Keywords</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {r.keywords.map((k: string) => (
                  <span key={k} className="inline-flex rounded-full bg-marine/10 px-2 py-0.5 text-[0.65rem] font-semibold text-marine">{k}</span>
                ))}
              </div>
            </Panel>

            <Panel>
              <h3 className="font-display text-sm font-bold text-navy">Citation</h3>
              <p className="mt-2 text-xs text-foreground/80">{r.citation}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void copyText(r.citation)
                      .then(() => {
                        setCitationCopied(true);
                        toast.success("Sitasi berhasil disalin ke clipboard.");
                      })
                      .catch(() => toast.error("Gagal menyalin sitasi. Pilih teksnya lalu salin manual."));
                    setTimeout(() => setCitationCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[0.7rem] font-semibold text-marine hover:border-marine"
                >
                  {citationCopied ? (
                    <>
                      <Check className="h-3 w-3" /> Copied!
                    </>
                  ) : (
                    "Copy citation"
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[0.7rem] font-semibold text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                >
                  Report an issue
                </button>
              </div>
              {reportOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!reportReason.trim()) {
                      toast.error("Mohon tuliskan keterangan kendala pada materi ini.");
                      return;
                    }
                    toast.success("Terima kasih! Laporan kendala materi telah dikirim ke tim kurasi BARUNA.");
                    setReportReason("");
                    setReportOpen(false);
                  }}
                  className="mt-3 space-y-2 rounded-xl border border-border bg-secondary/20 p-3"
                >
                  <label className="block text-[0.7rem] font-semibold text-navy">
                    Describe the issue (broken file, typo, or metadata):
                  </label>
                  <textarea
                    rows={2}
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    placeholder="Contoh: Berkas PDF tidak dapat dibuka atau nama penulis kurang tepat..."
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-marine focus:outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReportOpen(false)}
                      className="rounded-lg px-2.5 py-1 text-[0.7rem] font-semibold text-muted-foreground hover:bg-muted"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-marine px-2.5 py-1 text-[0.7rem] font-semibold text-marine-foreground hover:bg-navy"
                    >
                      Submit Report
                    </button>
                  </div>
                </form>
              )}
            </Panel>
          </aside>
        </div>
      </div>
      <AccessNotificationModal
        open={gateOpen}
        onClose={() => setGateOpen(false)}
        master={masterModule}
        moduleTitle={r.title}
        learningId={learningId}
        trainingProgram={r.trainingProgram}
      />
    </PageShell>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="rounded-lg border border-border p-2 text-center">
      {Icon && <Icon className="mx-auto h-4 w-4 text-marine" />}
      <p className="mt-1 font-display text-sm font-extrabold text-navy">{value}</p>
      <p className="text-[0.65rem] text-muted-foreground">{label}</p>
    </div>
  );
}
function Field({ term, desc }: { term: string; desc: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <dt className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">{term}</dt>
      <dd className="mt-1 text-sm text-foreground/85">{desc}</dd>
    </div>
  );
}
function MetaRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-medium text-navy">{v}</dd>
    </div>
  );
}
type RelLinkProps = {
  to: string;
  params?: Record<string, string>;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
};
function RelLink({ to, params, icon: Icon, title, subtitle }: RelLinkProps) {
  const el = (
    <>
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-marine/10 text-marine">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">{title}</span>
        <span className="block truncate text-sm font-semibold text-navy">{subtitle}</span>
      </span>
      <ArrowRight className="h-4 w-4 text-marine" />
    </>
  );
  return (
    <li>
      <Link to={to as string} params={params as never} className="flex items-center gap-2 rounded-lg border border-border p-2 transition-colors hover:border-marine/40 hover:bg-muted">
        {el}
      </Link>
    </li>
  );
}

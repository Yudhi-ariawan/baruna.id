// The live catalog of site search (Knowledge Hub, self-paced modules, Course Offerings,
// experts) as search entries. Shared by /search and "Konten terkait" on detail pages
// (kurikulum 4.2 hari 3, CATATAN 2ep): same query keys, so a page visited after another
// reuses the cached lists instead of asking Supabase again.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getKnowledgeHubOverview } from "@/lib/knowledge-hub/knowledge-hub.functions";
import { getPublishedModulesCatalog } from "@/lib/learning/learning.functions";
import { listCatalogOfferings } from "@/lib/academy/catalog.functions";
import { listPublicExperts } from "@/lib/experts/directory.functions";
import { useLanguage } from "@/lib/i18n";
import { buildLiveHits, type SearchHit } from "./search-index";

/** Published reference lists change rarely; one minute fresh, kept five minutes. */
export const LIVE_CATALOG_CACHE = { staleTime: 60_000, gcTime: 5 * 60_000 };
export const LIVE_CATALOG_KEYS = {
  knowledge: ["global-search", "knowledge-hub"],
  modules: ["global-search", "published-modules"],
  offerings: ["global-search", "course-offerings"],
  experts: ["global-search", "public-experts"],
} as const;

export function useLiveCatalog(): { hits: SearchHit[]; isLoading: boolean; isError: boolean } {
  const { t, isId } = useLanguage();
  const khFn = useServerFn(getKnowledgeHubOverview);
  const modFn = useServerFn(getPublishedModulesCatalog);
  const offFn = useServerFn(listCatalogOfferings);
  const expFn = useServerFn(listPublicExperts);
  const kh = useQuery({ queryKey: LIVE_CATALOG_KEYS.knowledge, queryFn: () => khFn(), ...LIVE_CATALOG_CACHE });
  const mods = useQuery({ queryKey: LIVE_CATALOG_KEYS.modules, queryFn: () => modFn(), ...LIVE_CATALOG_CACHE });
  const offs = useQuery({ queryKey: LIVE_CATALOG_KEYS.offerings, queryFn: () => offFn(), ...LIVE_CATALOG_CACHE });
  const exps = useQuery({ queryKey: LIVE_CATALOG_KEYS.experts, queryFn: () => expFn(), ...LIVE_CATALOG_CACHE });

  const hits = useMemo(
    () =>
      buildLiveHits(
        { modules: mods.data ?? [], knowledge: kh.data?.resources ?? [], offerings: offs.data ?? [], experts: exps.data ?? [] },
        {
          selfPaced: t("sidebar.selfPacedCourse"), course: isId ? "Program Pelatihan" : "Training Programme", expert: t("nav.experts"),
          knowledgeHub: "Knowledge Hub", batches: (n: number) => (isId ? `${n} angkatan` : `${n} batches`),
        },
      ),
    [mods.data, kh.data, offs.data, exps.data, isId, t],
  );
  return {
    hits,
    isLoading: kh.isLoading || mods.isLoading || offs.isLoading || exps.isLoading,
    isError: kh.isError && mods.isError && offs.isError && exps.isError,
  };
}

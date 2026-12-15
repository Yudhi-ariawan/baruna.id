// Asisten BARUNA (CATATAN 2eh): who wrote what. A module source names its author (the
// trainer), a Knowledge Hub source names its authors, and an expert source lists the
// modules and publications that expert authored, so "modul dari trainerok apa saja?"
// is answered from the sources. The same rule as the public expert profile
// (experts.$slug.tsx): match by expert id, or by exact display name when the author row
// has no expert id. Only published public works reach here (row level security).
import type { SourceDoc } from "./retrieval";

export type ExpertRef = { id: string; doc: SourceDoc };
export type Author = { expertId: string | null; name: string };
export type AuthoredWork = { doc: SourceDoc; authors: Author[] };

const MAX_LISTED = 15;
const norm = (s: string) => s.trim().toLowerCase();

function listTitles(titles: string[]): string {
  const shown = titles.slice(0, MAX_LISTED).join("; ");
  return titles.length > MAX_LISTED ? `${shown}; dan ${titles.length - MAX_LISTED} lainnya` : shown;
}

/** Work and expert sources with authorship written at the start of the body (the prompt keeps the first 1500 characters). */
export function linkAuthorship(
  experts: ExpertRef[],
  modules: AuthoredWork[],
  knowledge: AuthoredWork[],
  /** Whether each list loaded; "belum ada" is only written for a list that did. */
  loaded: { modules: boolean; knowledge: boolean } = { modules: true, knowledge: true },
): { experts: SourceDoc[]; modules: SourceDoc[]; knowledge: SourceDoc[] } {
  const byId = new Map(experts.map((e) => [e.id, e]));
  const byName = new Map(experts.map((e) => [norm(e.doc.title), e]));
  const resolve = (a: Author): { expert: ExpertRef | null; name: string } => {
    const expert = (a.expertId && byId.get(a.expertId)) || (!a.expertId && a.name ? byName.get(norm(a.name)) : undefined) || null;
    return { expert, name: (expert?.doc.title || a.name || "").trim() };
  };

  const authored = new Map<string, { modules: string[]; knowledge: string[] }>();
  const credit = (expert: ExpertRef | null, field: "modules" | "knowledge", title: string) => {
    if (!expert) return;
    const entry = authored.get(expert.id) ?? { modules: [], knowledge: [] };
    if (!entry[field].includes(title)) entry[field].push(title);
    authored.set(expert.id, entry);
  };

  const withAuthors = (works: AuthoredWork[], field: "modules" | "knowledge", label: string) =>
    works.map(({ doc, authors }) => {
      const names: string[] = [];
      for (const a of authors) {
        const r = resolve(a);
        credit(r.expert, field, doc.title);
        if (r.name && !names.includes(r.name)) names.push(r.name);
      }
      if (names.length === 0) return doc;
      return {
        ...doc,
        tags: [...doc.tags, ...names],
        body: [`${label}: ${names.join(", ")}`, doc.body].filter(Boolean).join(". "),
      };
    });

  const modulesOut = withAuthors(modules, "modules", "Disusun oleh (trainer)");
  const knowledgeOut = withAuthors(knowledge, "knowledge", "Penulis");

  const expertsOut = experts.map(({ id, doc }) => {
    const entry = authored.get(id);
    const lines = [
      entry?.modules.length
        ? `Modul mandiri yang disusun di BARUNA Academy (${entry.modules.length}): ${listTitles(entry.modules)}`
        : loaded.modules ? "Belum ada modul mandiri yang dipublikasikan atas nama expert ini" : null,
      entry?.knowledge.length
        ? `Publikasi Knowledge Hub (${entry.knowledge.length}): ${listTitles(entry.knowledge)}`
        : loaded.knowledge ? "Belum ada publikasi Knowledge Hub atas nama expert ini" : null,
    ].filter(Boolean);
    return lines.length ? { ...doc, body: [...lines, doc.body].filter(Boolean).join(". ") } : doc;
  });

  return { experts: expertsOut, modules: modulesOut, knowledge: knowledgeOut };
}

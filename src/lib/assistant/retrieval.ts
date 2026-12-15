// Asisten BARUNA (kurikulum 4.1, CATATAN 2ed): finding the published sources that
// answer a question, without AI. Used for both modes: the AI only sees the sources
// chosen here, and without AI the user gets these sources with their best sentence.
// Pure module (no imports), tested by scripts/test-ai-assistant.mjs.

export type SourceKind = "knowledge" | "course" | "module" | "expert" | "page";

export type SourceDoc = {
  /** Stable key, e.g. "kh-<uuid>". */
  key: string;
  kind: SourceKind;
  title: string;
  /** Page of the source in BARUNA (relative path). */
  url: string;
  /** Keywords, topics, expertise areas. */
  tags: string[];
  /** Plain text used for matching and quoting (abstract, description, bio, page text). */
  body: string;
};

export type RankedSource = SourceDoc & { score: number; excerpt: string };

export const KIND_LABEL: Record<SourceKind, { id: string; en: string }> = {
  knowledge: { id: "Knowledge Hub", en: "Knowledge Hub" },
  course: { id: "Program Pelatihan", en: "Training Programme" },
  module: { id: "Modul Mandiri", en: "Self-Paced Module" },
  expert: { id: "Expert", en: "Expert" },
  page: { id: "Halaman Situs", en: "Site Page" },
};

// Words that say nothing about the topic (Indonesian and English question words,
// connectors, polite forms). Matching on them would rank every source the same.
const STOPWORDS = new Set(
  (
    "yang dan atau di ke dari untuk pada dengan dalam adalah ini itu ada apa apakah bagaimana gimana " +
    "kenapa mengapa siapa kapan dimana mana berapa bisa dapat boleh saya aku kami kita anda kamu mereka " +
    "tolong mohon jelaskan sebutkan tentang mengenai seperti juga lagi sudah belum akan harus perlu " +
    "tidak bukan ya oleh agar supaya jika kalau maka saat sebagai karena tersebut para sebuah suatu " +
    "nya pun lah kah dong sih tuh the a an and or of to in on for with about what how why who when where " +
    "which is are was were be can could do does please tell me my our your it this that these those " +
    "saja semua daftar macam jenis tersedia ingin mau cari carikan beri berikan informasi info " +
    "available list all any some there want find give information"
  ).split(" "),
);

/** Lower case, accents removed, letters and digits only. */
export function normalizeText(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Light Indonesian/English stemming: enough for "persyaratan" ~ "syarat",
 *  "pelatihan" ~ "latih", "trainings" ~ "training". Not a full stemmer. */
export function stem(word: string): string {
  let w = word;
  if (w.length <= 4 || /^\d+$/.test(w)) return w;
  w = w.replace(/(nya|lah|kah|pun)$/, "");
  w = w.replace(/(kan|an|i)$/, (m) => (w.length - m.length >= 4 ? "" : m));
  const prefixes = ["memper", "diper", "member", "pember", "meng", "meny", "peng", "peny", "mem", "men", "pem", "pen",
    "ber", "ter", "per", "me", "pe", "di", "ke", "se"];
  for (const p of prefixes) {
    if (w.startsWith(p) && w.length - p.length >= 4) { w = w.slice(p.length); break; }
  }
  if (/[a-z]{4,}(ies)$/.test(w)) w = w.replace(/ies$/, "y");
  else if (/[a-z]{4,}(ing|ed|es|s)$/.test(w) && !w.endsWith("ss")) w = w.replace(/(ing|ed|es|s)$/, "");
  return w;
}

/** Meaningful word stems of a text, in order (duplicates kept). */
export function tokenize(text: string | null | undefined): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .map(stem)
    .filter((t) => t.length >= 2);
}

const sameStem = (a: string, b: string) =>
  a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)));

type Indexed = { doc: SourceDoc; title: string[]; tags: string[]; body: string[] };

// Words people use for each kind of source, so "Pelatihan apa saja yang tersedia?" or
// "Siapa pakar ..." finds programmes and experts whose titles do not contain them.
const KIND_WORDS: Record<SourceKind, string> = {
  knowledge: "publikasi pengetahuan referensi dokumen knowledge publication",
  course: "pelatihan program kursus diklat angkatan course training programme",
  module: "modul pelatihan mandiri kursus self paced module course",
  // Not "pelatih": its stem is the stem of "pelatihan" (training), which would make
  // every expert an answer to "which trainings are there?".
  expert: "expert pakar ahli narasumber trainer",
  page: "halaman informasi page",
};

function indexDoc(doc: SourceDoc): Indexed {
  return { doc, title: tokenize(doc.title), tags: tokenize(`${doc.tags.join(" ")} ${KIND_WORDS[doc.kind]}`), body: tokenize(doc.body) };
}

/** Sentence of the body that shares the most words with the question (for quoting).
 *  Question words already in the title count less: the title is shown anyway, so the
 *  quote should add what the title does not say. */
export function bestExcerpt(body: string, queryTokens: string[], max = 320, titleTokens: string[] = []): string {
  const text = body.replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
  let best = sentences[0] ?? text;
  let bestHits = -1;
  for (const s of sentences) {
    const toks = tokenize(s);
    const hits = queryTokens
      .filter((q) => toks.some((t) => sameStem(q, t)))
      .reduce((sum, q) => sum + (titleTokens.some((t) => sameStem(q, t)) ? 0.25 : 1), 0);
    if (hits > bestHits) { best = s; bestHits = hits; }
  }
  return best.length > max ? `${best.slice(0, max - 1).trimEnd()}…` : best;
}

/**
 * Sources that best answer the question, best first. Each question word counts once,
 * weighted by how rare it is among the sources (idf) and where it matches
 * (title 3 > tags 2 > body 1). A source needs at least `minShare` of the question's
 * weight to be returned, so a single common word does not pull in everything.
 */
export function rankSources(docs: SourceDoc[], question: string, limit = 5, minShare = 0.25): RankedSource[] {
  const q = [...new Set(tokenize(question))];
  if (q.length === 0 || docs.length === 0) return [];
  const index = docs.map(indexDoc);
  const n = index.length;
  const idf = new Map<string, number>();
  const df = new Map<string, number>();
  for (const t of q) {
    const count = index.filter((d) => [...d.title, ...d.tags, ...d.body].some((x) => sameStem(t, x))).length;
    df.set(t, count);
    idf.set(t, Math.log(1 + (n + 1) / (count + 0.5)));
  }
  // Words that no source contains cannot be matched by any source: they do not raise
  // the bar. But when most of the question is unknown to BARUNA, it is off-topic.
  const known = q.filter((t) => (df.get(t) ?? 0) > 0);
  if (known.length === 0 || known.length / q.length < 1 / 3) return [];
  const totalWeight = known.reduce((s, t) => s + 3 * (idf.get(t) ?? 0), 0);
  const ranked: RankedSource[] = [];
  for (const d of index) {
    let score = 0;
    for (const t of q) {
      const w = d.title.some((x) => sameStem(t, x)) ? 3 : d.tags.some((x) => sameStem(t, x)) ? 2 : d.body.some((x) => sameStem(t, x)) ? 1 : 0;
      score += w * (idf.get(t) ?? 0);
    }
    if (score <= 0 || score < totalWeight * minShare * (1 / 3)) continue;
    // Whole question inside the title: clearly the page being asked about.
    if (normalizeText(d.doc.title).includes(normalizeText(question))) score += totalWeight;
    ranked.push({ ...d.doc, score: Math.round(score * 100) / 100, excerpt: bestExcerpt(d.doc.body || d.doc.title, q, 320, d.title) });
  }
  // The same item can be published twice (a module and its Knowledge Hub entry): keep
  // the best-ranked one so the five sources are five different things.
  const seen = new Set<string>();
  return ranked
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .filter((s) => {
      const k = `${normalizeText(s.title)}|${normalizeText(s.body).slice(0, 200)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
}

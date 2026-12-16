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
    "saja aja semua daftar macam jenis tersedia ingin mau cari carikan beri berikan informasi info " +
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

/** Same stem, or one is a prefix of the other (both 5+ letters). Also used by site search. */
export const sameStem = (a: string, b: string) =>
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

// ---------------------------------------------------------------------------
// Typo tolerance (CATATAN 2eh): "pendaftran", "sertifkat", "certifcate" are matched to
// the closest word that BARUNA content actually uses. Only words unknown to the
// sources are corrected, within 1 edit (words of 4–7 letters) or 2 edits (8+), and a
// word closer to a question word ("bagaimna" ~ "bagaimana") is dropped, not "corrected"
// into a random topic word.
// ---------------------------------------------------------------------------

/** Edit distance with adjacent swaps ("tarining" ~ "training" = 1); stops above `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

const allowedEdits = (len: number) => (len < 4 ? 0 : len < 8 ? 1 : 2);

type Vocab = { words: Map<string, number>; stems: Set<string> };
const vocabCache = new WeakMap<SourceDoc[], Vocab>();

/** Words (with how many sources use them) and stems of the sources; cached per corpus array. */
function vocabularyOf(docs: SourceDoc[]): Vocab {
  const hit = vocabCache.get(docs);
  if (hit) return hit;
  const words = new Map<string, number>();
  const stems = new Set<string>();
  for (const d of docs) {
    const seen = new Set(
      normalizeText(`${d.title} ${d.tags.join(" ")} ${KIND_WORDS[d.kind]} ${d.body}`)
        .split(" ")
        .filter((w) => w.length >= 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w)),
    );
    for (const w of seen) {
      words.set(w, (words.get(w) ?? 0) + 1);
      stems.add(stem(w));
    }
  }
  const v = { words, stems };
  vocabCache.set(docs, v);
  return v;
}

export type TypoFix = { from: string; to: string | null };

/** The question with unknown words replaced by their closest source word (or dropped). */
export function correctTypos(docs: SourceDoc[], question: string): { text: string; fixes: TypoFix[] } {
  const words = normalizeText(question).split(" ").filter(Boolean);
  if (docs.length === 0) return { text: words.join(" "), fixes: [] };
  const vocab = vocabularyOf(docs);
  const fixes: TypoFix[] = [];
  const out: string[] = [];
  for (const w of words) {
    const max = allowedEdits(w.length);
    // Known = the word or its stem is in the sources exactly ("trainr" only shares a
    // prefix with "train", so it is still corrected).
    const known = STOPWORDS.has(w) || vocab.words.has(w) || /^\d+$/.test(w) || vocab.stems.has(stem(w)) || glossary.has(stem(w));
    if (known || max === 0) { out.push(w); continue; }
    let best: string | null = null;
    let bestDist = max + 1;
    let bestCount = 0;
    for (const [cand, count] of vocab.words) {
      if (Math.abs(cand.length - w.length) > max) continue;
      const d = editDistance(w, cand, max);
      if (d < bestDist || (d === bestDist && count > bestCount)) { best = cand; bestDist = d; bestCount = count; }
    }
    // Glossary words are valid targets too, though the sources may only hold their
    // translation ("pengolahn" -> "pengolahan" when titles say "Fish Processing"). A
    // source word at the same distance wins (CATATAN 2eo).
    for (const cand of glossaryWords) {
      if (Math.abs(cand.length - w.length) > max) continue;
      const d = editDistance(w, cand, max);
      if (d < bestDist) { best = cand; bestDist = d; bestCount = 0; }
    }
    // A misspelt question word ("bagaimna") is closer to a stopword: drop it.
    let stopDist = max + 1;
    for (const s of STOPWORDS) {
      if (s.length >= 4 && Math.abs(s.length - w.length) <= max) stopDist = Math.min(stopDist, editDistance(w, s, max));
    }
    if (stopDist <= max && stopDist <= bestDist) { fixes.push({ from: w, to: null }); continue; }
    if (best && bestDist <= max) { fixes.push({ from: w, to: best }); out.push(best); continue; }
    out.push(w);
  }
  return { text: out.join(" "), fixes };
}

/** The question asks for a list ("siapa saja", "apa aja", "daftar", "which ... are there"). */
export function isListQuestion(question: string): boolean {
  const q = ` ${normalizeText(question)} `;
  return / (apa|siapa|mana|mana mana) (saja|aja) | daftar | semua | list | which | what (courses|trainings|experts|modules|publications|events) | available | tersedia /.test(q);
}

// ---------------------------------------------------------------------------
// Indonesian <-> English topic words (CATATAN 2eh). Expert areas and many titles are in
// English ("Fish Processing") while people ask in Indonesian ("pengolahan ikan"); a
// question word also matches its translation. Single words only, stemmed like the text.
// ---------------------------------------------------------------------------
const GLOSSARY: string[][] = [
  ["ikan", "fish"], ["perikanan", "fisheries", "fishery"], ["pengolahan", "processing"], ["olahan", "processed"],
  ["budidaya", "akuakultur", "aquaculture"], ["kelautan", "marine", "maritim", "maritime"], ["laut", "sea", "ocean", "samudra"],
  ["pakan", "feed"], ["pemantauan", "monitoring"], ["pengawasan", "surveillance", "control"], ["penangkapan", "capture"],
  ["karang", "coral"], ["terumbu", "reef"], ["rumput", "seaweed"], ["pesisir", "coastal"], ["konservasi", "conservation"],
  ["kebijakan", "policy"], ["pelabuhan", "port"], ["kapal", "vessel", "ship"], ["nelayan", "fisher", "fishermen"],
  ["pelatihan", "training"], ["sertifikat", "certificate"], ["pendaftaran", "registration"], ["biaya", "fee", "cost"],
  ["tagihan", "invoice"], ["inggris", "english"], ["keamanan", "security", "safety"], ["iklim", "climate"],
  ["pencemaran", "pollution"], ["sampah", "waste", "debris"], ["ekonomi", "economy"], ["biru", "blue"],
  // Kurikulum 4.2 (site search, CATATAN 2eo): content types and common terms.
  ["jurnal", "journal"], ["artikel", "article"], ["praktik", "practice"], ["pedoman", "guideline"],
  ["kesehatan", "health"], ["pengelolaan", "management"], ["kursus", "course"], ["modul", "module"],
];
const glossaryWords = new Set(GLOSSARY.flat());
const glossary = new Map<string, Set<string>>();
for (const group of GLOSSARY) {
  const stems = group.map(stem);
  for (const s of stems) glossary.set(s, new Set([...(glossary.get(s) ?? []), ...stems.filter((x) => x !== s)]));
}

/** Translations of a stemmed word ("olah" -> "process"), for site search (kurikulum 4.2). */
export function glossaryAlternatives(stemmed: string): ReadonlySet<string> | undefined {
  return glossary.get(stemmed);
}

/**
 * Sources that best answer the question, best first. Each question word counts once,
 * weighted by how rare it is among the sources (idf) and where it matches
 * (title 3 > tags 2 > body 1). A source needs at least `minShare` of the question's
 * weight to be returned, so a single common word does not pull in everything.
 * Misspelt words are corrected first (correctTypos).
 */
export function rankSources(docs: SourceDoc[], rawQuestion: string, limit = 5, minShare = 0.25): RankedSource[] {
  const question = correctTypos(docs, rawQuestion).text;
  const q = [...new Set(tokenize(question))];
  if (q.length === 0 || docs.length === 0) return [];
  const index = docs.map(indexDoc);
  const n = index.length;
  const idf = new Map<string, number>();
  const df = new Map<string, number>();
  // A word that the sources contain exactly matches only exactly: "trainerok" (an
  // expert's name) must not match every "trainer" page. The prefix match is only for
  // words the light stemmer could not reduce (CATATAN 2eh).
  const matcher = new Map<string, (x: string) => boolean>();
  for (const t of q) {
    const exact = index.some((d) => d.title.includes(t) || d.tags.includes(t) || d.body.includes(t));
    const alt = glossary.get(t);
    const base = exact ? (x: string) => x === t : (x: string) => sameStem(t, x);
    matcher.set(t, alt ? (x) => base(x) || alt.has(x) : base);
  }
  for (const t of q) {
    const m = matcher.get(t)!;
    const count = index.filter((d) => [...d.title, ...d.tags, ...d.body].some(m)).length;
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
      const m = matcher.get(t)!;
      const w = d.title.some(m) ? 3 : d.tags.some(m) ? 2 : d.body.some(m) ? 1 : 0;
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

// Curriculum topics of the internship (the "Materi Pembelajaran" table of the signed
// curriculum PDF), read from dokumen/roadmap/KURIKULUM_MATERI.md so the weekly report on
// /kesiapanrilis can show Topik Materi, Deskripsi, Output, and the output documents that
// prove each topic. The file lives in the private roadmap folder; without it the page
// still works and shows the roadmap only. Pure helpers only.

export type CurriculumTopic = {
  /** "2.1" */
  code: string;
  title: string;
  kind: string;
  duration: string;
  description: string;
  output: string;
  /** Output documents as "bulan-N/NAME" (dokumen/output/bulan-N/NAME.md). */
  docs: string[];
};

const FIELD = /^-\s+\*\*(Jenis|Durasi|Deskripsi|Output|Dokumen bukti):\*\*\s*(.*)$/;

/** Parses "## N.k Title" sections with "- **Field:** value" lines. */
export function parseCurriculumTopics(md: string): Record<string, CurriculumTopic> {
  const out: Record<string, CurriculumTopic> = {};
  let cur: CurriculumTopic | null = null;
  for (const raw of md.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    const head = /^##\s+(\d+\.\d+)\s+(.+)$/.exec(line);
    if (head) {
      cur = { code: head[1], title: head[2].trim(), kind: "", duration: "", description: "", output: "", docs: [] };
      out[cur.code] = cur;
      continue;
    }
    if (/^#{1,2}\s/.test(line)) { cur = null; continue; }
    const f = cur ? FIELD.exec(line) : null;
    if (!cur || !f) continue;
    const value = f[2].trim();
    if (f[1] === "Jenis") cur.kind = value;
    else if (f[1] === "Durasi") cur.duration = value;
    else if (f[1] === "Deskripsi") cur.description = value;
    else if (f[1] === "Output") cur.output = value;
    else cur.docs = value.split(",").map((s) => s.trim().replace(/\.md$/i, "")).filter((s) => /^bulan-\d+\/[\w-]+$/i.test(s));
  }
  return out;
}

/** "bulan-1/ERD" key of a curriculum output document. */
export const docKey = (month: number, slug: string) => `bulan-${month}/${slug}`;

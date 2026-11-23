// Section codes of dokumen/CATATAN_PERBAIKAN.md ("## 2z. Title (date)") used as evidence
// in the readiness and curriculum documents ("2z", "2bj–2bm", "CATATAN 2cb"). On the
// temporary /kesiapanrilis page every such code becomes a chip that shows the section
// title on hover and opens the section on click, so a reader does not need the file.
// Pure helpers only.

export type CatatanNote = { code: string; title: string; heading: string; markdown: string };
export type CatatanNotes = Record<string, CatatanNote>;

/** Reads every "## 2x. Title" section (codes "2", "2b" … "2z", "2aa" …). */
export function parseCatatanNotes(md: string): CatatanNotes {
  const notes: CatatanNotes = {};
  let cur: { code: string; heading: string; lines: string[] } | null = null;
  const flush = () => {
    if (!cur) return;
    notes[cur.code] = {
      code: cur.code,
      heading: cur.heading,
      title: cur.heading.replace(/\s*\([^()]*\)\s*$/, "").trim(),
      markdown: cur.lines.join("\n").replace(/\n-{3,}\s*$/, "").trim(),
    };
  };
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    const h = /^## (2[a-z]{0,3})\. (.+)$/.exec(line);
    if (h) { flush(); cur = { code: h[1], heading: h[2].trim(), lines: [] }; continue; }
    if (/^## /.test(line)) { flush(); cur = null; continue; }
    if (cur) cur.lines.push(line);
  }
  flush();
  return notes;
}

/** Sort key of a code: "2" < "2b" < … < "2z" < "2aa" < … < "2az" < "2ba" … */
const rank = (code: string) => `${String(code.length).padStart(2, "0")}${code}`;

/** Codes from "2bj" to "2bm" that exist, in order; a single code when there is no end. */
export function expandCodes(notes: CatatanNotes, start: string, end?: string): string[] {
  if (!end) return notes[start] ? [start] : [];
  const a = rank(start), b = rank(end);
  return Object.keys(notes).filter((c) => rank(c) >= a && rank(c) <= b).sort((x, y) => rank(x).localeCompare(rank(y)));
}

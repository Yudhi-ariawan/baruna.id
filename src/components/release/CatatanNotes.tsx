// Evidence codes ("2z", "2bj–2bm", "CATATAN 2cb") on the temporary /kesiapanrilis page:
// a chip with the section title on hover, and a side panel with the full section of
// dokumen/CATATAN_PERBAIKAN.md on click. The codes come from the document itself.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BookOpen, X } from "lucide-react";
import { expandCodes, type CatatanNotes } from "@/lib/release/catatan-notes";
import { ReleaseMarkdown } from "./ReleaseMarkdown";

type Ctx = { notes: CatatanNotes; open: (codes: string[]) => void };
const NotesContext = createContext<Ctx | null>(null);
export const useCatatanNotes = () => useContext(NotesContext);

export const CATATAN_HREF = "#catatan:";
const CODE = /(^|[^\p{L}\p{N}_])(2[a-z]{1,3})(?:\s*[–-]\s*(2[a-z]{1,3}))?(?![\p{L}\p{N}_])/gu;

// mdast nodes are plain objects; only text, children and link are touched here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;
const SKIP = new Set(["code", "inlineCode", "link", "linkReference", "definition", "html", "heading"]);

/** remark plugin: known codes in text become links "#catatan:2bj,2bk,…". */
export function remarkCatatanCodes(notes: CatatanNotes) {
  const split = (value: string): Node[] => {
    const out: Node[] = [];
    let last = 0;
    for (const m of value.matchAll(CODE)) {
      const codes = expandCodes(notes, m[2], m[3]);
      if (!codes.length) continue;
      const start = (m.index ?? 0) + m[1].length;
      if (start > last) out.push({ type: "text", value: value.slice(last, start) });
      const label = value.slice(start, (m.index ?? 0) + m[0].length);
      out.push({ type: "link", url: CATATAN_HREF + codes.join(","), children: [{ type: "text", value: label }] });
      last = (m.index ?? 0) + m[0].length;
    }
    if (!out.length) return [{ type: "text", value }];
    if (last < value.length) out.push({ type: "text", value: value.slice(last) });
    return out;
  };
  const walk = (node: Node) => {
    if (!node?.children || SKIP.has(node.type)) return;
    node.children = node.children.flatMap((c: Node) => (c.type === "text" ? split(c.value) : (walk(c), [c])));
  };
  return () => (tree: Node) => walk(tree);
}

export function NoteChip({ codes, children }: { codes: string[]; children: ReactNode }) {
  const ctx = useCatatanNotes();
  const title = codes.map((c) => `${c}: ${ctx?.notes[c]?.title ?? ""}`).join("\n");
  return (
    <button type="button" title={title} onClick={() => ctx?.open(codes)}
      className="mx-0.5 inline-flex items-center gap-0.5 rounded-md border border-marine/30 bg-marine/5 px-1 font-semibold text-marine hover:bg-marine/15">
      {children}
    </button>
  );
}

/** Plain text (a card tag such as "20 Nov, CATATAN_PERBAIKAN 2bz") with its codes as chips. */
export function CodeText({ text }: { text: string }) {
  const ctx = useCatatanNotes();
  if (!ctx) return <>{text}</>;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(CODE)) {
    const codes = expandCodes(ctx.notes, m[2], m[3]);
    if (!codes.length) continue;
    const start = (m.index ?? 0) + m[1].length, end = (m.index ?? 0) + m[0].length;
    parts.push(text.slice(last, start), <NoteChip key={start} codes={codes}>{text.slice(start, end)}</NoteChip>);
    last = end;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export function CatatanNotesProvider({ notes, children }: { notes: CatatanNotes; children: ReactNode }) {
  const [codes, setCodes] = useState<string[]>([]);
  const value = useMemo<Ctx>(() => ({ notes, open: setCodes }), [notes]);
  useEffect(() => {
    if (!codes.length) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setCodes([]); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [codes]);
  return (
    <NotesContext.Provider value={value}>
      {children}
      {codes.length ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-navy/30" onClick={() => setCodes([])}>
          <aside role="dialog" aria-label="Catatan Perbaikan" onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-2xl overflow-y-auto bg-card p-5 shadow-2xl sm:p-7">
            <div className="mb-4 flex items-start justify-between gap-3">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <BookOpen className="h-4 w-4" /> Bukti di Catatan Perbaikan ({codes.length} bagian)
              </p>
              <button type="button" onClick={() => setCodes([])} aria-label="Tutup" className="rounded-lg border border-border p-1.5 hover:bg-muted"><X className="h-4 w-4" /></button>
            </div>
            {codes.map((c) => notes[c] ? (
              <section key={c} className="mb-8 border-b border-border pb-6 last:border-0">
                <h2 className="font-display text-lg font-bold text-navy"><span className="mr-2 rounded bg-marine px-1.5 py-0.5 text-sm text-white">{c}</span>{notes[c].heading}</h2>
                <div className="mt-3"><ReleaseMarkdown>{notes[c].markdown}</ReleaseMarkdown></div>
              </section>
            ) : null)}
          </aside>
        </div>
      ) : null}
    </NotesContext.Provider>
  );
}

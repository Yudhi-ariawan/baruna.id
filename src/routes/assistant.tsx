// Asisten BARUNA (kurikulum 4.1 AI Assistant, CATATAN 2ed; migration 20261215010000).
// Questions are answered only from published BARUNA content, with numbered sources.
// Signed-in accounts only (daily limit per account). Without an AI provider on the
// server the page works in no-AI mode: the most relevant sources and their quotes.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, GraduationCap, Loader2, MessageSquareText, Search, Send, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AssistantAnswer } from "@/components/baruna/assistant/AssistantAnswer";
import { PageShell } from "@/components/baruna/page/PageShell";
import { QUESTION_MAX, QUESTION_MIN } from "@/lib/assistant/answer";
import { askAssistant, getAssistantState, type AssistantResult } from "@/lib/assistant/assistant.functions";
import { useLanguage } from "@/lib/i18n";
import { useAuthUser } from "@/lib/learning/useBackendEnrolment";

export const Route = createFileRoute("/assistant")({
  head: () => ({
    meta: [
      { title: "Asisten BARUNA" },
      { name: "description", content: "Ask questions about BARUNA publications, training programmes, modules and experts; answers cite their sources." },
    ],
  }),
  component: AssistantPage,
});

const EXAMPLES_ID = ["Pelatihan apa saja yang tersedia?", "Siapa expert bidang budidaya perikanan?", "Bagaimana cara memantau kesehatan terumbu karang?"];
const EXAMPLES_EN = ["Which training programmes are available?", "Who are the aquaculture experts?", "How is coral reef health monitored?"];

type Turn = { id: string; question: string; result: AssistantResult };

function AssistantPage() {
  const { language } = useLanguage();
  const isId = language === "id";
  const { user, loading } = useAuthUser();
  const qc = useQueryClient();
  const stateFn = useServerFn(getAssistantState);
  const askFn = useServerFn(askAssistant);
  const state = useQuery({ queryKey: ["assistant", "state", user?.id], queryFn: () => stateFn(), enabled: !!user, staleTime: 30_000 });
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);

  const ask = useMutation({
    mutationFn: (q: string) => askFn({ data: { question: q } }),
    onSuccess: (result, q) => {
      setTurns((t) => [{ id: `t${Date.now()}`, question: q, result }, ...t].slice(0, 20));
      setQuestion("");
      qc.setQueryData(["assistant", "state", user?.id], (s: typeof state.data) =>
        s ? { ...s, remaining: result.remaining, usedToday: s.dailyLimit - result.remaining } : s);
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : String(e));
      void state.refetch();
    },
  });

  const trimmed = question.trim();
  const s = state.data;
  const canAsk = !!user && !!s?.enabled && (s?.remaining ?? 0) > 0 && trimmed.length >= QUESTION_MIN && !ask.isPending;
  const submit = () => { if (canAsk) ask.mutate(trimmed); };

  return (
    <PageShell
      sidebar={{
        icon: MessageSquareText,
        title: isId ? "Asisten BARUNA" : "BARUNA Assistant",
        subtitle: isId ? "Jawaban dari konten BARUNA yang sudah terbit, dengan sumber." : "Answers from published BARUNA content, with sources.",
        sections: [{ label: isId ? "Telusuri" : "Browse", items: [
          { label: isId ? "Pencarian" : "Search", to: "/search", icon: Search },
          { label: "Knowledge Hub", to: "/knowledge-hub", icon: BookOpen },
          { label: "Academy", to: "/academy", icon: GraduationCap },
          { label: isId ? "Direktori Expert" : "Expert Directory", to: "/experts/directory", icon: Users },
        ] }],
      }}
    >
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-navy">{isId ? "Asisten BARUNA" : "BARUNA Assistant"}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            {isId
              ? "Tanyakan isi Knowledge Hub, program pelatihan, modul mandiri, expert, dan halaman BARUNA. Asisten hanya menjawab dari sumber BARUNA yang sudah terbit dan selalu menyertakan sumbernya."
              : "Ask about the Knowledge Hub, training programmes, self-paced modules, experts and BARUNA pages. The assistant only answers from published BARUNA sources and always lists them."}
          </p>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {isId ? "Memuat..." : "Loading..."}</div>
        ) : !user ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-sm">
            <p className="font-semibold text-navy">{isId ? "Masuk untuk memakai Asisten BARUNA." : "Sign in to use the BARUNA Assistant."}</p>
            <p className="mt-1 text-muted-foreground">{isId ? "Setiap akun mendapat jatah pertanyaan harian." : "Each account has a daily question allowance."}</p>
            <Link to="/auth" search={{ redirect: "/assistant" }} className="mt-3 inline-flex rounded-xl bg-marine px-4 py-2 text-xs font-semibold text-white hover:bg-marine/90">
              {isId ? "Masuk" : "Sign in"}
            </Link>
          </div>
        ) : s?.notInstalled ? (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {isId ? "Asisten BARUNA belum dipasang di database ini (migrasi 20261215010000 belum dijalankan)." : "The BARUNA Assistant is not installed on this database yet."}
          </p>
        ) : s && !s.enabled ? (
          <p className="rounded-2xl border border-border bg-muted/40 p-4 text-sm text-slate-700">
            {isId ? "Asisten BARUNA sedang dinonaktifkan oleh pengelola." : "The BARUNA Assistant is currently switched off by the administrators."}
          </p>
        ) : (
          <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-soft">
            <label htmlFor="assistant-q" className="text-sm font-semibold text-navy">{isId ? "Pertanyaan" : "Question"}</label>
            <textarea id="assistant-q" value={question} maxLength={QUESTION_MAX} rows={3}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
              placeholder={isId ? "Contoh: Pelatihan apa saja yang tersedia tentang budidaya laut?" : "Example: Which mariculture training programmes are available?"}
              className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-marine" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {s ? (isId ? `Sisa jatah hari ini: ${s.remaining} dari ${s.dailyLimit}.` : `Remaining today: ${s.remaining} of ${s.dailyLimit}.`) : ""}
                {" "}{isId ? "Jangan menuliskan data pribadi (NIK, nomor HP, email)." : "Do not type personal data (ID number, phone, email)."}
              </p>
              <button type="button" onClick={submit} disabled={!canAsk}
                className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-semibold text-white hover:bg-marine/90 disabled:cursor-not-allowed disabled:opacity-50">
                {ask.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                {ask.isPending ? (isId ? "Mencari sumber..." : "Searching sources...") : (isId ? "Kirim" : "Send")}
              </button>
            </div>
            {s && !s.aiConfigured && (
              <p className="text-[11px] text-muted-foreground">
                {isId ? "Mode tanpa AI: asisten menampilkan sumber BARUNA yang paling relevan beserta kutipannya." : "No-AI mode: the assistant shows the most relevant BARUNA sources with quotes."}
              </p>
            )}
            {turns.length === 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {(isId ? EXAMPLES_ID : EXAMPLES_EN).map((ex) => (
                  <button key={ex} type="button" onClick={() => setQuestion(ex)}
                    className="rounded-full border border-border px-3 py-1 text-xs text-foreground/80 hover:border-marine/40 hover:text-marine">
                    {ex}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {turns.map((t) => <AssistantAnswer key={t.id} id={t.id} question={t.question} result={t.result} isId={isId} />)}
      </div>
    </PageShell>
  );
}

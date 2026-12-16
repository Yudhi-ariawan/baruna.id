// Floating Asisten BARUNA chat (CATATAN 2ee; kurikulum 4.1), on public pages, like the
// SiLaras chatbot but answering only from published BARUNA content with numbered
// sources (same askAssistant server function, daily limit and log as /assistant).
// Hidden in the consoles, the auth page, and learning/quiz pages (an assistant next to
// a quiz would invite using it during the test). The conversation stays for the
// browser tab (sessionStorage, per account) so it survives page navigation.
import { Link, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Headset, Loader2, Send, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QUESTION_MAX, QUESTION_MIN } from "@/lib/assistant/answer";
import { askAssistant, getAssistantState, type AssistantResult } from "@/lib/assistant/assistant.functions";
import { useLanguage } from "@/lib/i18n";
import { useAuthUser } from "@/lib/learning/useBackendEnrolment";
import { allowLiveChat, hideLiveChat, liveChatEnabled, liveChatStarted, loadCrisp, openLiveChat } from "@/lib/livechat/crisp";
import { AssistantChatReply } from "./AssistantChatReply";

const HIDDEN_PREFIXES = ["/governance", "/admin", "/auth", "/assistant", "/academy/learn", "/academy/self-paced/", "/kesiapanrilis", "/document-viewer"];
const MAX_TURNS = 20;

type Turn = { id: string; question: string; result?: AssistantResult; error?: string };

const storageKey = (uid: string) => `baruna-assistant-chat:${uid}`;
function loadTurns(uid: string): Turn[] {
  try {
    const raw = sessionStorage.getItem(storageKey(uid));
    const v = raw ? (JSON.parse(raw) as Turn[]) : [];
    return Array.isArray(v) ? v.slice(-MAX_TURNS) : [];
  } catch {
    return [];
  }
}

export function AssistantWidget() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // "/admin" hides /admin and /admin/...; "/academy/self-paced/" hides module pages but not the list.
  const hidden = HIDDEN_PREFIXES.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`)));
  const { language } = useLanguage();
  const isId = language === "id";
  const { user, loading: authLoading } = useAuthUser();
  const liveChat = liveChatEnabled();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const stateFn = useServerFn(getAssistantState);
  const askFn = useServerFn(askAssistant);
  const state = useQuery({ queryKey: ["assistant", "state", user?.id], queryFn: () => stateFn(), enabled: !!user && open, staleTime: 30_000 });

  // Conversation of this account in this tab; another account never sees it.
  useEffect(() => { setTurns(user ? loadTurns(user.id) : []); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!user) return;
    try { sessionStorage.setItem(storageKey(user.id), JSON.stringify(turns.slice(-MAX_TURNS))); } catch { /* storage full or blocked */ }
  }, [turns, user]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [turns, open]);
  // Chat dengan petugas (Crisp, CATATAN 2ej): hidden where the assistant is hidden (quizzes);
  // once a chat was started in this browser, Crisp loads on each page so replies arrive.
  // Waits for the sign-in state, so a page load never looks like a sign-out.
  useEffect(() => {
    if (!liveChat || authLoading) return;
    if (hidden) { hideLiveChat(); return; }
    allowLiveChat();
    if (liveChatStarted()) loadCrisp(isId ? "id" : "en", user?.id);
  }, [liveChat, authLoading, hidden, user?.id, isId]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const ask = useMutation({
    mutationFn: (v: { id: string; q: string }) => askFn({ data: { question: v.q } }),
    onMutate: (v) => { setTurns((t) => [...t, { id: v.id, question: v.q }].slice(-MAX_TURNS)); setQuestion(""); },
    onSuccess: (result, v) => {
      setTurns((t) => t.map((x) => (x.id === v.id ? { ...x, result } : x)));
      qc.setQueryData(["assistant", "state", user?.id], (s: typeof state.data) =>
        s ? { ...s, remaining: result.remaining, usedToday: s.dailyLimit - result.remaining } : s);
    },
    onError: (e, v) => {
      setTurns((t) => t.map((x) => (x.id === v.id ? { ...x, error: e instanceof Error ? e.message : String(e) } : x)));
      void state.refetch();
    },
  });

  if (hidden) return null;
  const s = state.data;
  const trimmed = question.trim();
  const blocked = !s || s.notInstalled || !s.enabled || s.remaining <= 0;
  const canSend = !!user && !blocked && trimmed.length >= QUESTION_MIN && !ask.isPending;
  const send = () => { if (canSend) ask.mutate({ id: `w${Date.now()}`, q: trimmed }); };
  const title = isId ? "Asisten BARUNA" : "BARUNA Assistant";
  const suggestions = isId
    ? ["Pelatihan apa saja yang tersedia?", "Siapa expert di BARUNA?", "Apa itu BARUNA?"]
    : ["Which trainings are available?", "Who are the BARUNA experts?", "What is BARUNA?"];

  return (
    <>
      {open && (
        <section role="dialog" aria-label={title}
          className="fixed bottom-22 right-4 z-61 flex h-[min(560px,calc(100vh-7.5rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
          <header className="flex items-center justify-between gap-2 bg-navy px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="text-sm font-bold">{title}</p>
              <p className="truncate text-[11px] text-white/75">
                {isId ? "Menjawab dari konten BARUNA yang sudah terbit" : "Answers from published BARUNA content"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {turns.length > 0 && (
                <button type="button" onClick={() => setTurns([])} title={isId ? "Hapus percakapan" : "Clear conversation"}
                  className="rounded-lg p-1.5 hover:bg-white/15"><Trash2 className="h-4 w-4" /></button>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label={isId ? "Tutup" : "Close"} className="rounded-lg p-1.5 hover:bg-white/15">
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/30 px-3 py-3">
            <div className="max-w-[90%] rounded-2xl rounded-tl-sm border border-border bg-white px-3 py-2 text-sm text-foreground">
              {isId
                ? "Selamat datang di BARUNA. Silakan tanyakan pelatihan, modul, publikasi Knowledge Hub, atau expert. Setiap jawaban disertai sumbernya."
                : "Welcome to BARUNA. Ask about training, modules, Knowledge Hub publications or experts. Every answer lists its sources."}
            </div>
            {liveChat && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-white px-3 py-2">
                <p className="text-[11px] leading-snug text-muted-foreground">
                  {isId ? "Perlu bantuan petugas BARUNA? Chat petugas memakai layanan Crisp." : "Need help from BARUNA staff? Staff chat uses the Crisp service."}
                </p>
                <button type="button" onClick={() => { setOpen(false); openLiveChat(isId ? "id" : "en", user?.id); }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-navy px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-marine">
                  <Headset className="h-3.5 w-3.5" />{isId ? "Chat dengan petugas" : "Chat with staff"}
                </button>
              </div>
            )}
            {turns.map((t) => (
              <div key={t.id} className="space-y-2">
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-marine px-3 py-2 text-sm text-white">{t.question}</div>
                <div className="max-w-[95%] rounded-2xl rounded-tl-sm border border-border bg-white px-3 py-2">
                  {t.result ? <AssistantChatReply result={t.result} isId={isId} />
                    : t.error ? <p className="text-sm text-red-700">{t.error}</p>
                    : <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{isId ? "Mencari sumber..." : "Searching sources..."}</p>}
                </div>
              </div>
            ))}
            {user && turns.length === 0 && !blocked && (
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((q) => (
                  <button key={q} type="button" onClick={() => setQuestion(q)}
                    className="rounded-full border border-border bg-white px-2.5 py-1 text-xs text-foreground/80 hover:border-marine/40 hover:text-marine">{q}</button>
                ))}
              </div>
            )}
          </div>

          <footer className="border-t border-border bg-card p-3">
            {!user ? (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">{isId ? "Masuk untuk bertanya." : "Sign in to ask."}</span>
                <Link to="/auth" search={{ redirect: pathname }} className="rounded-lg bg-marine px-3 py-1.5 font-semibold text-white hover:bg-marine/90">
                  {isId ? "Masuk" : "Sign in"}
                </Link>
              </div>
            ) : s?.notInstalled ? (
              <p className="text-xs text-amber-800">{isId ? "Asisten belum dipasang di database ini." : "The assistant is not installed on this database."}</p>
            ) : s && !s.enabled ? (
              <p className="text-xs text-muted-foreground">{isId ? "Asisten sedang dinonaktifkan oleh pengelola." : "The assistant is switched off by the administrators."}</p>
            ) : s && s.remaining <= 0 ? (
              <p className="text-xs text-muted-foreground">{isId ? "Jatah pertanyaan hari ini sudah habis. Silakan coba lagi besok." : "Today's question allowance is used up. Please try again tomorrow."}</p>
            ) : (
              <>
                <div className="flex items-end gap-2">
                  <textarea value={question} rows={1} maxLength={QUESTION_MAX} aria-label={isId ? "Pertanyaan" : "Question"}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                    placeholder={isId ? "Tulis pertanyaan..." : "Type a question..."}
                    className="max-h-28 min-h-[38px] flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-marine" />
                  <button type="button" onClick={send} disabled={!canSend} aria-label={isId ? "Kirim" : "Send"}
                    className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-xl bg-marine text-white hover:bg-marine/90 disabled:opacity-50">
                    {ask.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1.5 flex justify-between gap-2 text-[10px] text-muted-foreground">
                  <span>{s ? (isId ? `Sisa ${s.remaining}/${s.dailyLimit} hari ini. Jangan tulis data pribadi.` : `${s.remaining}/${s.dailyLimit} left today. No personal data.`) : ""}</span>
                  <Link to="/assistant" onClick={() => setOpen(false)} className="shrink-0 font-semibold text-marine hover:underline">{isId ? "Halaman penuh" : "Full page"}</Link>
                </p>
              </>
            )}
          </footer>
        </section>
      )}

      {/* Round icon-only launcher like the SiLaras chatbot (CATATAN 2ef); the name is in the tooltip. */}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        aria-label={open ? (isId ? "Tutup Asisten BARUNA" : "Close BARUNA Assistant") : title}
        title={open ? (isId ? "Tutup" : "Close") : title}
        className="fixed bottom-4 right-4 z-61 grid h-14 w-14 place-items-center rounded-full bg-navy text-white shadow-lg ring-4 ring-white/70 transition-colors hover:bg-marine focus-visible:outline-none focus-visible:ring-marine/50">
        {open ? <X className="h-6 w-6" /> : <Bot className="h-7 w-7" />}
      </button>
    </>
  );
}

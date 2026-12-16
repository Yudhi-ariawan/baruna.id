// Round "Chat dengan petugas" button at the bottom right, under the Asisten BARUNA button,
// like SiLaras (chatbot and staff chat as two separate buttons). Opens the Crisp chat box
// (CATATAN 2ej). Not rendered when VITE_CRISP_WEBSITE_ID is empty or on pages without the
// floating buttons. Crisp itself loads only after the first click, then on later pages so
// an officer's reply still arrives.
import { useRouterState } from "@tanstack/react-router";
import { Headset } from "lucide-react";
import { useEffect } from "react";
import { floatingHidden, LIVECHAT_OPEN_EVENT } from "@/components/baruna/assistant/floatingHidden";
import { useLanguage } from "@/lib/i18n";
import { useAuthUser } from "@/lib/learning/useBackendEnrolment";
import { allowLiveChat, hideLiveChat, liveChatEnabled, liveChatStarted, loadCrisp, openLiveChat } from "@/lib/livechat/crisp";

export function LiveChatButton() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const hidden = floatingHidden(pathname);
  const { language } = useLanguage();
  const locale = language === "id" ? "id" : "en";
  const { user, loading: authLoading } = useAuthUser();
  const enabled = liveChatEnabled();

  // Waits for the sign-in state, so a page load never looks like a sign-out (session reset).
  useEffect(() => {
    if (!enabled || authLoading) return;
    if (hidden) { hideLiveChat(); return; }
    allowLiveChat();
    if (liveChatStarted()) loadCrisp(locale, user?.id);
  }, [enabled, authLoading, hidden, user?.id, locale]);

  if (!enabled || hidden) return null;
  const label = locale === "id" ? "Chat dengan petugas BARUNA" : "Chat with BARUNA staff";
  return (
    <button type="button" aria-label={label} title={label}
      onClick={() => { window.dispatchEvent(new Event(LIVECHAT_OPEN_EVENT)); openLiveChat(locale, user?.id); }}
      className="fixed bottom-4 right-4 z-61 grid h-14 w-14 place-items-center rounded-full bg-marine text-white shadow-lg ring-4 ring-white/70 transition-colors hover:bg-navy focus-visible:outline-none focus-visible:ring-marine/50">
      <Headset className="h-7 w-7" />
    </button>
  );
}

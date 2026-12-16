// Chat dengan petugas lewat Crisp (CATATAN 2ej; permintaan pemilik proyek, mencontoh SiLaras:
// chatbot AI di depan, petugas lewat Crisp). Browser only.
//
// - Off unless VITE_CRISP_WEBSITE_ID is set (the website ID is public by design; it is in
//   the page source of every site that uses Crisp). No ID = no button, no script, no cookie.
// - The Crisp script loads only after a person chooses "Chat dengan petugas", or on a later
//   page load once they have started a chat (so a reply from the officer still arrives).
// - Crisp's own round launcher stays hidden: BARUNA has one round button (the assistant);
//   the chat box shows when opened or when an officer's message arrives, and hides on close.
// - Nothing about the account is sent to Crisp. Shared computers: when the signed-in account
//   changes (or signs out), the Crisp session is reset so the next person does not see the
//   previous conversation.

type CrispQueue = { push: (cmd: unknown[]) => void };
type CrispWindow = Window & { $crisp?: CrispQueue | unknown[]; CRISP_WEBSITE_ID?: string; CRISP_RUNTIME_CONFIG?: { locale?: string } };

export const CRISP_SCRIPT_URL = "https://client.crisp.chat/l.js";
const STARTED_KEY = "baruna:livechat-started";
const OWNER_KEY = "baruna:livechat-owner";
// On learning and quiz pages an incoming officer message must not pop the chat open.
let suppressed = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The configured Crisp website ID, or null when live chat is off or the value is not a valid ID. */
export function crispWebsiteId(raw: unknown = import.meta.env?.VITE_CRISP_WEBSITE_ID): string | null {
  const v = typeof raw === "string" ? raw.trim() : "";
  return UUID.test(v) ? v.toLowerCase() : null;
}

export const liveChatEnabled = () => crispWebsiteId() !== null;

function storage(): Storage | null {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

/** Account that owns the Crisp session in this browser ("anon" when signed out). */
const ownerOf = (uid: string | null | undefined) => uid || "anon";

function push(w: CrispWindow, cmd: unknown[]) {
  (w.$crisp as CrispQueue).push(cmd);
}

/**
 * Loads Crisp once (hidden) and returns true when it is (being) loaded. Safe to call many
 * times. `w`/`doc` are injectable for tests.
 */
export function loadCrisp(locale: "id" | "en", uid: string | null | undefined,
  w: CrispWindow = window as CrispWindow, doc: Document = document, rawId: string | null = crispWebsiteId()): boolean {
  // Validated again here: only a well-formed ID ever reaches the page.
  const id = crispWebsiteId(rawId);
  if (!id) return false;
  const already = !!doc.querySelector(`script[src="${CRISP_SCRIPT_URL}"]`);
  if (!already) {
    w.$crisp = [];
    w.CRISP_WEBSITE_ID = id;
    w.CRISP_RUNTIME_CONFIG = { locale };
    push(w, ["safe", true]);
    push(w, ["do", "chat:hide"]);
    push(w, ["on", "chat:closed", () => push(w, ["do", "chat:hide"])]);
    push(w, ["on", "message:received", () => { if (!suppressed) { push(w, ["do", "chat:show"]); push(w, ["do", "chat:open"]); } }]);
    const s = doc.createElement("script");
    s.src = CRISP_SCRIPT_URL;
    s.async = true;
    doc.head.appendChild(s);
  }
  syncCrispOwner(uid, w);
  return true;
}

/** Resets the Crisp session when a signed-in account left this browser (sign-out or another account). */
export function syncCrispOwner(uid: string | null | undefined, w: CrispWindow = window as CrispWindow) {
  const st = storage();
  const owner = ownerOf(uid);
  const prev = st?.getItem(OWNER_KEY);
  // A visitor who chats, then signs in, is the same person: keep the chat. Signing out or
  // another account on this browser starts a new session.
  if (prev && prev !== owner && prev !== "anon" && w.$crisp) {
    push(w, ["do", "session:reset"]);
    push(w, ["do", "chat:hide"]);
    st?.removeItem(STARTED_KEY);
  }
  st?.setItem(OWNER_KEY, owner);
}

/** Opens the Crisp chat box (loading Crisp first if needed). */
export function openLiveChat(locale: "id" | "en", uid: string | null | undefined,
  w: CrispWindow = window as CrispWindow, doc: Document = document, id = crispWebsiteId()): boolean {
  if (!loadCrisp(locale, uid, w, doc, id)) return false;
  suppressed = false;
  storage()?.setItem(STARTED_KEY, "1");
  push(w, ["do", "chat:show"]);
  push(w, ["do", "chat:open"]);
  return true;
}

/** Hides the chat box (e.g. on learning and quiz pages); a no-op when Crisp is not loaded. */
export function hideLiveChat(w: CrispWindow = window as CrispWindow) {
  suppressed = true;
  if (!w.$crisp) return;
  push(w, ["do", "chat:close"]);
  push(w, ["do", "chat:hide"]);
}

/** Pages where the chat may show again (an officer's reply may open it). */
export function allowLiveChat() {
  suppressed = false;
}

/** Whether a chat was started in this browser before (then Crisp is loaded on page load to receive replies). */
export function liveChatStarted(): boolean {
  return storage()?.getItem(STARTED_KEY) === "1";
}

// Pages without the floating buttons (Asisten BARUNA and Chat dengan petugas): the consoles,
// the auth page, the assistant page itself, and learning/quiz pages (no help next to a
// test). Shared so both buttons hide on exactly the same pages (CATATAN 2ee, 2ej).
const HIDDEN_PREFIXES = ["/governance", "/admin", "/auth", "/assistant", "/academy/learn", "/academy/self-paced/", "/kesiapanrilis", "/document-viewer"];

/** "/admin" hides /admin and /admin/...; "/academy/self-paced/" hides module pages but not the list. */
export function floatingHidden(pathname: string): boolean {
  return HIDDEN_PREFIXES.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`)));
}

/** Fired when the staff chat opens, so the assistant window closes (the two would overlap). */
export const LIVECHAT_OPEN_EVENT = "baruna:livechat-open";

// Browser helpers that also work when BARUNA is opened over plain http on another device
// (e.g. http://192.168.x.x:3000 in an office trial). Browsers expose crypto.randomUUID and
// navigator.clipboard only in a "secure context" (HTTPS or localhost); elsewhere they are
// missing and uploads or copy buttons failed (temuan 8 Des, CATATAN_PERBAIKAN 2dk).

/** A random UUID v4: crypto.randomUUID when available, else crypto.getRandomValues (works on http). */
export function randomId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") {
    try {
      return c.randomUUID();
    } catch {
      /* not allowed in this context: fall back below */
    }
  }
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Copies text like navigator.clipboard.writeText (rejects when it cannot), with the older
 * selection-based copy as a fallback where the Clipboard API is not available.
 */
export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard && typeof window !== "undefined" && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* permission denied or not focused: try the fallback */
    }
  }
  if (typeof document === "undefined") throw new Error("Clipboard is not available.");
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  document.body.appendChild(area);
  const selection = document.getSelection();
  const previous = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    area.remove();
    if (previous && selection) {
      selection.removeAllRanges();
      selection.addRange(previous);
    }
  }
  if (!ok) throw new Error("Copy failed.");
}

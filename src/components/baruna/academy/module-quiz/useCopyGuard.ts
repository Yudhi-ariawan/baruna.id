// Penghalang salin soal selama kuis berjalan (permintaan pemilik proyek 9 Des, tes
// bahasa Inggris serentak): soal tidak bisa diblok, disalin, dipotong, diseret, dicetak,
// atau dibuka lewat klik kanan, supaya tidak mudah ditempel ke mesin pencari / AI.
// Ini penghalang di browser, bukan jaminan (tangkapan layar atau HP tetap mungkin);
// pengamanan nilai tetap di server (urutan acak per peserta, kunci tidak dikirim).
import { useEffect, type RefObject } from "react";

const BLOCKED_KEYS = new Set(["c", "x", "a", "p", "s", "u"]);

export function useCopyGuard(ref: RefObject<HTMLElement | null>, active: boolean, onBlocked: () => void): void {
  useEffect(() => {
    if (!active) return;
    let lastNotice = 0;
    const notify = () => {
      const now = Date.now();
      if (now - lastNotice > 4000) {
        lastNotice = now;
        onBlocked();
      }
    };
    const inside = (node: EventTarget | Node | null) => {
      const el = ref.current;
      return Boolean(el && node instanceof Node && el.contains(node));
    };
    // A selection that touches the quiz (e.g. Ctrl+A on the page) is blocked too.
    const selectionTouchesQuiz = () => {
      const sel = typeof window !== "undefined" ? window.getSelection() : null;
      const el = ref.current;
      if (!sel || !el || sel.rangeCount === 0 || sel.isCollapsed) return false;
      for (let i = 0; i < sel.rangeCount; i++) if (sel.getRangeAt(i).intersectsNode(el)) return true;
      return false;
    };
    const onCopy = (e: ClipboardEvent) => {
      if (inside(e.target) || selectionTouchesQuiz()) {
        e.preventDefault();
        e.clipboardData?.setData("text/plain", "");
        notify();
      }
    };
    const onContext = (e: MouseEvent) => {
      if (inside(e.target)) {
        e.preventDefault();
        notify();
      }
    };
    const onDragStart = (e: DragEvent) => {
      if (inside(e.target)) e.preventDefault();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !BLOCKED_KEYS.has(e.key.toLowerCase())) return;
      const field = e.target as HTMLElement | null;
      if (field && (field.tagName === "INPUT" || field.tagName === "TEXTAREA" || field.isContentEditable)) return;
      e.preventDefault();
      notify();
    };
    document.addEventListener("copy", onCopy, true);
    document.addEventListener("cut", onCopy, true);
    document.addEventListener("contextmenu", onContext, true);
    document.addEventListener("dragstart", onDragStart, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("cut", onCopy, true);
      document.removeEventListener("contextmenu", onContext, true);
      document.removeEventListener("dragstart", onDragStart, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [active, onBlocked, ref]);
}

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AUTOSAVE_DEBOUNCE_MS,
  autosaveKey,
  buildSnapshot,
  comparableJson,
  hasMeaningfulContent,
  parseSnapshot,
  shouldOfferRestore,
  type ModuleFormContent,
  type ModuleFormSnapshot,
  type PendingFile,
} from "@/lib/experts/module-form-autosave";

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false; // private mode / storage full: the form keeps working, only autosave is off
  }
}
function removeStorage(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/**
 * Simpan otomatis Submit Module di perangkat ini. Salinan yang lebih baru dari draf
 * server dipulihkan otomatis saat halaman dibuka (dengan pemberitahuan dan pilihan
 * Buang). Penulisan baru dimulai sesudah pemeriksaan itu, agar formulir kosong tidak
 * menimpa salinan lama, dan hanya bila isian berbeda dari draf server.
 */
export function useModuleFormAutosave({
  userId,
  draftId,
  ready,
  draftUpdatedAt,
  draftComparable,
  content,
  pendingFiles,
  step,
  apply,
}: {
  userId: string | null | undefined;
  draftId: string | null;
  /** Draf server sudah dimuat ke formulir (atau ini modul baru). */
  ready: boolean;
  draftUpdatedAt?: string | null;
  /** comparableJson dari draf server (null untuk modul baru). */
  draftComparable: string | null;
  content: ModuleFormContent;
  pendingFiles: PendingFile[];
  step: number;
  apply: (snapshot: ModuleFormSnapshot) => void;
}) {
  const key = userId ? autosaveKey(userId, draftId) : null;
  const [restored, setRestored] = useState<ModuleFormSnapshot | null>(null);
  const [decided, setDecided] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [filesToRepick, setFilesToRepick] = useState<PendingFile[]>([]);
  const checkedKey = useRef<string | null>(null);

  // Once per draft: a newer local copy is restored right away (decision 3 Des: after a
  // reload the browser keeps the scroll position, so a banner at the top went unseen
  // and the form looked empty). A copy older than the server draft, identical to it,
  // or empty is dropped. Restoring is never silent: a notice stays on screen.
  useEffect(() => {
    if (!key || !ready || checkedKey.current === key) return;
    checkedKey.current = key;
    const snap = parseSnapshot(readStorage(key));
    if (snap && shouldOfferRestore(snap, { updatedAt: draftUpdatedAt, comparable: draftComparable })) {
      apply(snap);
      setRestored(snap);
      setFilesToRepick(snap.pendingFiles);
    } else if (readStorage(key) !== null) {
      removeStorage(key);
    }
    setDecided(true);
    // apply is a fresh closure each render; it runs once per draft key here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready, draftUpdatedAt, draftComparable]);

  const json = comparableJson(content);
  const pendingJson = JSON.stringify(pendingFiles);
  useEffect(() => {
    if (!key || !decided) return;
    const t = window.setTimeout(() => {
      if (!hasMeaningfulContent(content, pendingFiles) || (draftComparable === json && pendingFiles.length === 0)) return;
      const snap = buildSnapshot(content, { draftId, step, pendingFiles });
      if (writeStorage(key, JSON.stringify(snap))) setSavedAt(snap.savedAt);
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
    // content/pendingFiles are represented by their JSON strings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, decided, json, pendingJson, step, draftComparable]);

  /** "Buang": drop the restored copy and start again from the server draft (or an empty form). */
  const discardRestored = useCallback(() => {
    if (key) removeStorage(key);
    window.location.reload();
  }, [key]);

  /** Setelah Simpan/Kirim berhasil: salinan lokal (draf ini dan "baru") tidak diperlukan lagi. */
  const clear = useCallback(() => {
    if (!userId) return;
    removeStorage(autosaveKey(userId, draftId));
    removeStorage(autosaveKey(userId, null));
    setSavedAt(null);
    setFilesToRepick([]);
  }, [userId, draftId]);

  return {
    /** Copy restored on this visit (for the on-screen notice), or null. */
    restored,
    dismissRestored: () => setRestored(null),
    discardRestored,
    clear,
    savedAt,
    filesToRepick,
    dismissRepick: () => setFilesToRepick([]),
  };
}

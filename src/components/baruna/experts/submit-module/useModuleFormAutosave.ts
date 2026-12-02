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
 * Simpan otomatis Submit Module di perangkat ini. Penulisan baru dimulai setelah
 * keputusan pulihkan/buang (agar formulir kosong tidak menimpa salinan lama), dan
 * hanya bila isian berbeda dari draf server.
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
  const [pending, setPending] = useState<ModuleFormSnapshot | null>(null);
  const [decided, setDecided] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [filesToRepick, setFilesToRepick] = useState<PendingFile[]>([]);
  const checkedKey = useRef<string | null>(null);

  // Once per draft: offer a newer local copy, or drop a stale/identical one.
  useEffect(() => {
    if (!key || !ready || checkedKey.current === key) return;
    checkedKey.current = key;
    const snap = parseSnapshot(readStorage(key));
    if (snap && shouldOfferRestore(snap, { updatedAt: draftUpdatedAt, comparable: draftComparable })) {
      setPending(snap);
      setDecided(false);
    } else {
      if (readStorage(key) !== null) removeStorage(key);
      setPending(null);
      setDecided(true);
    }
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

  const restore = useCallback(() => {
    if (!pending) return;
    apply(pending);
    setFilesToRepick(pending.pendingFiles);
    setPending(null);
    setDecided(true);
  }, [pending, apply]);

  const discard = useCallback(() => {
    if (key) removeStorage(key);
    setPending(null);
    setDecided(true);
  }, [key]);

  /** Setelah Simpan/Kirim berhasil: salinan lokal (draf ini dan "baru") tidak diperlukan lagi. */
  const clear = useCallback(() => {
    if (!userId) return;
    removeStorage(autosaveKey(userId, draftId));
    removeStorage(autosaveKey(userId, null));
    setSavedAt(null);
    setFilesToRepick([]);
  }, [userId, draftId]);

  return { pending, restore, discard, clear, savedAt, filesToRepick, dismissRepick: () => setFilesToRepick([]) };
}

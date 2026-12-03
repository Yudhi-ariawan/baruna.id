import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReadinessBoard } from "@/lib/release/readiness-board";
import type { CurriculumDoc } from "@/lib/release/curriculum-outputs";
import type { RoadmapReport } from "@/lib/release/roadmap-weeks";
import {
  buildSnapshot,
  chooseBaseline,
  collectStatuses,
  diffStatuses,
  parseSnapshot,
  type StatusChange,
  type StatusSnapshot,
} from "@/lib/release/status-audit";

/** Titik audit disimpan di browser ini (per perangkat). */
const KEY = "baruna:kesiapanrilis:audit-baseline:v1";

function read(): StatusSnapshot | null {
  try {
    return parseSnapshot(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
}
function write(s: StatusSnapshot): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export type StatusAudit = {
  /** Titik audit yang dipakai pembanding (null sampai terbaca). */
  baseline: StatusSnapshot | null;
  /** Titik audit baru saja dibuat otomatis karena belum pernah ada. */
  firstRun: boolean;
  changes: StatusChange[];
  /** Perubahan kartu papan per judul kartu, untuk penanda di kartu. */
  boardChanges: Map<string, StatusChange>;
  storageOk: boolean;
  markAudited: () => void;
};

/** doc null (belum masuk): tidak melakukan apa pun. */
export function useStatusAudit(
  doc: { board: ReadinessBoard; outputs: CurriculumDoc[]; roadmap: RoadmapReport | null; auditSeed?: string | null } | null,
): StatusAudit {
  const current = useMemo(() => (doc ? collectStatuses(doc) : null), [doc]);
  const [baseline, setBaseline] = useState<StatusSnapshot | null>(null);
  const [firstRun, setFirstRun] = useState(false);
  const [storageOk, setStorageOk] = useState(true);

  useEffect(() => {
    if (!current || baseline) return;
    const chosen = chooseBaseline(read(), parseSnapshot(doc?.auditSeed ?? null));
    if (chosen.baseline) {
      if (chosen.use === "seed") setStorageOk(write(chosen.baseline));
      setBaseline(chosen.baseline);
      return;
    }
    // Never audited on this device and no seed file: today's state becomes the first audit point.
    const snap = buildSnapshot(current, new Date(), "auto");
    setStorageOk(write(snap));
    setBaseline(snap);
    setFirstRun(true);
    // Once, when the document first arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current === null]);

  const changes = useMemo(() => (baseline && current ? diffStatuses(baseline.entries, current) : []), [baseline, current]);
  const boardChanges = useMemo(() => {
    const m = new Map<string, StatusChange>();
    for (const c of changes) if (c.source === "board" && c.to !== null) m.set(c.key.replace(/^board:/, "").replace(/#\d+$/, ""), c);
    return m;
  }, [changes]);

  const markAudited = useCallback(() => {
    if (!current) return;
    const snap = buildSnapshot(current, new Date(), "user");
    setStorageOk(write(snap));
    setBaseline(snap);
    setFirstRun(false);
  }, [current]);

  return { baseline, firstRun, changes, boardChanges, storageOk, markAudited };
}

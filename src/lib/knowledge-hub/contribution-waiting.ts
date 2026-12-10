// Knowledge Hub contributions the curators still hold: sent, being reviewed, or approved
// and waiting to be published. The contributor's pages re-check by themselves while
// one is listed (CATATAN 2dv). Client-safe (no server imports).
const WAITING = new Set(["submitted", "under_review", "approved"]);

export function hasWaitingContribution(items: Array<{ status: string }>): boolean {
  return items.some((i) => WAITING.has(i.status));
}

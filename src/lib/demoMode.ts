// ============================================================================
// BARUNA — Demo Mode (temporary presentation toggle)
// ----------------------------------------------------------------------------
// A safe, reversible presentation switch for demonstrating the full participant
// journey without completing prerequisites. When ON, navigation locks across the
// application phases (My Learning, Travel, In-Person, Post-Course, Certificate)
// are bypassed for DEMONSTRATION ONLY.
//
// DATA SAFETY: Demo Mode never mutates participant progress. It does not mark
// modules complete, change quiz results, confirm participation, or issue
// certificates. It only relaxes navigation restrictions in the UI. Turning it
// OFF restores every original rule exactly.
// ============================================================================

// RETIRED 15 Des 2026 (CATATAN_PERBAIKAN 2ef, keputusan pemilik proyek): the Presentation
// Mode button, the Demo Mode switch and the /demo page are removed. The flag is now
// always OFF. A browser that still holds the old "on" value would otherwise keep
// skipping real saves (expert requests, Request a Training, trainer modules) with no
// button left to turn it off, so the stored value is cleared on first read.
// The exports stay so existing call-sites keep compiling; their demo branches are dead.

const STORE_KEY = "baruna:demo-mode";

let cleared = false;
function clearStoredFlag() {
  if (cleared || typeof window === "undefined") return;
  cleared = true;
  try {
    localStorage.removeItem(STORE_KEY);
  } catch {
    /* storage blocked */
  }
}

export function isDemoMode(): boolean {
  clearStoredFlag();
  return false;
}

/** No-op: the flag can no longer be switched on. */
export function setDemoMode(_on: boolean) {
  clearStoredFlag();
}

/** Always [false, no-op]. */
export function useDemoMode(): [boolean, (on: boolean) => void] {
  clearStoredFlag();
  return [false, setDemoMode];
}

// ============================================================================
// Presentation Mode — the SINGLE global flag for the whole BARUNA Academy.
// ----------------------------------------------------------------------------
// "Presentation Mode" and "Demo Mode" are the SAME flag (one configuration
// switch, as required). These aliases give the global presentation feature a
// clear name while preserving every existing Demo Mode call-site.
//
// When ON, the system NEVER writes to the database / localStorage stores,
// never changes participant progress, quiz results, assignments, uploaded
// documents, certificates or enrollment status. Everything is simulated with
// realistic demo data. Turning it OFF restores normal production behaviour and
// all restrictions immediately.
// ============================================================================

/** Synchronous read of the global Presentation Mode flag. */
export const isPresentationMode = isDemoMode;
/** Toggle the global Presentation Mode flag. */
export const setPresentationMode = setDemoMode;
/** Reactive Presentation Mode flag (alias of useDemoMode). */
export const usePresentationMode = useDemoMode;

/**
 * Generates a realistic, presentation-only tracking number.
 *   presentationReference("TR")  -> "TR-2026-001245"
 *   presentationReference("SPK") -> "SPK-2026-00087"
 * Numbers are simulated and never written to any store.
 */
export function presentationReference(prefix: string, digits = 6): string {
  const year = new Date().getFullYear();
  const max = Math.pow(10, digits) - 1;
  const seq = 1 + Math.floor(Math.random() * Math.min(max, 9999));
  return `${prefix.toUpperCase()}-${year}-${String(seq).padStart(digits, "0")}`;
}

/** Realistic sample uploaded files shown on every upload area during a demo. */
export const DEMO_UPLOAD_FILES = [
  "Passport.pdf",
  "CV.pdf",
  "Nomination Letter.pdf",
  "Motivation Letter.pdf",
  "Flight Ticket.pdf",
  "Action Plan.pdf",
  "Reflection Paper.pdf",
  "Knowledge Sharing Report.pdf",
] as const;

/** Standard "no data saved" message shown after any simulated submission. */
export const PRESENTATION_SUBMIT_MESSAGE =
  "Your request has been submitted successfully. Presentation Mode is enabled. No data has been saved.";

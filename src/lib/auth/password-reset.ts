// Forgotten password (Slide 42 account services; temuan UAT T1, CATATAN_PERBAIKAN 2cu).
// Pure helpers shared by the forms; tested by scripts/test-password-reset.mjs.

export type ResetErrorKey =
  | "emailInvalid"
  | "passwordTooShort"
  | "passwordsMismatch"
  | "tooManyRequests"
  | "samePassword"
  | "weakPassword"
  | "linkInvalid"
  | "generic";

export const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateResetEmail(email: string): ResetErrorKey | null {
  const e = email.trim();
  return e.length > 254 || !EMAIL.test(e) ? "emailInvalid" : null;
}

export function validateNewPassword(password: string, confirm: string): ResetErrorKey | null {
  if (password.length < MIN_PASSWORD) return "passwordTooShort";
  if (password !== confirm) return "passwordsMismatch";
  return null;
}

/** Supabase Auth messages -> one of our keys, so the page shows a clear, translated sentence. */
export function resetErrorKey(message: string | null | undefined): ResetErrorKey {
  const m = (message ?? "").toLowerCase();
  if (/rate limit|too many|only request this after|security purposes/.test(m)) return "tooManyRequests";
  if (/should be different|same password|same as the old/.test(m)) return "samePassword";
  if (/weak|pwned|leaked|password should contain|password is known/.test(m)) return "weakPassword";
  if (/expired|invalid.*(token|link|grant)|token.*(invalid|expired)|auth session missing|not authenticated/.test(m)) return "linkInvalid";
  return "generic";
}

/** Where the e-mail link brings the user back (must be allowed in Supabase Auth redirect URLs). */
export function resetRedirectUrl(origin: string): string {
  return `${origin.replace(/\/$/, "")}/auth?mode=reset`;
}

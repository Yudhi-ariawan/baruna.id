// Common rules for personal and contact fields (registration first; CATATAN_PERBAIKAN 2cv).
// Pure functions returning a message key or null; messages in both languages below.
// Tested by scripts/test-contact-validation.mjs.

export type ContactErrorKey =
  | "required"
  | "nameShort" | "nameLong" | "nameChars"
  | "textShort" | "textLong"
  | "emailFormat" | "emailLong" | "emailTypo"
  | "phoneDigits" | "phoneCountry" | "phoneShort" | "phoneLong" | "phoneIdMobile"
  | "passwordShort" | "passwordLong" | "passwordLetterDigit" | "passwordIsEmail"
  | "passwordsMismatch" | "terms";

export const CONTACT_MESSAGES: Record<ContactErrorKey, { id: string; en: string }> = {
  required: { id: "Wajib diisi.", en: "This field is required." },
  nameShort: { id: "Nama minimal 2 huruf.", en: "Name must have at least 2 letters." },
  nameLong: { id: "Nama maksimal 100 karakter.", en: "Name can be at most 100 characters." },
  nameChars: { id: "Nama hanya boleh berisi huruf, spasi, titik, koma, apostrof, atau tanda hubung (tanpa angka).", en: "Name may only contain letters, spaces, periods, commas, apostrophes, or hyphens (no digits)." },
  textShort: { id: "Minimal 2 karakter.", en: "At least 2 characters." },
  textLong: { id: "Terlalu panjang.", en: "Too long." },
  emailFormat: { id: "Format email tidak valid. Contoh: nama@instansi.go.id atau nama@gmail.com.", en: "Invalid e-mail format. Example: name@agency.go.id or name@gmail.com." },
  emailLong: { id: "Email terlalu panjang.", en: "E-mail is too long." },
  emailTypo: { id: "Periksa ejaan domain email.", en: "Check the spelling of the e-mail domain." },
  phoneDigits: { id: "Nomor hanya boleh berisi angka.", en: "The number may only contain digits." },
  phoneCountry: { id: "Pilih kode negara.", en: "Choose the country code." },
  phoneShort: { id: "Nomor terlalu pendek untuk negara ini.", en: "The number is too short for this country." },
  phoneLong: { id: "Nomor terlalu panjang untuk negara ini.", en: "The number is too long for this country." },
  phoneIdMobile: { id: "Nomor HP/WhatsApp Indonesia diawali 8 setelah +62 (contoh: +62 812 3456 7890).", en: "Indonesian mobile/WhatsApp numbers start with 8 after +62 (e.g. +62 812 3456 7890)." },
  passwordShort: { id: "Kata sandi minimal 8 karakter.", en: "Password must be at least 8 characters." },
  passwordLong: { id: "Kata sandi maksimal 72 karakter.", en: "Password can be at most 72 characters." },
  passwordLetterDigit: { id: "Kata sandi harus berisi huruf dan angka.", en: "Password must contain letters and numbers." },
  passwordIsEmail: { id: "Kata sandi tidak boleh sama dengan email.", en: "Password must not be your e-mail." },
  passwordsMismatch: { id: "Konfirmasi kata sandi tidak sama.", en: "Passwords do not match." },
  terms: { id: "Anda perlu menyetujui Syarat & Ketentuan dan Kebijakan Privasi.", en: "You must agree to the Terms of Service and Privacy Policy." },
};

export const contactMessage = (key: ContactErrorKey, isId: boolean) => CONTACT_MESSAGES[key][isId ? "id" : "en"];

/* ------------------------------------------------------------------ names */

export function validatePersonName(raw: string): ContactErrorKey | null {
  const v = raw.trim().replace(/\s+/g, " ");
  if (!v) return "required";
  if (v.length > 100) return "nameLong";
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .,'’-]*$/u.test(v)) return "nameChars";
  if ((v.match(/\p{L}/gu) ?? []).length < 2) return "nameShort";
  return null;
}

export function validateText(raw: string, max: number): ContactErrorKey | null {
  const v = raw.trim();
  if (!v) return "required";
  if (v.length < 2) return "textShort";
  if (v.length > max) return "textLong";
  return null;
}

/* ------------------------------------------------------------------ e-mail */

const COMMON_DOMAINS: Record<string, string> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gamil.com": "gmail.com", "gmail.co": "gmail.com",
  "gmail.con": "gmail.com", "gmail.cm": "gmail.com", "gmaill.com": "gmail.com", "gnail.com": "gmail.com",
  "yahoo.co": "yahoo.com", "yaho.com": "yahoo.com", "yahoo.con": "yahoo.com", "yhoo.com": "yahoo.com",
  "hotmial.com": "hotmail.com", "hotmail.co": "hotmail.com", "outlok.com": "outlook.com", "outlook.co": "outlook.com",
  "kkp.go.di": "kkp.go.id", "kkp.co.id": "kkp.go.id",
};

/** Lower case, no surrounding spaces: the form stores e-mails this way. */
export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

/**
 * name@domain.tld: one @, no spaces, a local part of 1-64 safe characters without
 * leading/trailing/double dots, a domain of labels (letters, digits, hyphens) and a
 * top-level domain of at least 2 letters.
 */
export function validateEmail(raw: string): ContactErrorKey | null {
  const v = normalizeEmail(raw);
  if (!v) return "required";
  if (v.length > 254) return "emailLong";
  const at = v.split("@");
  if (at.length !== 2) return "emailFormat";
  const [local, domain] = at;
  if (!local || local.length > 64 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local) || /^\.|\.$|\.\./.test(local)) return "emailFormat";
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((l) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return "emailFormat";
  if (!/^[a-z]{2,24}$/.test(labels[labels.length - 1])) return "emailFormat";
  if (COMMON_DOMAINS[domain]) return "emailTypo";
  return null;
}

/** "nama@gmial.com" -> "nama@gmail.com" (null when nothing to suggest). */
export function suggestEmail(raw: string): string | null {
  const v = normalizeEmail(raw);
  const [local, domain] = v.split("@");
  return local && domain && COMMON_DOMAINS[domain] ? `${local}@${COMMON_DOMAINS[domain]}` : null;
}

/* ------------------------------------------------------------------ phone */

/** Digits after the country code (national significant number), by dial code. */
const NATIONAL_LENGTH: Record<string, [number, number]> = {
  "+62": [9, 12], "+60": [9, 10], "+65": [8, 8], "+63": [10, 10], "+66": [9, 9], "+84": [9, 10],
  "+61": [9, 9], "+64": [8, 10], "+81": [10, 10], "+82": [9, 10], "+86": [11, 11], "+91": [10, 10],
  "+1": [10, 10], "+44": [10, 10], "+33": [9, 9], "+49": [10, 11], "+31": [9, 9], "+47": [8, 8],
  "+673": [7, 7], "+670": [7, 8], "+675": [7, 8],
};
const DEFAULT_LENGTH: [number, number] = [6, 12];

/** The dial code a full number starts with (longest match from the country list). */
export function dialCodeOf(full: string, dialCodes: readonly string[]): string | null {
  const compact = full.replace(/[\s()-]/g, "");
  return [...dialCodes].sort((a, b) => b.length - a.length).find((d) => compact.startsWith(d)) ?? null;
}

/** "+62 812-3456 7890" -> "+6281234567890" (E.164), as stored. */
export function normalizePhone(full: string): string {
  const compact = full.replace(/[\s()-]/g, "");
  return compact.startsWith("+") ? `+${compact.slice(1).replace(/\D/g, "")}` : compact.replace(/\D/g, "");
}

export function validatePhone(full: string, dialCodes: readonly string[]): ContactErrorKey | null {
  const v = full.trim();
  const dial = dialCodeOf(v, dialCodes);
  if (!v || (dial && v.replace(/[\s()-]/g, "") === dial)) return "required";
  if (!dial) return "phoneCountry";
  const national = v.replace(/[\s()-]/g, "").slice(dial.length);
  if (!/^\d+$/.test(national)) return "phoneDigits";
  const [min, max] = NATIONAL_LENGTH[dial] ?? DEFAULT_LENGTH;
  if (national.length < min) return "phoneShort";
  if (national.length > max || dial.length - 1 + national.length > 15) return "phoneLong";
  if (dial === "+62" && !national.startsWith("8")) return "phoneIdMobile";
  return null;
}

/** Shown under the field: how many digits the chosen country expects. */
export function phoneLengthHint(dial: string | null, isId: boolean): string {
  const [min, max] = (dial && NATIONAL_LENGTH[dial]) || DEFAULT_LENGTH;
  const n = min === max ? `${min}` : `${min}–${max}`;
  return isId ? `${n} angka setelah kode negara, tanpa 0 di depan.` : `${n} digits after the country code, without a leading 0.`;
}

/* ------------------------------------------------------------------ password */

export function validateNewAccountPassword(password: string, email: string): ContactErrorKey | null {
  if (!password) return "required";
  if (password.length < 8) return "passwordShort";
  if (password.length > 72) return "passwordLong";
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return "passwordLetterDigit";
  if (email && password.toLowerCase() === normalizeEmail(email)) return "passwordIsEmail";
  return null;
}

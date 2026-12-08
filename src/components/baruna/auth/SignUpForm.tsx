import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/lib/i18n";
import { COUNTRIES } from "@/lib/geo/countries";
import { PhoneInput } from "@/components/ui/phone-input";
import { FieldError, FieldErrorSummary } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import { PasswordInput } from "./PasswordInput";
import { useAdoptTypedValues } from "@/hooks/use-adopt-typed-values";
import {
  contactMessage, dialCodeOf, normalizeEmail, normalizePhone, phoneLengthHint, suggestEmail,
  validateEmail, validateNewAccountPassword, validatePersonName, validatePhone, validateText, type ContactErrorKey,
} from "@/lib/forms/contact-validation";

type Field = "displayName" | "organization" | "jobTitle" | "phone" | "email" | "password" | "confirmPassword" | "acceptedTerms";
const DIAL_CODES = COUNTRIES.map((c) => c.dialCode);
const base = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-marine";

/** Registration (Slide 42): every field checked like a common sign-up form, before anything is sent. */
export function SignUpForm({ onSignedIn }: { onSignedIn: () => void }) {
  const { t, isId } = useLanguage();
  const [v, setV] = useState({ displayName: "", organization: "", jobTitle: "", phone: "", email: "", password: "", confirmPassword: "" });
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // /auth?mode=signup is rendered on the server: keep what was typed before the page finished loading.
  // (The phone field is a composite control and is not covered.)
  useAdoptTypedValues({
    "su-displayName": (x) => setV((s) => ({ ...s, displayName: x })),
    "su-organization": (x) => setV((s) => ({ ...s, organization: x })),
    "su-jobTitle": (x) => setV((s) => ({ ...s, jobTitle: x })),
    "su-email": (x) => setV((s) => ({ ...s, email: x })),
    "su-password": (x) => setV((s) => ({ ...s, password: x })),
    "su-confirm": (x) => setV((s) => ({ ...s, confirmPassword: x })),
    "su-terms": () => setAcceptedTerms(true),
  });

  const errors = useMemo(() => {
    const e: Partial<Record<Field, ContactErrorKey>> = {};
    const put = (f: Field, k: ContactErrorKey | null) => { if (k) e[f] = k; };
    put("displayName", validatePersonName(v.displayName));
    put("organization", validateText(v.organization, 150));
    put("jobTitle", validateText(v.jobTitle, 100));
    put("phone", validatePhone(v.phone, DIAL_CODES));
    put("email", validateEmail(v.email));
    put("password", validateNewAccountPassword(v.password, v.email));
    if (!v.confirmPassword) e.confirmPassword = "required";
    else if (v.confirmPassword !== v.password) e.confirmPassword = "passwordsMismatch";
    if (!acceptedTerms) e.acceptedTerms = "terms";
    return e;
  }, [v, acceptedTerms]);

  // A field shows its error once it was left, or after the first submit.
  // The phone field only complains once something was typed (choosing the country is not leaving it).
  const shown = (f: Field) =>
    (submitted || (touched[f] && (f !== "phone" || dialCodeOf(v.phone, DIAL_CODES) !== v.phone.replace(/\s/g, "")))) && errors[f]
      ? contactMessage(errors[f]!, isId) : undefined;
  const set = (f: keyof typeof v) => (value: string) => setV((s) => ({ ...s, [f]: value }));
  const blur = (f: Field) => () => setTouched((s) => ({ ...s, [f]: true }));
  const suggestion = suggestEmail(v.email);
  const dial = dialCodeOf(v.phone, DIAL_CODES);

  const labels: Record<Field, string> = {
    displayName: t("auth.fullName"), organization: t("auth.organization"), jobTitle: t("auth.jobTitle"), phone: t("auth.phone"),
    email: t("auth.email"), password: t("auth.password"), confirmPassword: t("auth.confirmPassword"), acceptedTerms: isId ? "Persetujuan" : "Agreement",
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setServerError(null);
    if (Object.keys(errors).length) return;
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: normalizeEmail(v.email),
      password: v.password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth?mode=signin`,
        data: {
          display_name: v.displayName.trim().replace(/\s+/g, " "),
          organization: v.organization.trim(),
          job_title: v.jobTitle.trim(),
          phone: normalizePhone(v.phone),
          terms_accepted_at: new Date().toISOString(),
        },
      },
    });
    setBusy(false);
    if (error) {
      const m = error.message.toLowerCase();
      setServerError(
        /already registered|already exists/.test(m)
          ? isId ? "Email ini sudah terdaftar. Silakan masuk, atau pakai Lupa kata sandi." : "This e-mail is already registered. Sign in, or use Forgot password."
          : /rate limit|too many|security purposes/.test(m)
            ? isId ? "Terlalu banyak percobaan. Tunggu beberapa menit." : "Too many attempts. Please wait a few minutes."
            : /password/.test(m)
              ? isId ? "Kata sandi ditolak karena terlalu lemah atau pernah bocor. Pilih yang lain." : "The password was rejected as weak or leaked. Choose another one."
              : error.message,
      );
      return;
    }
    if (data.session) return onSignedIn();
    setDone(t("auth.successSignUp"));
  }

  if (done) {
    return <div role="status" className="mt-6 rounded-lg border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{done}</div>;
  }

  const text = (f: "displayName" | "organization" | "jobTitle", placeholder: string, autoComplete: string) => (
    <div data-field={f}>
      <label htmlFor={`su-${f}`} className="block text-sm font-medium text-navy">{labels[f]}</label>
      <input id={`su-${f}`} value={v[f]} onChange={(e) => set(f)(e.target.value)} onBlur={blur(f)} placeholder={placeholder}
        autoComplete={autoComplete} maxLength={f === "organization" ? 150 : 100} aria-invalid={Boolean(shown(f))}
        className={`mt-1 ${base}${fieldErrorCls(shown(f))}`} />
      <FieldError msg={shown(f)} />
    </div>
  );

  return (
    <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
      {text("displayName", isId ? "Nama lengkap sesuai identitas" : "Your full name", "name")}
      {text("organization", isId ? "Nama instansi atau organisasi" : "Your institution or organization", "organization")}
      {text("jobTitle", isId ? "mis. Penyuluh Perikanan, Peneliti Kelautan" : "e.g. Marine Researcher, Fisheries Officer", "organization-title")}

      <div data-field="phone" onBlur={() => { if (v.phone.trim()) blur("phone")(); }}>
        <label className="block text-sm font-medium text-navy">{labels.phone}</label>
        <PhoneInput value={v.phone} onChange={(p) => { set("phone")(p); }} isId={isId}
          className={`mt-1${fieldErrorCls(shown("phone"))}`} />
        {shown("phone") ? <FieldError msg={shown("phone")} /> : <p className="mt-1 text-xs text-muted-foreground">{phoneLengthHint(dial ?? "+62", isId)}</p>}
      </div>

      <div data-field="email">
        <label htmlFor="su-email" className="block text-sm font-medium text-navy">{labels.email}</label>
        <input id="su-email" type="email" inputMode="email" autoComplete="email" value={v.email} onChange={(e) => set("email")(e.target.value)}
          onBlur={blur("email")} placeholder="nama@instansi.go.id" maxLength={254} aria-invalid={Boolean(shown("email"))}
          className={`mt-1 ${base}${fieldErrorCls(shown("email"))}`} />
        <FieldError msg={shown("email")} />
        {suggestion ? (
          <button type="button" onClick={() => set("email")(suggestion)} className="mt-1 text-xs font-medium text-marine underline cursor-pointer">
            {isId ? `Maksud Anda ${suggestion}?` : `Did you mean ${suggestion}?`}
          </button>
        ) : null}
      </div>

      <div data-field="password">
        <label htmlFor="su-password" className="block text-sm font-medium text-navy">{labels.password}</label>
        <PasswordInput id="su-password" value={v.password} onChange={(e) => set("password")(e.target.value)} onBlur={blur("password")}
          autoComplete="new-password" maxLength={72} aria-invalid={Boolean(shown("password"))} placeholder="••••••••"
          className="mt-1" inputClassName={`${base}${fieldErrorCls(shown("password"))}`} />
        {shown("password") ? <FieldError msg={shown("password")} /> : (
          <p className="mt-1 text-xs text-muted-foreground">{isId ? "Minimal 8 karakter, berisi huruf dan angka." : "At least 8 characters, with letters and numbers."}</p>
        )}
      </div>

      <div data-field="confirmPassword">
        <label htmlFor="su-confirm" className="block text-sm font-medium text-navy">{labels.confirmPassword}</label>
        <PasswordInput id="su-confirm" value={v.confirmPassword} onChange={(e) => set("confirmPassword")(e.target.value)} onBlur={blur("confirmPassword")}
          autoComplete="new-password" maxLength={72} aria-invalid={Boolean(shown("confirmPassword"))} placeholder="••••••••"
          className="mt-1" inputClassName={`${base}${fieldErrorCls(shown("confirmPassword"))}`} />
        <FieldError msg={shown("confirmPassword")} />
      </div>

      <div data-field="acceptedTerms">
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input id="su-terms" type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-border accent-marine" />
          <span>{t("auth.agreeTerms")}</span>
        </label>
        <FieldError msg={shown("acceptedTerms")} />
      </div>

      {submitted ? (
        <FieldErrorSummary
          errors={Object.fromEntries(Object.entries(errors).map(([k, key]) => [k, contactMessage(key, isId)]))}
          labels={labels}
          title={(n) => (isId ? `Perbaiki ${n} isian bertanda merah (klik untuk menuju ke isiannya):` : `Fix ${n} highlighted field(s) (click to jump to it):`)}
        />
      ) : null}
      {serverError ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">{serverError}</div>
      ) : null}
      <button type="submit" disabled={busy}
        className="w-full rounded-xl bg-marine px-4 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-marine/90 disabled:opacity-60 cursor-pointer">
        {busy ? t("auth.submitting") : t("auth.signUpBtn")}
      </button>
    </form>
  );
}

import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/lib/i18n";
import { PasswordInput } from "./PasswordInput";
import { useAdoptTypedValues } from "@/hooks/use-adopt-typed-values";
import { MIN_PASSWORD, resetErrorKey, resetRedirectUrl, validateNewPassword, validateResetEmail, type ResetErrorKey } from "@/lib/auth/password-reset";

const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-marine";
const input = `mt-1 ${field}`;
const button = "w-full rounded-xl bg-marine px-4 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-marine/90 disabled:opacity-60 cursor-pointer";

function useResetText() {
  const { t } = useLanguage();
  return (key: ResetErrorKey) => t(`auth.reset.${key}`);
}

function Notice({ kind, children }: { kind: "error" | "ok"; children: React.ReactNode }) {
  return (
    <div role={kind === "error" ? "alert" : "status"} className={kind === "error"
      ? "rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      : "rounded-lg border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"}>
      {children}
    </div>
  );
}

/** Step 1: ask for the e-mail and send the reset link. The answer never says whether the account exists. */
export function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const { t } = useLanguage();
  const text = useResetText();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ResetErrorKey | null>(null);
  const [sent, setSent] = useState(false);
  // /auth?mode=forgot is rendered on the server: keep an e-mail typed before the page finished loading.
  useAdoptTypedValues({ "reset-email": setEmail });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateResetEmail(email);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: resetRedirectUrl(window.location.origin) });
    setBusy(false);
    // Only a rate limit is shown; any other answer looks the same as success (no account guessing).
    if (err && resetErrorKey(err.message) === "tooManyRequests") return setError("tooManyRequests");
    setSent(true);
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
      {sent ? (
        <Notice kind="ok">{t("auth.reset.sent")}</Notice>
      ) : (
        <>
          <div>
            <label htmlFor="reset-email" className="block text-sm font-medium text-navy">{t("auth.email")}</label>
            <input id="reset-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com" className={input} aria-invalid={error === "emailInvalid"} />
          </div>
          {error ? <Notice kind="error">{text(error)}</Notice> : null}
          <button type="submit" disabled={busy} className={button}>{busy ? t("auth.submitting") : t("auth.reset.sendBtn")}</button>
        </>
      )}
      <button type="button" onClick={onBack} className="w-full text-center text-xs text-marine underline cursor-pointer">
        {t("auth.reset.backToSignIn")}
      </button>
    </form>
  );
}

/**
 * Step 2: the e-mail link signs the user in for recovery (Supabase reads the link and emits
 * PASSWORD_RECOVERY); the new password is set here, then other devices are signed out.
 */
export function ResetPasswordForm({ onDone }: { onDone: () => void }) {
  const { t } = useLanguage();
  const text = useResetText();
  const [ready, setReady] = useState<"waiting" | "yes" | "no">("waiting");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ResetErrorKey | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let settled = false;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        settled = true;
        setReady("yes");
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) { settled = true; setReady("yes"); }
    });
    // The link is read right after the page loads; without a session by then it was invalid or used.
    const timer = setTimeout(() => { if (!settled) setReady("no"); }, 4000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(timer); };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateNewPassword(password, confirm);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) {
      setBusy(false);
      return setError(resetErrorKey(err.message));
    }
    // Someone who knew the old password is signed out everywhere else.
    await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
    setBusy(false);
    setDone(true);
  }

  if (ready === "waiting") return <p className="mt-6 text-sm text-muted-foreground">{t("auth.reset.checkingLink")}</p>;
  if (ready === "no") {
    return (
      <div className="mt-6 space-y-4">
        <Notice kind="error">{text("linkInvalid")}</Notice>
        <button type="button" onClick={onDone} className={button}>{t("auth.reset.requestNew")}</button>
      </div>
    );
  }
  if (done) {
    return (
      <div className="mt-6 space-y-4">
        <Notice kind="ok">{t("auth.reset.done")}</Notice>
        <a href="/academy/learn" className={`${button} block text-center`}>{t("auth.reset.continue")}</a>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
      <div>
        <label htmlFor="new-password" className="block text-sm font-medium text-navy">{t("auth.reset.newPassword")}</label>
        <PasswordInput id="new-password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password}
          onChange={(e) => setPassword(e.target.value)} className="mt-1" inputClassName={field} aria-invalid={error === "passwordTooShort" || error === "weakPassword"} />
        <p className="mt-1 text-xs text-muted-foreground">{t("auth.reset.minHint")}</p>
      </div>
      <div>
        <label htmlFor="confirm-password" className="block text-sm font-medium text-navy">{t("auth.confirmPassword")}</label>
        <PasswordInput id="confirm-password" autoComplete="new-password" required value={confirm}
          onChange={(e) => setConfirm(e.target.value)} className="mt-1" inputClassName={field} aria-invalid={error === "passwordsMismatch"} />
      </div>
      {error ? <Notice kind="error">{text(error)}</Notice> : null}
      <button type="submit" disabled={busy} className={button}>{busy ? t("auth.submitting") : t("auth.reset.saveBtn")}</button>
    </form>
  );
}

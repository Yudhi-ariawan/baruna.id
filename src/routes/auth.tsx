import { createFileRoute, useNavigate, useSearch, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/lib/i18n";
import { ForgotPasswordForm, ResetPasswordForm } from "@/components/baruna/auth/PasswordResetForms";
import { PasswordInput } from "@/components/baruna/auth/PasswordInput";
import { SignUpForm } from "@/components/baruna/auth/SignUpForm";
import { useAdoptTypedValues } from "@/hooks/use-adopt-typed-values";

type Mode = "signin" | "signup" | "invite" | "forgot" | "reset";

const searchSchema = z.object({
  redirect: z.string().optional(),
  // forgot = ask for the reset link; reset = the e-mail link lands here (CATATAN_PERBAIKAN 2cu).
  mode: z.enum(["signin", "signup", "invite", "forgot", "reset"]).optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Sign in — BARUNA Academy" },
      { name: "description", content: "Sign in or create your BARUNA Academy learner account." },
      { property: "og:title", content: "Sign in — BARUNA Academy" },
      { property: "og:description", content: "Sign in or create your BARUNA Academy learner account." },
    ],
  }),
  component: AuthPage,
});

const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-marine";

function AuthPage() {
  const { redirect, mode: requestedMode } = useSearch({ from: "/auth" });
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [mode, setModeState] = useState<Mode>(requestedMode ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Typed before the page finished loading: keep it (otherwise sign-in sends an empty e-mail).
  useAdoptTypedValues({ "signin-email": setEmail, "signin-password": setPassword });

  // The address bar follows the form on screen, so a reload or shared link opens the same one.
  const setMode = (m: Mode) => {
    setError(null);
    setModeState(m);
    navigate({ to: "/auth", search: (prev) => ({ ...prev, mode: m }), replace: true });
  };
  const afterSignIn = () => navigate({ to: redirect ?? "/academy/learn" });

  useEffect(() => {
    // If already signed in, bounce to redirect.
    // The reset link signs the user in for recovery: stay here to set the new password.
    if (mode === "invite" || mode === "reset") return;
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) navigate({ to: redirect ?? "/academy/learn" });
    });
  }, [mode, navigate, redirect]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "invite") {
        if (password.length < 8) throw new Error(t("auth.reset.passwordTooShort"));
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        if (error) {
          // Supabase answers in English; the reader gets the page's language.
          // Many laptops behind one office IP share Supabase's per-IP sign-in limit.
          const rateLimited = error.status === 429 || /rate limit|too many/i.test(error.message);
          throw new Error(
            /invalid login credentials/i.test(error.message)
              ? t("auth.invalidCredentials")
              : rateLimited ? t("auth.rateLimited") : error.message,
          );
        }
      }
      afterSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.invalidCredentials"));
    } finally {
      setBusy(false);
    }
  }

  const shell = (title: string, subtitle: string, body: React.ReactNode) => (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-16">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-soft">
        <h1 className="font-display text-2xl font-extrabold text-navy">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        {body}
        <div className="mt-6 text-center text-xs text-muted-foreground">
          <Link to="/">← {t("common.back")} {t("nav.home")}</Link>
        </div>
      </div>
    </div>
  );

  if (mode === "forgot") return shell(t("auth.reset.forgotTitle"), t("auth.reset.forgotSubtitle"), <ForgotPasswordForm onBack={() => setMode("signin")} />);
  if (mode === "reset") return shell(t("auth.reset.resetTitle"), t("auth.reset.resetSubtitle"), <ResetPasswordForm onDone={() => setMode("forgot")} />);
  if (mode === "signup") {
    return shell(t("auth.signUpTitle"), t("auth.signUpSubtitle"), (
      <>
        <SignUpForm onSignedIn={afterSignIn} />
        <button type="button" onClick={() => setMode("signin")} className="mt-4 w-full text-center text-xs text-marine underline cursor-pointer">
          {t("auth.haveAccount")}
        </button>
      </>
    ));
  }

  const invite = mode === "invite";
  return shell(invite ? t("auth.inviteTitle") : t("auth.signInTitle"), invite ? t("auth.inviteSubtitle") : t("auth.signInSubtitle"), (
    <>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {!invite ? (
          <div>
            <label htmlFor="signin-email" className="block text-sm font-medium text-navy">{t("auth.email")}</label>
            <input id="signin-email" type="email" inputMode="email" autoComplete="email" required value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={`mt-1 ${field}`} />
          </div>
        ) : null}
        <div>
          <label htmlFor="signin-password" className="block text-sm font-medium text-navy">{t("auth.password")}</label>
          <PasswordInput id="signin-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••" autoComplete={invite ? "new-password" : "current-password"} className="mt-1" inputClassName={field} />
          {invite ? (
            <p className="mt-1 text-xs text-muted-foreground">{t("auth.reset.minHint")}</p>
          ) : (
            <button type="button" onClick={() => setMode("forgot")} className="mt-1.5 text-xs font-medium text-marine underline cursor-pointer">
              {t("auth.forgotLink")}
            </button>
          )}
        </div>
        {error && (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</div>
        )}
        <button type="submit" disabled={busy}
          className="w-full rounded-xl bg-marine px-4 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-marine/90 disabled:opacity-60 cursor-pointer">
          {busy ? t("auth.submitting") : invite ? t("auth.setPassBtn") : t("auth.signInBtn")}
        </button>
      </form>
      {!invite ? (
        <button type="button" onClick={() => setMode("signup")} className="mt-4 w-full text-center text-xs text-marine underline cursor-pointer">
          {t("auth.noAccount")}
        </button>
      ) : null}
    </>
  ));
}

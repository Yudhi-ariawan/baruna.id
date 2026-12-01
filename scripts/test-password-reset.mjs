// Forgotten password (CATATAN_PERBAIKAN 2cu).
//   1. Unit: input checks and Supabase error mapping (src/lib/auth/password-reset.ts).
//   2. Live: the recovery mechanism the e-mail link uses. A temporary @example.test account
//      gets a recovery link from the admin API (no e-mail is sent), the link's token is
//      verified as a "recovery" session, the password is changed, then: the new password
//      works, the old one does not, the token cannot be used twice, and another device that
//      was signed in is signed out (signOut scope "others"). The account is deleted afterwards.
// Run: npm run test:password-reset   (unit part only: --unit)
import { createClient } from "@supabase/supabase-js";
import { resetErrorKey, resetRedirectUrl, validateNewPassword, validateResetEmail } from "../src/lib/auth/password-reset.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };

console.log("\n== pemeriksaan isian");
check(validateResetEmail(" nama@contoh.go.id ") === null, "email valid (spasi diabaikan)");
check(validateResetEmail("bukan-email") === "emailInvalid" && validateResetEmail("") === "emailInvalid", "email tidak valid ditolak");
check(validateNewPassword("1234567", "1234567") === "passwordTooShort", "kurang dari 8 karakter ditolak");
check(validateNewPassword("rahasia-baru", "rahasia-bar") === "passwordsMismatch", "konfirmasi berbeda ditolak");
check(validateNewPassword("rahasia-baru", "rahasia-baru") === null, "kata sandi valid diterima");
check(resetRedirectUrl("https://baruna.example/") === "https://baruna.example/auth?mode=reset", "tautan kembali ke /auth?mode=reset");

console.log("\n== pesan error Supabase");
check(resetErrorKey("For security purposes, you can only request this after 42 seconds.") === "tooManyRequests", "batas permintaan");
check(resetErrorKey("Email rate limit exceeded") === "tooManyRequests", "batas email");
check(resetErrorKey("New password should be different from the old password.") === "samePassword", "kata sandi sama dengan lama");
check(resetErrorKey("Password is known to be weak and easy to guess") === "weakPassword", "kata sandi lemah");
check(resetErrorKey("Auth session missing!") === "linkInvalid" && resetErrorKey("Token has expired or is invalid") === "linkInvalid", "tautan kedaluwarsa / sesi tidak ada");
check(resetErrorKey("something else") === "generic" && resetErrorKey(undefined) === "generic", "lainnya: pesan umum");

if (!process.argv.includes("--unit")) {
  const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
  const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const stamp = Date.now(), email = `tdd-reset-${stamp}@example.test`;
  const OLD = `Lama-${stamp}-Aa1!`, NEW = `Baru-${stamp}-Bb2!`;
  const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  let userId = null;
  try {
    console.log("\n== mekanisme tautan reset (tanpa mengirim email)");
    const { data: u, error } = await svc.auth.admin.createUser({ email, password: OLD, email_confirm: true,
      user_metadata: { display_name: "TDD reset", organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
    if (error) throw new Error(error.message);
    userId = u.user.id;
    const otherDevice = client();
    const signed = await otherDevice.auth.signInWithPassword({ email, password: OLD });
    check(!signed.error, "perangkat lain masuk dengan kata sandi lama");

    const link = await svc.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: resetRedirectUrl("http://localhost:8080") } });
    const tokenHash = link.data?.properties?.hashed_token;
    check(!link.error && Boolean(tokenHash), `tautan pemulihan dibuat (${link.error?.message ?? "ok"})`);
    check(String(link.data?.properties?.redirect_to ?? "").includes("/auth?mode=reset") || String(link.data?.properties?.action_link ?? "").includes("mode%3Dreset"),
      `tautan mengarah ke /auth?mode=reset (${link.data?.properties?.redirect_to ?? "?"})`);

    const browser = client();
    const verified = await browser.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    check(!verified.error && Boolean(verified.data.session), `tautan dibuka: sesi pemulihan aktif (${verified.error?.message ?? "ok"})`);
    const again = await client().auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    check(Boolean(again.error), `tautan yang sama tidak bisa dipakai dua kali (${again.error?.message ?? "TIDAK DITOLAK"})`);

    const upd = await browser.auth.updateUser({ password: NEW });
    check(!upd.error, `kata sandi baru disimpan (${upd.error?.message ?? "ok"})`);
    const out = await browser.auth.signOut({ scope: "others" });
    check(!out.error, `perangkat lain dikeluarkan (${out.error?.message ?? "ok"})`);
    const stillThere = await otherDevice.auth.refreshSession();
    check(Boolean(stillThere.error) || !stillThere.data.session, `sesi perangkat lain tidak bisa diperpanjang lagi (${stillThere.error?.message ?? "MASIH AKTIF"})`);

    check(!(await client().auth.signInWithPassword({ email, password: NEW })).error, "masuk dengan kata sandi baru berhasil");
    check(Boolean((await client().auth.signInWithPassword({ email, password: OLD })).error), "kata sandi lama ditolak");
    const unknown = await client().auth.resetPasswordForEmail(`tidak-ada-${stamp}@example.test`, { redirectTo: resetRedirectUrl("http://localhost:8080") });
    check(!unknown.error || resetErrorKey(unknown.error.message) === "tooManyRequests",
      `email yang tidak terdaftar tidak membocorkan apa pun (${unknown.error?.message ?? "jawaban sama dengan sukses"})`);
  } catch (e) {
    bad++;
    console.log("  FAIL", e.message);
  } finally {
    if (userId) {
      const del = await svc.auth.admin.deleteUser(userId);
      console.log(del.error ? `Akun uji GAGAL dihapus: ${del.error.message}` : "Data uji tersisa: 0");
    }
  }
}
console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

// Unit test (no database): registration field rules (src/lib/forms/contact-validation.ts,
// CATATAN_PERBAIKAN 2cv). Run: npm run test:contact-validation
import {
  dialCodeOf, normalizeEmail, normalizePhone, phoneLengthHint, suggestEmail, validateEmail,
  validateNewAccountPassword, validatePersonName, validatePhone, validateText,
} from "../src/lib/forms/contact-validation.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };
const eq = (got, want, label) => check(got === want, `${label} -> ${want ?? "valid"}`, `(dapat ${got})`);
const DIAL = ["+62", "+60", "+65", "+63", "+66", "+84", "+61", "+64", "+81", "+82", "+86", "+91", "+1", "+44", "+33", "+49", "+31", "+47", "+673", "+670", "+675", "+234"];

console.log("\n== nama lengkap");
eq(validatePersonName("Barry Arya"), null, "Barry Arya");
eq(validatePersonName("Siti Nur'aini, S.Pi."), null, "gelar dan apostrof");
eq(validatePersonName("Jean-Luc Pêche"), null, "tanda hubung dan aksen");
eq(validatePersonName("   "), "required", "kosong");
eq(validatePersonName("B"), "nameShort", "satu huruf");
eq(validatePersonName("Barry 123"), "nameChars", "berisi angka");
eq(validatePersonName("<script>"), "nameChars", "simbol");
eq(validatePersonName("A".repeat(101)), "nameLong", "101 karakter");

console.log("\n== instansi / jabatan");
eq(validateText("LRPT", 150), null, "LRPT");
eq(validateText("", 150), "required", "kosong");
eq(validateText("X", 150), "textShort", "1 karakter");
eq(validateText("x".repeat(151), 150), "textLong", "151 karakter");

console.log("\n== email");
eq(validateEmail("Barry.Arya@Gmail.com "), null, "huruf besar dan spasi di ujung");
eq(validateEmail("nama@kkp.go.id"), null, "nama@kkp.go.id");
eq(validateEmail("nama+uji@sub.domain.co.id"), null, "plus dan subdomain");
eq(validateEmail(""), "required", "kosong");
eq(validateEmail("nama"), "emailFormat", "tanpa @");
eq(validateEmail("nama@gmail"), "emailFormat", "tanpa .com / domain akhir");
eq(validateEmail("nama@gmail.c"), "emailFormat", "domain akhir 1 huruf");
eq(validateEmail("nama@@gmail.com"), "emailFormat", "dua @");
eq(validateEmail("na ma@gmail.com"), "emailFormat", "spasi di tengah");
eq(validateEmail(".nama@gmail.com"), "emailFormat", "diawali titik");
eq(validateEmail("na..ma@gmail.com"), "emailFormat", "titik ganda");
eq(validateEmail("nama@-gmail.com"), "emailFormat", "domain diawali tanda hubung");
eq(validateEmail("nama@gmail.123"), "emailFormat", "domain akhir angka");
eq(validateEmail(`${"a".repeat(65)}@gmail.com`), "emailFormat", "bagian nama > 64");
eq(validateEmail("nama@gmial.com"), "emailTypo", "salah ketik gmial.com");
check(suggestEmail("Nama@Gmial.com") === "nama@gmail.com" && suggestEmail("nama@gmail.com") === null, "saran ejaan: nama@gmail.com");
check(normalizeEmail("  A@B.COM ") === "a@b.com", "email disimpan huruf kecil tanpa spasi");

console.log("\n== nomor telepon / WhatsApp");
eq(validatePhone("+62 812 3456 7890", DIAL), null, "Indonesia 11 angka");
eq(validatePhone("+62 812-345-678", DIAL), null, "Indonesia 9 angka dengan tanda hubung");
eq(validatePhone("+62", DIAL), "required", "hanya kode negara");
eq(validatePhone("", DIAL), "required", "kosong");
eq(validatePhone("+62 81234", DIAL), "phoneShort", "Indonesia terlalu pendek");
eq(validatePhone("+62 8123456789012", DIAL), "phoneLong", "Indonesia 13 angka");
eq(validatePhone("+62 212345678", DIAL), "phoneIdMobile", "Indonesia bukan nomor HP (diawali 2)");
eq(validatePhone("+62 812abc", DIAL), "phoneDigits", "berisi huruf");
eq(validatePhone("+65 9123 4567", DIAL), null, "Singapura 8 angka");
eq(validatePhone("+65 9123 456", DIAL), "phoneShort", "Singapura 7 angka");
eq(validatePhone("+60 12 345 6789", DIAL), null, "Malaysia 9 angka");
eq(validatePhone("+1 202 555 0123", DIAL), null, "Amerika 10 angka");
eq(validatePhone("+44 7911 123456", DIAL), null, "Inggris 10 angka");
eq(validatePhone("+234 803 123 4567", DIAL), null, "negara tanpa aturan khusus: 6-12 angka");
eq(validatePhone("0812345678", DIAL), "phoneCountry", "tanpa kode negara");
check(dialCodeOf("+673 712 3456", DIAL) === "+673" && dialCodeOf("+6281", DIAL) === "+62", "kode negara terpanjang yang cocok (+673 bukan +67)");
check(normalizePhone("+62 812-3456 7890") === "+6281234567890", "disimpan format internasional +6281234567890");
check(phoneLengthHint("+62", true).startsWith("9–12 angka") && phoneLengthHint("+65", false).startsWith("8 digits"), "petunjuk jumlah angka per negara");

console.log("\n== kata sandi");
eq(validateNewAccountPassword("rahasia123", "nama@gmail.com"), null, "huruf + angka 10 karakter");
eq(validateNewAccountPassword("abc12", ""), "passwordShort", "5 karakter");
eq(validateNewAccountPassword("abcdefgh", ""), "passwordLetterDigit", "tanpa angka");
eq(validateNewAccountPassword("12345678", ""), "passwordLetterDigit", "tanpa huruf");
eq(validateNewAccountPassword("a1".repeat(37), ""), "passwordLong", "74 karakter");
eq(validateNewAccountPassword("Nama1@Gmail.com", "nama1@gmail.com"), "passwordIsEmail", "sama dengan email");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

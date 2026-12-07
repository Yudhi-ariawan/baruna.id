// Unit test: skema pembayaran Course Offering (src/lib/academy/payment-scheme.ts, 3.3 hari 1).
// Run: npm run test:payment-scheme
import {
  paymentProfile,
  paymentPublicSummary,
  paymentSchemeErrors,
  payerFieldRules,
  payerPatchFor,
} from "../src/lib/academy/payment-scheme.ts";
import { billAmountText, billingErrorText, filterReportRows, paymentHold, paymentProofProblem, paymentProofType, reportCsvLines } from "../src/lib/academy/billing.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("Profil pembayaran per model");
const cohort = (r, extra = {}) => paymentProfile({ learning_model: "cohort_based", cohort_payment_responsibility: r, ...extra });
const sp = (m) => paymentProfile({ learning_model: "self_paced", self_paced_access_model: m });
let p = sp("free");
check(p.pricing === "free" && !p.requiresBilling && same(p.billedTo, []) && p.paymentFor === null, "mandiri gratis: tidak ada tagihan");
p = sp("paid");
check(p.pricing === "paid" && p.participantPays === "full" && same(p.billedTo, ["participant"]) && p.paymentFor === "enrolment", "mandiri berbayar: peserta ditagih untuk akses");
p = sp("free_to_learn");
check(p.pricing === "certificate_fee" && p.paymentFor === "certificate" && same(p.billedTo, ["participant"]), "gratis belajar: peserta ditagih hanya untuk sertifikat");
p = sp(null);
check(p.pricing === "to_be_determined" && !p.requiresBilling, "mandiri tanpa model akses: belum ditentukan");
p = cohort("participant");
check(p.pricing === "paid" && p.participantPays === "full" && same(p.billedTo, ["participant"]), "angkatan, peserta membayar");
p = cohort("institution");
check(p.pricing === "paid" && p.participantPays === "none" && same(p.billedTo, ["institution"]), "angkatan, instansi peserta yang ditagih");
p = cohort("sponsor_or_partner", { payer_name: "  FAO Indonesia " });
check(p.participantPays === "none" && same(p.billedTo, ["sponsor"]) && p.payerName === "FAO Indonesia", "angkatan, sponsor ditagih dengan nama yang dirapikan");
p = cohort("government_or_public_funding", { payer_name: "DIPA BPPSDM KP 2026" });
check(p.pricing === "free" && !p.requiresBilling && p.payerName === "DIPA BPPSDM KP 2026", "angkatan, dana pemerintah: gratis bagi peserta, tanpa tagihan");
p = cohort("cost_sharing", { payer_name: "Pemprov Maluku", participant_share_percent: 40 });
check(p.participantPays === "share" && same(p.billedTo, ["participant", "sponsor"]) && p.participantSharePercent === 40, "berbagi biaya: peserta dan pihak lain ditagih, porsi 40%");
p = cohort("to_be_determined");
check(p.pricing === "to_be_determined" && !p.requiresBilling && same(p.billedTo, []), "belum ditentukan: tidak bisa ditagih");
p = cohort("participant", { payer_name: "X", participant_share_percent: 30 });
check(p.payerName === null && p.participantSharePercent === null, "isian pembayar diabaikan bila tidak berlaku");
check(["participant", "institution", "sponsor_or_partner", "government_or_public_funding", "cost_sharing", "to_be_determined"]
  .every((r) => cohort(r).paymentFor !== "completion"), "pembayaran tidak pernah untuk kelulusan (Slide 22/24)");

console.log("Validasi isian (sama dengan _program_offering_problem)");
const err = (x) => paymentSchemeErrors({ learning_model: "cohort_based", ...x });
check(Boolean(err({ cohort_payment_responsibility: "sponsor_or_partner" }).payer_name), "sponsor tanpa nama ditolak");
check(Boolean(err({ cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov" }).participant_share_percent), "berbagi biaya tanpa porsi ditolak");
check(Boolean(err({ cohort_payment_responsibility: "cost_sharing", participant_share_percent: 40 }).payer_name), "berbagi biaya tanpa pihak lain ditolak");
for (const bad of [0, 100, 50.5, -1]) {
  check(Boolean(err({ cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov", participant_share_percent: bad }).participant_share_percent), `porsi ${bad} ditolak`);
}
check(same(err({ cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov", participant_share_percent: 1 }), {}), "porsi 1 diterima");
check(same(err({ cohort_payment_responsibility: "cost_sharing", payer_name: "Pemprov", participant_share_percent: 99 }), {}), "porsi 99 diterima");
check(Boolean(err({ cohort_payment_responsibility: "participant", payer_name: "X Y" }).payer_name), "nama pembayar untuk 'peserta membayar' ditolak");
check(Boolean(err({ cohort_payment_responsibility: "institution", payer_name: "Dinas KP" }).payer_name), "nama pembayar untuk 'instansi' ditolak (instansi tiap peserta)");
check(Boolean(err({ cohort_payment_responsibility: "participant", participant_share_percent: 40 }).participant_share_percent), "porsi di luar berbagi biaya ditolak");
check(same(err({ cohort_payment_responsibility: "government_or_public_funding" }), {}), "dana pemerintah tanpa sumber dana diterima (opsional)");
check(Boolean(err({ cohort_payment_responsibility: "sponsor_or_partner", payer_name: "x" }).payer_name), "nama 1 karakter ditolak");
check(Boolean(err({ cohort_payment_responsibility: "sponsor_or_partner", payer_name: "x".repeat(161) }).payer_name), "nama 161 karakter ditolak");
check(Boolean(paymentSchemeErrors({ learning_model: "self_paced", self_paced_access_model: "free", payer_name: "FAO" }).payer_name), "mandiri dengan nama pembayar ditolak");
check(same(err({ cohort_payment_responsibility: "sponsor_or_partner", payer_name: "   " }), err({ cohort_payment_responsibility: "sponsor_or_partner" })), "nama berisi spasi saja dianggap kosong");

console.log("Aturan kolom dan pembersihan saat penanggung diganti");
check(payerFieldRules("sponsor_or_partner").payerName === "required" && !payerFieldRules("sponsor_or_partner").share, "sponsor: nama wajib, tanpa porsi");
check(payerFieldRules("cost_sharing").payerName === "required" && payerFieldRules("cost_sharing").share, "berbagi biaya: nama dan porsi wajib");
check(payerFieldRules("government_or_public_funding").payerName === "optional", "dana pemerintah: sumber dana opsional");
check(same(payerPatchFor("participant"), { payer_name: null, participant_share_percent: null }), "ganti ke 'peserta': nama dan porsi dikosongkan");
check(same(payerPatchFor("sponsor_or_partner"), { participant_share_percent: null }), "ganti ke sponsor: nama dipertahankan, porsi dikosongkan");
check(same(payerPatchFor("cost_sharing"), {}), "ganti ke berbagi biaya: tidak ada yang dikosongkan");

console.log("Teks untuk peserta");
let s = paymentPublicSummary(cohort("cost_sharing", { payer_name: "Pemprov Maluku", participant_share_percent: 40 }));
check(s.label === "Cost sharing" && s.detail.includes("40%") && s.detail.includes("Pemprov Maluku covers 60%"), `berbagi biaya: ${s.detail}`);
check(s.short === "Cost sharing · You pay 40%", `kartu katalog (singkat): ${s.short}`);
check(paymentPublicSummary(cohort("participant")).short === "Paid", "kartu katalog untuk peserta membayar: Paid");
s = paymentPublicSummary(cohort("government_or_public_funding"));
check(s.label === "Free for participants", "dana pemerintah: Free for participants");
s = paymentPublicSummary(cohort("institution"));
check(/institution/i.test(s.label), "instansi: Paid by your institution");
s = paymentPublicSummary(cohort("participant"));
check(s.label === "Paid" && /does not affect your completion/.test(s.detail), "peserta membayar: pembayaran tidak memengaruhi kelulusan");
s = paymentPublicSummary(sp("free_to_learn"));
check(/certificate/i.test(s.label), "gratis belajar: biaya sertifikat");
s = paymentPublicSummary(cohort("to_be_determined"));
check(/to be confirmed/.test(s.label), "belum ditentukan: Cost to be confirmed");

console.log("Tagihan (billing.ts)");
check(billAmountText(null, "IDR") === "Menunggu tarif resmi" && /official tariff/.test(billAmountText(null, "IDR", "en")), "nominal kosong: menunggu tarif resmi");
check(billAmountText(1250000, "IDR") === "Rp 1.250.000", `nominal rupiah: ${billAmountText(1250000, "IDR")}`);
check(/migrasi 20261207020000/.test(billingErrorText('relation "public.payment_transactions" does not exist')), "tabel belum ada: arahkan ke migrasi");
check(/tidak menghasilkan tagihan/.test(billingErrorText("payment_not_required")), "offering gratis: pesan jelas");
check(/Muat ulang/.test(billingErrorText("payment_stale")), "data lama: minta muat ulang");

console.log("Berkas bukti bayar (sama dengan payment_proof_submit)");
const MB = 1024 * 1024;
check(paymentProofType({ name: "Bukti.PDF", type: "application/pdf", size: 1 })?.ext === "pdf", "PDF diterima (huruf besar juga)");
check(paymentProofType({ name: "transfer.jpeg", type: "image/jpeg", size: 1 })?.ext === "jpg" && paymentProofType({ name: "a.png", type: "", size: 1 })?.ext === "png", "JPG/JPEG/PNG diterima");
check(paymentProofType({ name: "bukti.docx", type: "", size: 1 }) === null && paymentProofType({ name: "pdf.exe", type: "application/pdf", size: 1 }) === null, "Word dan nama palsu ditolak");
check(paymentProofType({ name: "bukti.pdf", type: "image/png", size: 1 }) === null, "jenis berkas tidak cocok dengan nama ditolak");
check(paymentProofProblem({ name: "a.pdf", type: "application/pdf", size: 10 * MB }) === null && Boolean(paymentProofProblem({ name: "a.pdf", type: "application/pdf", size: 10 * MB + 1 })), "PDF maks 10 MB");
check(paymentProofProblem({ name: "a.jpg", type: "image/jpeg", size: 2 * MB }) === null && Boolean(paymentProofProblem({ name: "a.jpg", type: "image/jpeg", size: 2 * MB + 1 })), "gambar maks 2 MB");
check(Boolean(paymentProofProblem({ name: "a.pdf", type: "application/pdf", size: 0 })), "berkas kosong ditolak");
check(/diverifikasi Approver\/Admin lain/.test(billingErrorText("payment_self_verification_forbidden")), "verifikasi bukti sendiri: pesan empat mata");
check(/setelah pembayaran diverifikasi/.test(billingErrorText("payment_verification_required")), "akses belajar tertahan: pesan jelas");

console.log("Akses belajar menunggu lunas (sama dengan _payment_access_open)");
const share = { learning_model: "cohort_based", cohort_payment_responsibility: "cost_sharing", payer_name: "LRPT", participant_share_percent: 40 };
const mk = (payer_type, status) => ({ id: payer_type + status, reference: "BRN", status, payer_type, payer_name: null, share_percent: 50, amount: null, currency: "IDR", issued_at: "", updated_at: "" });
check(paymentHold(paymentProfile(share), []) === "not_billed", "berbayar, tagihan belum diterbitkan: tertahan (temuan uji manual)");
check(paymentHold(paymentProfile(share), [mk("participant", "verified")]) === "not_billed", "tagihan sponsor belum ada: tertahan");
check(paymentHold(paymentProfile(share), [mk("participant", "pending"), mk("sponsor", "verified")]) === "unpaid", "tagihan peserta belum dibayar: tertahan");
check(paymentHold(paymentProfile(share), [mk("participant", "paid"), mk("sponsor", "verified")]) === "verifying", "bukti peserta sedang diperiksa: tertahan");
check(paymentHold(paymentProfile(share), [mk("participant", "verified"), mk("sponsor", "verified")]) === null, "semua pihak lunas: terbuka");
check(paymentHold(paymentProfile(share), [mk("participant", "cancelled"), mk("participant", "verified"), mk("sponsor", "verified")]) === null, "tagihan batal yang diganti tagihan lunas: terbuka");
check(paymentHold(paymentProfile({ learning_model: "cohort_based", cohort_payment_responsibility: "government_or_public_funding" }), []) === null, "dana pemerintah: tidak pernah tertahan");
check(paymentHold(paymentProfile({ learning_model: "self_paced", self_paced_access_model: "free" }), undefined) === null, "mandiri gratis: tidak tertahan");
check(paymentHold(paymentProfile({ learning_model: "cohort_based", cohort_payment_responsibility: "to_be_determined" }), []) === null, "penanggung belum ditentukan: tidak tertahan (tidak bisa ditagih)");

console.log("Rekonsiliasi (pencarian dan CSV)");
const row = (o) => ({ id: "1", reference: "BRN-2026-000001", status: "verified", offeringCode: "uji-berbagi-biaya", offeringTitle: "Uji Berbagi Biaya", courseTitle: "Rumput Laut",
  participant: "Andi", payerType: "sponsor", payerName: "LRPT", paymentFor: "enrolment", sharePercent: 60, amount: null, currency: "IDR", payerReference: "TRX-001",
  issuedAt: "2026-12-07T02:00:00Z", paidAt: null, decidedAt: null, decisionNote: null, decidedBy: null, ...o });
const rows = [row({}), row({ id: "2", reference: "BRN-2026-000002", participant: "Budi", payerName: null, payerReference: null, paymentFor: "certificate", payerType: "participant" })];
check(filterReportRows(rows, "lrpt").length === 1 && filterReportRows(rows, "trx-001").length === 1 && filterReportRows(rows, "budi").length === 1, "cari pembayar, nomor transaksi, peserta");
check(filterReportRows(rows, "  ").length === 2 && filterReportRows(rows, "000002")[0].id === "2", "kosong = semua; cari nomor referensi");
const lines = reportCsvLines(rows, (d) => (d ? d.slice(0, 10) : ""));
check(lines.length === 3 && lines[0][0] === "Nomor referensi" && lines[1][1] === "Lunas (diverifikasi)" && lines[2][8] === "Biaya sertifikat" && lines[1][13] === "2026-12-07",
  "CSV: header, status, tujuan, dan tanggal dalam bahasa Indonesia");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

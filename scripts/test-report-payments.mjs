// Unit test: src/lib/reports/report-payments.ts (indikator pembayaran Laporan Manajemen,
// kurikulum 3.4, CATATAN 2dy). Run: npm run test:report-payments
import { computePaymentSummary, paymentCsvLines, rupiah } from "../src/lib/reports/report-payments.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const FROM = "2026-12-01T00:00:00+07:00", TO = "2026-12-31T23:59:59+07:00";
const NOW = Date.parse("2026-12-14T09:00:00+07:00");
const d = (s) => `2026-${s}+07:00`;
const row = (o) => ({ offeringId: "A", status: "pending", payerType: "participant", paymentFor: "enrolment", amount: null, issuedAt: d("12-02T08:00:00"), paidAt: null, decidedAt: null, ...o });

const rows = [
  // verified in period with amount; proof 10:00 → verified 14:00 (4 h)
  row({ status: "verified", amount: 500000, paidAt: d("12-03T10:00:00"), decidedAt: d("12-03T14:00:00") }),
  // verified in period without amount (tariff not set); proof → verified 10 h
  row({ status: "verified", amount: null, payerType: "institution", paidAt: d("12-04T08:00:00"), decidedAt: d("12-04T18:00:00") }),
  // verified BEFORE the period (issued and decided in November): not counted in the period
  row({ status: "verified", amount: 750000, issuedAt: d("11-20T08:00:00"), paidAt: d("11-21T08:00:00"), decidedAt: d("11-22T08:00:00") }),
  // certificate fee verified in period: 6 h
  row({ offeringId: "B", status: "verified", amount: 100000, paymentFor: "certificate", payerType: "sponsor", paidAt: d("12-05T08:00:00"), decidedAt: d("12-05T14:00:00") }),
  // awaiting verification, proof sent 3 days before NOW
  row({ offeringId: "B", status: "paid", amount: 200000, paidAt: d("12-11T08:00:00") }),
  // awaiting verification, proof sent today
  row({ status: "paid", paidAt: d("12-14T08:00:00") }),
  // unpaid
  row({ status: "pending", amount: 300000 }),
  // rejected (still rejected) in period
  row({ status: "rejected", paidAt: d("12-06T08:00:00"), decidedAt: d("12-07T08:00:00") }),
  // cancelled in period
  row({ status: "cancelled", decidedAt: d("12-08T08:00:00") }),
  // offering C: only an old, cancelled bill from November → left out of the programme list
  row({ offeringId: "C", status: "cancelled", issuedAt: d("11-02T08:00:00"), decidedAt: d("11-03T08:00:00") }),
];
const offerings = [
  { id: "A", code: "OFF-A", title: "Pelatihan A" },
  { id: "B", code: "OFF-B", title: "Pelatihan B" },
  { id: "C", code: "OFF-C", title: "Pelatihan C" },
];
const s = computePaymentSummary({ rows, offerings, fromIso: FROM, toIso: TO, now: NOW });

check(s.period.issued === 8, `tagihan terbit dalam periode menurut tanggal terbit (8; ${s.period.issued})`);
check(s.period.proofsSent === 6, `bukti dikirim dalam periode menurut tanggal kirim (6; ${s.period.proofsSent})`);
check(s.period.verified === 3, `diverifikasi dalam periode menurut tanggal keputusan, yang November tidak ikut (3; ${s.period.verified})`);
check(s.period.verifiedAmount === 600000 && s.period.verifiedWithoutAmount === 1, "nominal diverifikasi hanya dari tagihan bernominal; yang tanpa nominal dihitung terpisah");
check(s.period.medianVerifyHours === 6, `median waktu verifikasi (4, 6, 10 jam → 6; ${s.period.medianVerifyHours})`);
check(s.period.rejected === 1 && s.period.cancelled === 1, "ditolak dan dibatalkan dalam periode");
check(s.now.unpaid === 2 && s.now.awaiting === 2, "saat ini: belum dibayar (termasuk ditolak) 2, menunggu verifikasi 2");
check(s.now.awaitingOver2Days === 1, "menunggu verifikasi lebih dari 2 hari: 1 (yang dikirim 3 hari lalu)");
check(s.now.outstandingAmount === 500000, `nominal belum lunas = belum dibayar + menunggu verifikasi (300.000 + 200.000; ${s.now.outstandingAmount})`);
check(s.byPayer.find((p) => p.payerType === "participant").verified === 1 && s.byPayer.find((p) => p.payerType === "institution").verified === 1
  && s.byPayer.find((p) => p.payerType === "sponsor").verifiedAmount === 100000, "rincian per pembayar");
check(s.byPurpose.find((p) => p.paymentFor === "certificate").verified === 1 && s.byPurpose.find((p) => p.paymentFor === "enrolment").verified === 2, "rincian per tujuan (biaya pelatihan / sertifikat)");
check(s.programs.length === 2 && !s.programs.some((p) => p.code === "OFF-C"), "program tanpa kegiatan dan tanpa tunggakan tidak ditampilkan");
check(s.programs[0].code === "OFF-A" && s.programs[0].awaiting === 1 && s.programs[0].unpaid === 2, "program diurutkan dari yang paling banyak menunggu verifikasi, lalu belum dibayar");

const quick = computePaymentSummary({ rows: [row({ status: "verified", paidAt: d("12-03T10:00:00"), decidedAt: d("12-03T10:06:00") })], offerings, fromIso: FROM, toIso: TO, now: NOW });
check(quick.period.medianVerifyHours === 0.1, `verifikasi 6 menit tidak tampil 0 jam (0,1 jam; ${quick.period.medianVerifyHours})`);

const empty = computePaymentSummary({ rows: [], offerings: [], fromIso: FROM, toIso: TO, now: NOW });
check(empty.period.issued === 0 && empty.period.medianVerifyHours === null && empty.programs.length === 0, "tanpa tagihan: semua nol, tidak galat");

check(rupiah(1250000) === "Rp 1.250.000", "format rupiah");
const csv = paymentCsvLines(s, { from: "2026-12-01", to: "2026-12-31" });
check(csv[0][0] === "Indikator Pembayaran" && csv.some((l) => l[0] === "Menunggu verifikasi lebih dari 2 hari" && l[1] === 1), "CSV berisi indikator periode dan saat ini");
check(csv.some((l) => l[0] === "OFF-A" && l[1] === "Pelatihan A"), "CSV berisi rincian per program");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

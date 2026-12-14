// Payment indicators of the management report (kurikulum 3.4, Slide 46 "Payment Status",
// "Rekonsiliasi"; CATATAN_PERBAIKAN 2dy). Pure functions over payment_transactions rows
// the server read; tested by scripts/test-report-payments.mjs.
//
// Dates: issued_at (tagihan terbit), paid_at (bukti dikirim), decided_at (diverifikasi,
// ditolak, atau dibatalkan). A proof sent again after a rejection clears decided_at, so a
// rejection is counted only while the bill is still rejected.

export type PaymentRow = {
  offeringId: string;
  status: "pending" | "paid" | "verified" | "rejected" | "cancelled";
  payerType: "participant" | "institution" | "sponsor";
  paymentFor: "enrolment" | "certificate";
  amount: number | null;
  issuedAt: string;
  paidAt: string | null;
  decidedAt: string | null;
};
export type PaymentOffering = { id: string; code: string; title: string };

export type PaymentProgramRow = {
  code: string;
  title: string;
  issued: number;
  verified: number;
  verifiedAmount: number;
  /** Now. */
  unpaid: number;
  awaiting: number;
};

export type PaymentSummary = {
  period: {
    issued: number;
    proofsSent: number;
    verified: number;
    rejected: number;
    cancelled: number;
    /** Sum of verified bills that have an amount. */
    verifiedAmount: number;
    /** Verified bills without an amount (tariff not set yet). */
    verifiedWithoutAmount: number;
    /** Median hours from proof sent to verified, verified in the period. */
    medianVerifyHours: number | null;
  };
  now: {
    unpaid: number;
    awaiting: number;
    /** Awaiting verification for more than 2 days. */
    awaitingOver2Days: number;
    outstandingAmount: number;
  };
  byPayer: Array<{ payerType: PaymentRow["payerType"]; verified: number; verifiedAmount: number }>;
  byPurpose: Array<{ paymentFor: PaymentRow["paymentFor"]; verified: number; verifiedAmount: number }>;
  programs: PaymentProgramRow[];
};

const PAYERS: PaymentRow["payerType"][] = ["participant", "institution", "sponsor"];
const PURPOSES: PaymentRow["paymentFor"][] = ["enrolment", "certificate"];
const DAY_MS = 86_400_000;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
// Two decimals: a verification of a few minutes must not show as 0 (formatDuration shows minutes).
const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number | null) => (n === null || !Number.isFinite(n) ? 0 : n);

export function computePaymentSummary(input: {
  rows: PaymentRow[];
  offerings: PaymentOffering[];
  fromIso: string;
  toIso: string;
  now: number;
}): PaymentSummary {
  const lo = Date.parse(input.fromIso), hi = Date.parse(input.toIso);
  const inPeriod = (iso: string | null) => Boolean(iso) && Date.parse(iso!) >= lo && Date.parse(iso!) <= hi;
  const rows = input.rows;
  const verifiedIn = rows.filter((r) => r.status === "verified" && inPeriod(r.decidedAt));
  const sumAmount = (list: PaymentRow[]) => list.reduce((s, r) => s + money(r.amount), 0);

  const awaiting = rows.filter((r) => r.status === "paid");
  const unpaid = rows.filter((r) => r.status === "pending" || r.status === "rejected");

  const programs = input.offerings
    .map((o): PaymentProgramRow => {
      const mine = rows.filter((r) => r.offeringId === o.id);
      const v = mine.filter((r) => r.status === "verified" && inPeriod(r.decidedAt));
      return {
        code: o.code,
        title: o.title,
        issued: mine.filter((r) => inPeriod(r.issuedAt)).length,
        verified: v.length,
        verifiedAmount: sumAmount(v),
        unpaid: mine.filter((r) => r.status === "pending" || r.status === "rejected").length,
        awaiting: mine.filter((r) => r.status === "paid").length,
      };
    })
    .filter((p) => p.issued || p.verified || p.unpaid || p.awaiting)
    .sort((a, b) => b.awaiting - a.awaiting || b.unpaid - a.unpaid || b.issued - a.issued || a.title.localeCompare(b.title));

  return {
    period: {
      issued: rows.filter((r) => inPeriod(r.issuedAt)).length,
      proofsSent: rows.filter((r) => inPeriod(r.paidAt)).length,
      verified: verifiedIn.length,
      rejected: rows.filter((r) => r.status === "rejected" && inPeriod(r.decidedAt)).length,
      cancelled: rows.filter((r) => r.status === "cancelled" && inPeriod(r.decidedAt)).length,
      verifiedAmount: sumAmount(verifiedIn),
      verifiedWithoutAmount: verifiedIn.filter((r) => r.amount === null).length,
      medianVerifyHours: (() => {
        const hours = verifiedIn
          .filter((r) => r.paidAt && r.decidedAt)
          .map((r) => (Date.parse(r.decidedAt!) - Date.parse(r.paidAt!)) / 3_600_000)
          .filter((h) => h >= 0);
        const m = median(hours);
        return m === null ? null : round2(m);
      })(),
    },
    now: {
      unpaid: unpaid.length,
      awaiting: awaiting.length,
      awaitingOver2Days: awaiting.filter((r) => r.paidAt && input.now - Date.parse(r.paidAt) > 2 * DAY_MS).length,
      outstandingAmount: sumAmount([...unpaid, ...awaiting]),
    },
    byPayer: PAYERS.map((p) => {
      const v = verifiedIn.filter((r) => r.payerType === p);
      return { payerType: p, verified: v.length, verifiedAmount: sumAmount(v) };
    }),
    byPurpose: PURPOSES.map((p) => {
      const v = verifiedIn.filter((r) => r.paymentFor === p);
      return { paymentFor: p, verified: v.length, verifiedAmount: sumAmount(v) };
    }),
    programs,
  };
}

/** "Rp 1.250.000" (whole rupiah). */
export function rupiah(n: number): string {
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

export const PAYER_LABEL: Record<PaymentRow["payerType"], string> = { participant: "Peserta", institution: "Institusi", sponsor: "Sponsor" };
export const PURPOSE_LABEL: Record<PaymentRow["paymentFor"], string> = { enrolment: "Biaya pelatihan", certificate: "Biaya sertifikat" };

/** CSV lines of the payment section (csvTable in management-report.ts writes them). */
export function paymentCsvLines(s: PaymentSummary, period: { from: string; to: string }): Array<Array<string | number>> {
  return [
    ["Indikator Pembayaran"], ["Periode", `${period.from} s.d. ${period.to} (WIB)`], [],
    ["Dalam periode", "Jumlah"],
    ["Tagihan terbit", s.period.issued],
    ["Bukti bayar dikirim", s.period.proofsSent],
    ["Diverifikasi lunas", s.period.verified],
    ["Ditolak (masih ditolak)", s.period.rejected],
    ["Dibatalkan", s.period.cancelled],
    ["Nominal diverifikasi (Rp)", s.period.verifiedAmount],
    ["Lunas tanpa nominal (tarif belum ditetapkan)", s.period.verifiedWithoutAmount],
    ["Median waktu verifikasi (jam)", s.period.medianVerifyHours ?? ""],
    [],
    ["Saat ini", "Jumlah"],
    ["Belum dibayar (termasuk ditolak)", s.now.unpaid],
    ["Menunggu verifikasi", s.now.awaiting],
    ["Menunggu verifikasi lebih dari 2 hari", s.now.awaitingOver2Days],
    ["Nominal belum lunas (Rp)", s.now.outstandingAmount],
    [],
    ["Pembayar", "Diverifikasi (periode)", "Nominal (Rp)"],
    ...s.byPayer.map((p) => [PAYER_LABEL[p.payerType], p.verified, p.verifiedAmount]),
    [],
    ["Tujuan", "Diverifikasi (periode)", "Nominal (Rp)"],
    ...s.byPurpose.map((p) => [PURPOSE_LABEL[p.paymentFor], p.verified, p.verifiedAmount]),
    [],
    ["Kode", "Program", "Tagihan terbit (periode)", "Diverifikasi (periode)", "Nominal diverifikasi (Rp)", "Belum dibayar (sekarang)", "Menunggu verifikasi (sekarang)"],
    ...s.programs.map((p) => [p.code, p.title, p.issued, p.verified, p.verifiedAmount, p.unpaid, p.awaiting]),
  ];
}

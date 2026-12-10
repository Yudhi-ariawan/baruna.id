// Tagihan Course Offering (3.3 hari 2, Slide 46): types, labels and error texts shared by
// the console page, the course page and the tests. Rules live in migration 20261207020000.
import type { PaymentProfile } from "./payment-scheme";

export type BillStatus = "pending" | "paid" | "verified" | "rejected" | "cancelled";
export type BillPayerType = "participant" | "institution" | "sponsor";

export type BillItem = {
  id: string;
  reference: string;
  status: BillStatus;
  payerType: BillPayerType;
  payerName: string | null;
  paymentFor: "enrolment" | "certificate";
  sharePercent: number;
  amount: number | null;
  currency: string;
  participant: string | null;
  enrolmentStatus: string | null;
  issuedAt: string;
  paidAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  updatedAt: string;
  /** Proof of payment (3.3 hari 3, migration 20261207030000). */
  hasProof?: boolean;
  proofName?: string | null;
  payerReference?: string | null;
  paidBy?: string | null;
  decidedBy?: string | null;
  /** Sent the proof or is the billed participant: may not verify it (four eyes). */
  mine?: boolean;
};

export type BillableOffering = {
  id: string;
  code: string;
  title: string;
  courseTitle: string;
  status: string;
  profile: PaymentProfile;
  participants: number;
  bills: number;
};

export type BillsOverview = {
  canCancel: boolean;
  /** Approver/Admin (migration 20261207030000). */
  canVerify?: boolean;
  profile: PaymentProfile;
  payerName: string | null;
  unbilled: number;
  counts: Record<BillStatus, number>;
  items: BillItem[];
};

/** A participant's own bill on the course page (read through RLS). */
export type MyBill = {
  id: string;
  reference: string;
  status: BillStatus;
  payer_type: BillPayerType;
  payer_name: string | null;
  share_percent: number;
  amount: number | null;
  currency: string;
  issued_at: string;
  updated_at: string;
  /** "certificate": certificate fee of "Gratis belajar" (3.3 hari 4). */
  payment_for?: "enrolment" | "certificate";
  decision_note?: string | null;
  paid_at?: string | null;
  proof_name?: string | null;
  payer_reference?: string | null;
};

// Proof of payment files (same limits as the database, migration 20261207030000).
export const PAYMENT_PROOF_BUCKET = "payment-proofs";
export const PAYMENT_PROOF_PDF_MAX = 10 * 1024 * 1024;
export const PAYMENT_PROOF_IMAGE_MAX = 2 * 1024 * 1024;
type FileLike = { name: string; type: string; size: number };

/** Content type and extension the proof is stored with, or null when not allowed. */
export function paymentProofType(file: FileLike): { contentType: string; ext: "pdf" | "jpg" | "png" } | null {
  const name = file.name.toLowerCase();
  if (/\.pdf$/.test(name) && (file.type === "application/pdf" || file.type === "")) return { contentType: "application/pdf", ext: "pdf" };
  if (/\.jpe?g$/.test(name) && (file.type === "image/jpeg" || file.type === "")) return { contentType: "image/jpeg", ext: "jpg" };
  if (/\.png$/.test(name) && (file.type === "image/png" || file.type === "")) return { contentType: "image/png", ext: "png" };
  return null;
}

/** Why the proof file cannot be used (Indonesian / English), or null. */
export function paymentProofProblem(file: FileLike): { id: string; en: string } | null {
  const t = paymentProofType(file);
  if (!t) return { id: "Bukti bayar harus PDF, JPG, atau PNG.", en: "The proof must be a PDF, JPG or PNG file." };
  if (file.size < 1) return { id: "Berkas kosong.", en: "The file is empty." };
  if (t.ext === "pdf" && file.size > PAYMENT_PROOF_PDF_MAX) return { id: "Ukuran PDF maksimal 10 MB.", en: "PDF files can be at most 10 MB." };
  if (t.ext !== "pdf" && file.size > PAYMENT_PROOF_IMAGE_MAX) return { id: "Ukuran gambar maksimal 2 MB.", en: "Images can be at most 2 MB." };
  return null;
}

/**
 * True while the participant waits for staff: a proof is being verified ("paid"), or
 * (expectBill) the offering bills the enrolment but no bill has been issued yet. The bill
 * panel re-checks by itself meanwhile (CATATAN 2dv).
 */
export function waitingOnBilling(bills: MyBill[] | undefined, expectBill = false): boolean {
  const open = (bills ?? []).filter((b) => b.status !== "cancelled");
  return open.some((b) => b.status === "paid") || (expectBill && open.length === 0);
}

/**
 * Why learning is held for this participant, or null when it is open. Same rule as
 * public._payment_access_open (migration 20261207040000): an offering that bills the
 * enrolment opens only when EVERY billed party has a verified bill for the participant.
 * Takes paymentProfile(offering) so this file stays free of runtime imports.
 */
export function paymentHold(p: PaymentProfile, bills: MyBill[] | undefined): null | "not_billed" | "unpaid" | "verifying" {
  if (!p.requiresBilling || p.paymentFor !== "enrolment") return null;
  const open = (bills ?? []).filter((b) => b.status !== "cancelled");
  const verified = (party: BillPayerType) => open.some((b) => b.payer_type === party && b.status === "verified");
  if (p.billedTo.every(verified)) return null;
  if (!bills || p.billedTo.some((party) => !open.some((b) => b.payer_type === party))) return "not_billed";
  if (open.some((b) => b.status === "pending" || b.status === "rejected")) return "unpaid";
  return "verifying";
}

/** One row of the reconciliation report (payment_transactions_report, migration 20261207050000). */
export type ReportRow = {
  id: string;
  reference: string;
  status: BillStatus;
  offeringCode: string;
  offeringTitle: string;
  courseTitle: string;
  participant: string | null;
  payerType: BillPayerType;
  payerName: string | null;
  paymentFor: "enrolment" | "certificate";
  sharePercent: number;
  amount: number | null;
  currency: string;
  payerReference: string | null;
  issuedAt: string;
  paidAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  decidedBy: string | null;
};
export type PaymentReport = {
  total: number;
  truncated: boolean;
  byStatus: Partial<Record<BillStatus, { count: number; amount: number | null }>>;
  byPayer: Partial<Record<BillPayerType, number>>;
  byPurpose: Partial<Record<"enrolment" | "certificate", number>>;
  rows: ReportRow[];
};

export const BILL_PURPOSE_LABEL = { enrolment: "Pendaftaran", certificate: "Biaya sertifikat" } as const;
export const BILL_PURPOSE_PUBLIC = { enrolment: "Participation fee", certificate: "Certificate fee" } as const;

/** Rows matching a free-text search (reference, participant, payer, offering, transaction number). */
export function filterReportRows(rows: ReportRow[], query: string): ReportRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) =>
    [r.reference, r.participant, r.payerName, r.offeringCode, r.offeringTitle, r.courseTitle, r.payerReference]
      .some((v) => (v ?? "").toLowerCase().includes(q)),
  );
}

/** Table for the CSV export of the reconciliation (one header row, one row per bill). */
export function reportCsvLines(rows: ReportRow[], dateText: (iso: string | null) => string): Array<Array<string | number>> {
  return [
    ["Nomor referensi", "Status", "Kode offering", "Offering", "Course", "Peserta", "Ditagihkan ke", "Nama pembayar", "Tujuan",
      "Porsi (%)", "Nominal", "Mata uang", "No. transaksi", "Diterbitkan", "Bukti dikirim", "Diputuskan", "Diputuskan oleh", "Catatan"],
    ...rows.map((r) => [
      r.reference, BILL_STATUS_LABEL[r.status], r.offeringCode, r.offeringTitle, r.courseTitle, r.participant ?? "",
      BILL_PAYER_LABEL[r.payerType], r.payerName ?? "", BILL_PURPOSE_LABEL[r.paymentFor], r.sharePercent,
      r.amount ?? "", r.currency, r.payerReference ?? "", dateText(r.issuedAt), dateText(r.paidAt), dateText(r.decidedAt),
      r.decidedBy ?? "", r.decisionNote ?? "",
    ]),
  ];
}

/** Console (Indonesian). */
export const BILL_STATUS_LABEL: Record<BillStatus, string> = {
  pending: "Menunggu pembayaran",
  paid: "Bukti dikirim",
  verified: "Lunas (diverifikasi)",
  rejected: "Bukti ditolak",
  cancelled: "Dibatalkan",
};
export const BILL_PAYER_LABEL: Record<BillPayerType, string> = {
  participant: "Peserta",
  institution: "Instansi peserta",
  sponsor: "Sponsor / pihak lain",
};

/** Course page (English, like the rest of the page). */
export const BILL_STATUS_PUBLIC: Record<BillStatus, string> = {
  pending: "Awaiting payment",
  paid: "Payment proof sent",
  verified: "Paid (verified)",
  rejected: "Payment proof rejected",
  cancelled: "Cancelled",
};
export const BILL_PAYER_PUBLIC: Record<BillPayerType, string> = {
  participant: "You",
  institution: "Your institution",
  sponsor: "Sponsor",
};

/** "Rp 1.250.000" or the reason there is no amount yet. */
export function billAmountText(amount: number | null, currency: string, lang: "id" | "en" = "id"): string {
  if (amount === null || amount === undefined) {
    return lang === "id" ? "Menunggu tarif resmi" : "Set when the official tariff applies";
  }
  const n = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(amount);
  return currency === "IDR" ? `Rp ${n}` : `${currency} ${n}`;
}

const ERRORS: Record<string, string> = {
  forbidden: "Akun ini tidak punya hak untuk tagihan.",
  authentication_required: "Sesi login berakhir. Masuk kembali.",
  payment_offering_not_found: "Course Offering tidak ditemukan.",
  payment_not_required:
    "Offering ini tidak menghasilkan tagihan (gratis bagi peserta, dana pemerintah, atau penanggung biaya belum ditentukan).",
  payment_certificate_billing_later: "Biaya sertifikat (Gratis belajar) ditagih bersama sertifikat, belum dari halaman ini.",
  payment_note_required: "Tuliskan alasan pembatalan (minimal 5 karakter).",
  payment_note_too_long: "Alasan maksimal 2.000 karakter.",
  payment_not_found: "Tagihan tidak ditemukan.",
  payment_stale: "Tagihan baru saja berubah di perangkat lain. Muat ulang lalu ulangi.",
  payment_not_cancellable: "Hanya tagihan yang belum dibayar atau buktinya ditolak yang bisa dibatalkan.",
  payment_status_transition_invalid: "Perubahan status tagihan itu tidak diizinkan.",
  payment_field_immutable: "Data pokok tagihan tidak bisa diubah.",
  payment_verified_final: "Tagihan yang sudah lunas tidak bisa diubah.",
  payment_amount_locked: "Nominal tidak bisa diubah setelah bukti pembayaran dikirim.",
  payment_proof_not_expected: "Bukti hanya bisa dikirim untuk tagihan yang menunggu pembayaran atau buktinya ditolak.",
  payment_proof_invalid: "Berkas bukti tidak valid: harus PDF (maks 10 MB) atau JPG/PNG (maks 2 MB), dan sudah selesai diunggah.",
  payment_proof_under_review: "Bukti sedang diperiksa. Bukti baru bisa dikirim setelah bukti ini ditolak.",
  payment_reference_too_long: "Nomor transaksi maksimal 120 karakter.",
  payment_decision_invalid: "Keputusan tidak dikenal.",
  payment_not_awaiting_verification: "Tagihan ini tidak sedang menunggu verifikasi.",
  payment_self_verification_forbidden: "Bukti yang Anda kirim sendiri (atau tagihan Anda sendiri) harus diverifikasi Approver/Admin lain.",
  payment_verification_required: "Akses belajar terbuka setelah pembayaran diverifikasi. Kirim bukti bayar di panel tagihan.",
  payment_status_invalid: "Status tagihan tidak dikenal.",
  payment_period_invalid: "Tanggal akhir tidak boleh sebelum tanggal awal.",
};

export function billingErrorText(message: string): string {
  if (/payment_transactions|payment_bills_|payment_billable_offerings/.test(message) && /does not exist|Could not find|schema cache/.test(message)) {
    return "Fitur tagihan membutuhkan migrasi 20261207020000. Jalankan supabase/check_migrations.sql.";
  }
  // The most specific code wins ("payment_self_verification_forbidden" also contains "forbidden").
  const code = Object.keys(ERRORS)
    .filter((k) => message.includes(k))
    .sort((a, b) => b.length - a.length)[0];
  return code ? ERRORS[code] : message;
}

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
};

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
};

export function billingErrorText(message: string): string {
  if (/payment_transactions|payment_bills_|payment_billable_offerings/.test(message) && /does not exist|Could not find|schema cache/.test(message)) {
    return "Fitur tagihan membutuhkan migrasi 20261207020000. Jalankan supabase/check_migrations.sql.";
  }
  const code = Object.keys(ERRORS).find((k) => message.includes(k));
  return code ? ERRORS[code] : message;
}

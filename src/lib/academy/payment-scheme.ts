// ============================================================================
// Skema pembayaran Course Offering (3.3 hari 1; Slide 46 "Tetapkan Payer / Skema
// Pembayaran", Slide 22/24 "payment terpisah dan tidak menentukan kelulusan").
// ----------------------------------------------------------------------------
// Satu aturan untuk: formulir admin, halaman course (peserta), dan tagihan
// (3.3 hari 2). Sama persis dengan public.offering_payment_profile di migrasi
// 20261207010000; uji test:payment-scheme membandingkan keduanya.
// Tidak ada nominal/tarif di sini: tarif PNBP menunggu keputusan mentor.
// ============================================================================
import type { CohortPaymentResponsibility, SelfPacedAccessModel } from "@/lib/learning/classification";

export type PaymentPricing = "free" | "paid" | "certificate_fee" | "to_be_determined";
/** What the participant personally pays. */
export type ParticipantPays = "none" | "full" | "share" | "certificate" | "unknown";
/** Who receives a bill (3.3 hari 2). "institution" = the participant's own agency. */
export type BilledParty = "participant" | "institution" | "sponsor";

export type PaymentSchemeInput = {
  learning_model?: "self_paced" | "cohort_based" | string | null;
  self_paced_access_model?: SelfPacedAccessModel | string | null;
  cohort_payment_responsibility?: CohortPaymentResponsibility | string | null;
  payer_name?: string | null;
  participant_share_percent?: number | null;
};

export type PaymentProfile = {
  pricing: PaymentPricing;
  participantPays: ParticipantPays;
  billedTo: BilledParty[];
  /** Payment unlocks enrolment/access, or only the certificate. Never completion (Slide 22/24). */
  paymentFor: "enrolment" | "certificate" | null;
  requiresBilling: boolean;
  payerName: string | null;
  participantSharePercent: number | null;
};

const clean = (s?: string | null) => {
  const t = (s ?? "").trim();
  return t === "" ? null : t;
};

/** Pure rule; mirrors public.offering_payment_profile (migration 20261207010000). */
export function paymentProfile(p: PaymentSchemeInput): PaymentProfile {
  const payerName = clean(p.payer_name);
  const share = p.participant_share_percent ?? null;
  const base = { payerName: null as string | null, participantSharePercent: null as number | null };
  if (p.learning_model === "self_paced") {
    if (p.self_paced_access_model === "paid") {
      return { ...base, pricing: "paid", participantPays: "full", billedTo: ["participant"], paymentFor: "enrolment", requiresBilling: true };
    }
    if (p.self_paced_access_model === "free_to_learn") {
      return { ...base, pricing: "certificate_fee", participantPays: "certificate", billedTo: ["participant"], paymentFor: "certificate", requiresBilling: true };
    }
    if (p.self_paced_access_model === "free") {
      return { ...base, pricing: "free", participantPays: "none", billedTo: [], paymentFor: null, requiresBilling: false };
    }
    return { ...base, pricing: "to_be_determined", participantPays: "unknown", billedTo: [], paymentFor: null, requiresBilling: false };
  }
  switch (p.cohort_payment_responsibility) {
    case "participant":
      return { ...base, pricing: "paid", participantPays: "full", billedTo: ["participant"], paymentFor: "enrolment", requiresBilling: true };
    case "institution":
      return { ...base, pricing: "paid", participantPays: "none", billedTo: ["institution"], paymentFor: "enrolment", requiresBilling: true };
    case "sponsor_or_partner":
      return { pricing: "paid", participantPays: "none", billedTo: ["sponsor"], paymentFor: "enrolment", requiresBilling: true, payerName, participantSharePercent: null };
    case "government_or_public_funding":
      // Funded by the state budget: free for the participant, nothing to bill.
      return { pricing: "free", participantPays: "none", billedTo: [], paymentFor: null, requiresBilling: false, payerName, participantSharePercent: null };
    case "cost_sharing":
      return { pricing: "paid", participantPays: "share", billedTo: ["participant", "sponsor"], paymentFor: "enrolment", requiresBilling: true, payerName, participantSharePercent: share };
    default:
      return { ...base, pricing: "to_be_determined", participantPays: "unknown", billedTo: [], paymentFor: null, requiresBilling: false };
  }
}

export const PAYER_NAME_MIN = 2;
export const PAYER_NAME_MAX = 160;

/** Which extra fields a responsibility uses. */
export function payerFieldRules(responsibility?: string | null) {
  return {
    payerName: responsibility === "sponsor_or_partner" || responsibility === "cost_sharing"
      ? ("required" as const)
      : responsibility === "government_or_public_funding"
        ? ("optional" as const)
        : ("none" as const),
    share: responsibility === "cost_sharing",
  };
}

/** Clears the payer fields a responsibility does not use (when the responsibility changes). */
export function payerPatchFor(responsibility: string | null): { payer_name?: null; participant_share_percent?: null } {
  const rules = payerFieldRules(responsibility);
  return {
    ...(rules.payerName === "none" ? { payer_name: null } : {}),
    ...(rules.share ? {} : { participant_share_percent: null }),
  };
}

/** Same checks as _program_offering_problem (migration 20261207010000). Keys are payload fields. */
export function paymentSchemeErrors(p: PaymentSchemeInput): Partial<Record<"payer_name" | "participant_share_percent", string>> {
  const e: Partial<Record<"payer_name" | "participant_share_percent", string>> = {};
  const name = clean(p.payer_name);
  const share = p.participant_share_percent;
  const rules = p.learning_model === "cohort_based" ? payerFieldRules(p.cohort_payment_responsibility) : { payerName: "none" as const, share: false };
  if (rules.payerName === "required" && !name) {
    e.payer_name = p.cohort_payment_responsibility === "cost_sharing"
      ? "Tulis pihak yang menanggung sisa biaya (instansi/sponsor)."
      : "Tulis nama sponsor atau mitra yang membayar.";
  } else if (name && rules.payerName === "none") {
    e.payer_name = "Nama pembayar hanya untuk sponsor/mitra, dana pemerintah, atau berbagi biaya. Kosongkan kolom ini.";
  } else if (name && (name.length < PAYER_NAME_MIN || name.length > PAYER_NAME_MAX)) {
    e.payer_name = `Nama pembayar ${PAYER_NAME_MIN}–${PAYER_NAME_MAX} karakter.`;
  }
  if (rules.share) {
    if (share === null || share === undefined) e.participant_share_percent = "Isi porsi yang dibayar peserta (1–99%).";
    else if (!Number.isInteger(share) || share < 1 || share > 99) e.participant_share_percent = "Porsi peserta harus bilangan bulat 1–99 (%).";
  } else if (share !== null && share !== undefined) {
    e.participant_share_percent = "Porsi peserta hanya untuk skema berbagi biaya. Kosongkan kolom ini.";
  }
  return e;
}

/**
 * Participant-facing summary (English, like the course pages): label + sentence for the
 * course page, and a short form for catalog cards ("Cost sharing · You pay 40%").
 */
export function paymentPublicSummary(profile: PaymentProfile): { label: string; detail: string; short: string } {
  const s = paymentSummaryText(profile);
  const pct = profile.participantSharePercent;
  return { ...s, short: profile.participantPays === "share" && pct ? `${s.label} · You pay ${pct}%` : s.label };
}

function paymentSummaryText(profile: PaymentProfile): { label: string; detail: string } {
  switch (profile.pricing) {
    case "free":
      return {
        label: "Free for participants",
        detail: profile.payerName ? `Funded by ${profile.payerName}. No payment is needed.` : "No payment is needed to join.",
      };
    case "certificate_fee":
      return { label: "Free to learn, certificate fee", detail: "Learning is free. A fee applies only if you want the certificate." };
    case "to_be_determined":
      return { label: "Cost to be confirmed", detail: "The funding arrangement for this offering has not been confirmed yet." };
    default:
      break;
  }
  if (profile.participantPays === "full") return { label: "Paid", detail: "Participants pay the participation fee. Payment does not affect your completion." };
  if (profile.participantPays === "share") {
    const other = profile.payerName ?? "a partner";
    const pct = profile.participantSharePercent;
    return {
      label: "Cost sharing",
      detail: pct ? `You pay ${pct}% of the fee; ${other} covers ${100 - pct}%.` : `The fee is shared between participants and ${other}.`,
    };
  }
  if (profile.billedTo.includes("institution")) {
    return { label: "Paid by your institution", detail: "The participation fee is billed to your institution, not to you." };
  }
  return { label: "Sponsored", detail: profile.payerName ? `The fee is covered by ${profile.payerName}.` : "The fee is covered by a sponsor." };
}

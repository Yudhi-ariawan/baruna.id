// Payer of a cohort offering's payment scheme (3.3 hari 1, Slide 46 "Tetapkan Payer /
// Skema Pembayaran"): sponsor name / source of funds and the participant share for cost
// sharing, plus a preview of what participants read on the course page.
import type { OfferingPayload } from "@/lib/academy/programs.functions";
import { PAYER_NAME_MAX, payerFieldRules, paymentProfile, paymentPublicSummary } from "@/lib/academy/payment-scheme";
import { errCls, type FieldErrors } from "./programValidation";
import { FieldError } from "./FieldError";

const input = "mt-1 w-full rounded-lg border border-border px-2 py-1.5 text-sm disabled:bg-slate-50";
const label = "block text-xs font-semibold text-navy";

const PAYER_LABEL: Record<string, { text: string; placeholder: string }> = {
  sponsor_or_partner: { text: "Nama sponsor/mitra yang membayar", placeholder: "mis. FAO Indonesia" },
  cost_sharing: { text: "Pihak yang menanggung sisa biaya", placeholder: "mis. Pemerintah Provinsi Maluku" },
  government_or_public_funding: { text: "Sumber dana (opsional)", placeholder: "mis. DIPA BPPSDM KP 2026" },
};

export function PaymentSchemeFields({
  value,
  set,
  disabled,
  shareLocked,
  errors,
}: {
  value: OfferingPayload;
  set: (patch: Partial<OfferingPayload>) => void;
  disabled: boolean;
  /** The participant share is fixed once the offering has applicants. */
  shareLocked: boolean;
  errors: FieldErrors;
}) {
  const rules = payerFieldRules(value.cohort_payment_responsibility);
  const payer = PAYER_LABEL[value.cohort_payment_responsibility ?? ""];
  const share = value.participant_share_percent;
  const summary = value.cohort_payment_responsibility ? paymentPublicSummary(paymentProfile(value)) : null;
  return (
    <>
      {rules.payerName !== "none" && payer ? (
        <label className={label}>
          {payer.text}
          <input className={`${input} ${errCls(errors.payer_name)}`} data-field="payer_name" value={value.payer_name ?? ""} disabled={disabled}
            maxLength={PAYER_NAME_MAX} placeholder={payer.placeholder}
            onChange={(e) => set({ payer_name: e.target.value || null })} />
          <FieldError msg={errors.payer_name} />
        </label>
      ) : null}
      {rules.share ? (
        <label className={label}>
          Porsi dibayar peserta (%)
          <input type="number" min={1} max={99} step={1} className={`${input} max-w-[10rem] ${errCls(errors.participant_share_percent)}`}
            data-field="participant_share_percent" disabled={disabled || shareLocked} value={share ?? ""}
            onChange={(e) => set({ participant_share_percent: e.target.value === "" ? null : Number(e.target.value) })} />
          {typeof share === "number" && share >= 1 && share <= 99 ? (
            <span className="mt-1 block font-normal text-muted-foreground">
              Sisa {100 - share}% ditanggung {value.payer_name?.trim() || "pihak di atas"}.
            </span>
          ) : null}
          <FieldError msg={errors.participant_share_percent} />
        </label>
      ) : null}
      {summary ? <PaymentSummaryNote value={value} /> : null}
    </>
  );
}

/** What participants read about the cost on the course page (cohort and self-paced alike). */
export function PaymentSummaryNote({ value }: { value: OfferingPayload }) {
  const summary = paymentPublicSummary(paymentProfile(value));
  return (
    <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground/80 sm:col-span-2" data-field="payment_summary">
      <span className="font-semibold text-navy">Yang dilihat peserta di halaman course:</span> {summary.label}. {summary.detail}
      <span className="mt-1 block text-muted-foreground">Tarif belum ditetapkan (menunggu ketentuan PNBP); tagihan dibuat terpisah dan tidak menentukan kelulusan.</span>
    </p>
  );
}

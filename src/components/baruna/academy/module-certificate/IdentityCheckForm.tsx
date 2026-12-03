import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Eye, FileText, Loader2, Send } from "lucide-react";
import { FieldError } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import { PANGKAT_GOLONGAN_OPTIONS } from "@/lib/academy/participant-biodata.types";
import {
  CERTIFICATE_IDENTITY_FIELDS,
  IDENTITY_LABEL,
  identityEdits,
  identityFormErrors,
  type CertificateIdentity,
  type CertificateIdentityField,
} from "@/lib/learning/module-certificate";

/** Same order as the account profile form (Nama; NIP, Pangkat; Tempat, Tanggal lahir; Instansi, Jabatan). */
const FIELD_ORDER: CertificateIdentityField[] = ["nama", "nip", "pangkatGolongan", "tempatLahir", "tanggalLahir", "instansiUnitKerja", "jabatan"];
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-marine focus:ring-1 focus:ring-marine";

/**
 * Periksa identitas sebelum mengajukan sertifikat. Isian berasal dari biodata resmi;
 * perubahan disimpan ke biodata/profil akun lalu dipakai untuk sertifikat.
 */
export function IdentityCheckForm({
  identity,
  fixNote,
  submitting,
  onSubmit,
  onCancel,
  onChange,
  onPreviewPdf,
}: {
  identity: CertificateIdentity | null;
  /** Catatan Approver bila diminta memperbaiki data. */
  fixNote: string | null;
  submitting: boolean;
  onSubmit: (edits: Partial<Record<CertificateIdentityField, string>>) => void;
  onCancel?: () => void;
  /** Kolom yang diubah (untuk pratinjau langsung). */
  onChange?: (edits: Partial<Record<CertificateIdentityField, string>>) => void;
  /** Buka PDF pratinjau dengan isian sekarang (belum disimpan). */
  onPreviewPdf?: (form: Record<CertificateIdentityField, string>) => void;
}) {
  const [form, setForm] = useState<Record<CertificateIdentityField, string>>(() =>
    Object.fromEntries(CERTIFICATE_IDENTITY_FIELDS.map((k) => [k, String(identity?.[k] ?? "")])) as Record<CertificateIdentityField, string>,
  );
  const [tried, setTried] = useState(false);
  const errors = tried ? identityFormErrors(form) : {};
  const edits = identityEdits(identity, form);
  const changedCount = Object.keys(edits).length;
  const editsKey = JSON.stringify(edits);
  useEffect(() => {
    onChange?.(edits);
    // edits is represented by its JSON string
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editsKey]);

  if (!identity) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="flex items-center gap-1.5 font-bold"><AlertTriangle className="h-4 w-4" /> Biodata peserta belum ada</p>
        <p className="mt-1 text-xs">Sertifikat memakai identitas dari biodata resmi Anda. Lengkapi biodata dulu, lalu kembali ke halaman ini.</p>
        <Link to="/academy/daftar-peserta" className="mt-3 inline-flex rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white">
          Lengkapi Biodata Peserta
        </Link>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.keys(identityFormErrors(form)).length) return;
        // A stored rank outside the profile list must be replaced before submitting.
        if (!(PANGKAT_GOLONGAN_OPTIONS as readonly string[]).includes(form.pangkatGolongan)) {
          document.querySelector<HTMLElement>("[data-field=\"pangkatGolongan\"] select")?.focus();
          return;
        }
        onSubmit(edits);
      }}
    >
      {fixNote && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          <b>Approver meminta perbaikan data:</b> {fixNote}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {FIELD_ORDER.map((k) => {
          const cls = `mt-1 ${inp}${fieldErrorCls(errors[k])}${edits[k] !== undefined ? " border-marine bg-marine/5" : ""}`;
          // The same list as the profile and biodata forms; a stored value outside it is
          // still shown (so nothing silently changes) and must be replaced.
          const legacyRank = k === "pangkatGolongan" && form[k] && !(PANGKAT_GOLONGAN_OPTIONS as readonly string[]).includes(form[k]);
          return (
            <label key={k} className={`block text-xs font-semibold text-navy ${k === "nama" ? "sm:col-span-2" : ""}`} data-field={k}>
              {IDENTITY_LABEL[k]}
              {k === "pangkatGolongan" ? (
                <select value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} className={cls}>
                  <option value="">-- Pilih Pangkat / Golongan --</option>
                  {legacyRank ? <option value={form[k]}>{form[k]} (tidak ada di daftar)</option> : null}
                  {PANGKAT_GOLONGAN_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : (
                <input
                  type={k === "tanggalLahir" ? "date" : "text"}
                  value={form[k]}
                  onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                  maxLength={k === "instansiUnitKerja" ? 200 : 160}
                  className={cls}
                />
              )}
              <FieldError msg={errors[k] ?? (legacyRank ? "Pilih pangkat/golongan dari daftar." : undefined)} />
            </label>
          );
        })}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {changedCount > 0
          ? `${changedCount} kolom diubah. Perubahan akan disimpan ke biodata dan profil akun Anda, lalu dipakai di sertifikat ini dan sertifikat berikutnya.`
          : "Pastikan nama (beserta gelar), NIP, dan tanggal lahir sudah benar. Setelah disetujui, identitas di sertifikat tidak berubah lagi."}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => document.getElementById("certificate-preview")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-semibold text-navy hover:bg-muted"
        >
          <Eye className="h-3.5 w-3.5" /> Lihat pratinjau
        </button>
        {onPreviewPdf && (
          <button
            type="button"
            onClick={() => {
              setTried(true);
              if (Object.keys(identityFormErrors(form)).length) return;
              onPreviewPdf(form);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-marine/40 px-4 py-2 text-xs font-semibold text-marine hover:bg-marine/5"
          >
            <FileText className="h-3.5 w-3.5" /> Pratinjau PDF
          </button>
        )}
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted">
            Batal
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50"
        >
          {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {changedCount > 0 ? "Simpan perubahan & ajukan sertifikat" : "Data sudah benar, ajukan sertifikat"}
        </button>
      </div>
    </form>
  );
}

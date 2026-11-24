// Profile Claim parts of the Join form (Slide 37, migration 20261124020000): the banner
// naming the profile being claimed, and the claim statement + proof of identity that
// the database requires before the claim enters Verifikasi Expert.
import { BadgeCheck, ShieldCheck } from "lucide-react";
import { ExpertDocumentUpload } from "@/components/baruna/experts/ExpertDocumentUpload";
import type { ExpertApplicationDocument } from "@/lib/experts/application.types";

export const CLAIM_STATEMENT_MIN = 20;

export function ClaimBanner({ profileName, canCancel, onCancel, isId }: { profileName: string; canCancel: boolean; onCancel: () => void; isId: boolean }) {
  return (
    <div className="mt-6 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-marine/40 bg-marine/5 p-4 text-xs text-navy">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 font-display text-sm font-bold"><BadgeCheck className="h-4 w-4 text-marine" /> {isId ? "Klaim profil" : "Profile claim"}: {profileName}</p>
        <p className="mt-1 leading-relaxed text-muted-foreground">
          {isId
            ? "Data profil itu sudah dimuat ke formulir. Periksa dan lengkapi, lalu isi pernyataan klaim dan bukti identitas di langkah Dokumen. Setelah diverifikasi, akun Anda ditautkan ke profil tersebut (alamat dan riwayatnya tetap)."
            : "That profile's data is loaded into the form. Check and complete it, then add the claim statement and proof of identity in the Documents step. Once verified, your account is linked to that profile (its address and history stay)."}
        </p>
      </div>
      {canCancel && (
        <button type="button" onClick={onCancel} className="shrink-0 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-muted">
          {isId ? "Bukan saya, daftar sebagai profil baru" : "Not me, register as a new profile"}
        </button>
      )}
    </div>
  );
}

export function ClaimEvidenceSection({
  statement,
  onStatement,
  file,
  stored,
  onFile,
  onRemoveStored,
  isId,
}: {
  statement: string;
  onStatement: (v: string) => void;
  file: File | null;
  stored: ExpertApplicationDocument | null;
  onFile: (file: File | null) => void;
  onRemoveStored: () => void;
  isId: boolean;
}) {
  const short = statement.trim().length < CLAIM_STATEMENT_MIN;
  return (
    <section className="mt-5 rounded-2xl border-2 border-marine/40 bg-marine/5 p-5">
      <h3 className="flex items-center gap-2 font-display text-sm font-bold text-navy"><ShieldCheck className="h-4 w-4 text-marine" /> {isId ? "Bukti klaim profil (wajib)" : "Profile claim evidence (required)"}</h3>
      <label htmlFor="claimStatement" className="mt-3 block text-xs font-bold uppercase tracking-wide text-muted-foreground">
        {isId ? "Pernyataan klaim" : "Claim statement"} <span className="text-destructive">*</span>
      </label>
      <textarea
        id="claimStatement"
        value={statement}
        onChange={(e) => onStatement(e.target.value)}
        maxLength={2000}
        rows={3}
        placeholder={isId ? "Contoh: Saya peneliti di BRSDM KKP sejak 2015; profil ini memuat jabatan dan bidang saya." : "e.g. I have been a researcher at BRSDM KKP since 2015; this profile shows my position and field."}
        className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-marine focus:ring-1 focus:ring-marine"
      />
      <p className={`mt-1 text-[11px] ${short ? "text-amber-700" : "text-muted-foreground"}`}>
        {isId ? `Minimal ${CLAIM_STATEMENT_MIN} karakter (${statement.trim().length}/2000).` : `At least ${CLAIM_STATEMENT_MIN} characters (${statement.trim().length}/2000).`}
      </p>
      <div className="mt-3">
        <ExpertDocumentUpload
          label={isId ? "Bukti identitas / afiliasi (kartu pegawai, surat tugas, dsb.)" : "Proof of identity / affiliation (staff card, assignment letter, etc.)"}
          file={file}
          stored={stored}
          onFile={onFile}
          onRemoveStored={onRemoveStored}
          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
          helperText={isId ? "PDF maks. 10 MB atau gambar maks. 2 MB. Hanya dilihat tim verifikator." : "PDF max 10 MB or image max 2 MB. Seen only by the verification team."}
        />
      </div>
    </section>
  );
}

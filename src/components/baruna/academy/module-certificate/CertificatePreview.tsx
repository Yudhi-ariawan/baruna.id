import { Award, CheckCircle2, Clock } from "lucide-react";
import { formatTanggalIndo, numberToIndonesianWords } from "@/lib/certificate";
import type { CertificateIdentity, CertificateIdentityField } from "@/lib/learning/module-certificate";

/**
 * Tampilan sertifikat (STTP) dari identitas yang diajukan peserta. Sebelum disetujui
 * tampil sebagai PRATINJAU tanpa nomor; setelah disetujui memakai nomor dari server.
 */
export function CertificatePreview({
  identity,
  moduleTitle,
  hours,
  certificateNumber,
  issuedAt,
  changed = [],
}: {
  identity: CertificateIdentity;
  moduleTitle: string;
  hours: number;
  /** null = belum terbit (pratinjau). */
  certificateNumber: string | null;
  issuedAt: string | null;
  /** Kolom yang diubah peserta tetapi belum disimpan (diberi tanda). */
  changed?: CertificateIdentityField[];
}) {
  const rows: Array<[string, string, CertificateIdentityField]> = [
    ["Nama", identity.nama || "-", "nama"],
    ["NIP", identity.nip || "-", "nip"],
    ["Tempat Lahir", identity.tempatLahir || "-", "tempatLahir"],
    ["Tanggal Lahir", formatTanggalIndo(identity.tanggalLahir) || "-", "tanggalLahir"],
    ["Pangkat/ Gol. Ruang", identity.pangkatGolongan || "-", "pangkatGolongan"],
    ["Jabatan", identity.jabatan || "-", "jabatan"],
    ["Instansi", identity.instansiUnitKerja || "-", "instansiUnitKerja"],
  ];
  const issued = Boolean(certificateNumber);
  return (
    <div className="relative mx-auto max-w-2xl overflow-hidden rounded-2xl border-2 border-navy/20 bg-card p-6 text-left shadow-card sm:p-8">
      {!issued && (
        <span className="absolute right-3 top-3 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
          Pratinjau — belum terbit
        </span>
      )}
      <div className="border-b border-border pb-4 text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-700">
          <Award className="h-7 w-7" />
        </div>
        <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-navy sm:text-xl">Surat Tanda Tamat Pelatihan</h3>
        <p className="mt-0.5 font-mono text-xs font-semibold text-muted-foreground">
          Nomor : {certificateNumber ?? "(terbit setelah disetujui)"}
        </p>
      </div>
      <div className="my-5 flex flex-col items-start gap-4 rounded-xl border border-border/80 bg-muted/20 p-4 sm:flex-row sm:gap-6">
        <div className="mx-auto shrink-0 sm:mx-0">
          <div className="h-36 w-28 overflow-hidden rounded border border-navy/30 bg-red-600">
            {identity.fotoUrl ? (
              <img src={identity.fotoUrl} alt="Pas foto peserta" className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full w-full place-items-center p-2 text-center text-white">
                <p className="text-[10px] font-bold uppercase tracking-wider">Pas Foto</p>
              </div>
            )}
          </div>
        </div>
        <dl className="w-full flex-1 space-y-1.5 text-xs">
          {rows.map(([k, v, f]) => (
            <div key={k} className={`grid grid-cols-12 gap-1 rounded py-0.5 ${changed.includes(f) ? "bg-marine/10 px-1" : ""}`}>
              <dt className="col-span-5 font-medium text-muted-foreground sm:col-span-4">{k}</dt>
              <dd className="col-span-7 font-semibold text-navy sm:col-span-8">
                : {v}
                {changed.includes(f) ? <span className="ml-1.5 rounded bg-marine px-1 py-0.5 text-[9px] font-bold uppercase text-white">diubah</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="my-4 text-center">
        <p className="text-xs text-foreground/80">Telah mengikuti pengembangan kompetensi melalui pelatihan :</p>
        <h4 className="mt-1 font-display text-base font-bold text-navy">{moduleTitle}</h4>
        <p className="mt-1 text-xs text-muted-foreground">
          metode full e-learning meliputi {hours} ({numberToIndonesianWords(hours)}) jam pelajaran (JP).
        </p>
      </div>
      <div className="mt-4 flex flex-col items-center justify-between gap-2 border-t border-border pt-4 text-xs sm:flex-row">
        {issued ? (
          <span className="flex items-center gap-1 font-bold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> Terbit {issuedAt ? formatTanggalIndo(issuedAt.slice(0, 10)) : ""} · dapat diverifikasi
          </span>
        ) : (
          <span className="flex items-center gap-1 font-semibold text-amber-700">
            <Clock className="h-3.5 w-3.5" /> Terbit setelah disetujui Approver/Admin
          </span>
        )}
      </div>
    </div>
  );
}

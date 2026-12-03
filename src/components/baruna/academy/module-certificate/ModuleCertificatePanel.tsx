import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Award, Clock, Download, ExternalLink, Eye, Loader2, Pencil, ShieldCheck, UserCheck } from "lucide-react";
import { barunaToast } from "@/lib/downloads";
import { downloadCertificatePdf, formatTanggalIndo, openCertificatePdf, type CertificateData } from "@/lib/certificate";
import { getMyModuleCertificate, submitModuleCertificate } from "@/lib/learning/module-certificate.functions";
import type { CertificateIdentity, CertificateIdentityField } from "@/lib/learning/module-certificate";
import { CertificatePreview } from "./CertificatePreview";
import { IdentityCheckForm } from "./IdentityCheckForm";

/** Data PDF sertifikat dari identitas; certNo/issuedAt kosong = pratinjau sebelum terbit. */
function certificateData(id: CertificateIdentity, moduleTitle: string, hours: number, certNo: string | null, issuedAt: string | null): CertificateData {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://baruna.kkp.go.id";
  return {
    name: id.nama,
    country: "Indonesia",
    program: moduleTitle,
    dates: issuedAt ? formatTanggalIndo(issuedAt.slice(0, 10)) : "Pratinjau — belum terbit",
    certNo: certNo ?? "PRATINJAU — BELUM TERBIT",
    verifyUrl: certNo ? `${origin}/academy/certification?verify=${encodeURIComponent(certNo)}` : `${origin}/academy/certification`,
    nip: id.nip,
    tempatLahir: id.tempatLahir,
    tanggalLahir: id.tanggalLahir,
    pangkatGolongan: id.pangkatGolongan,
    jabatan: id.jabatan,
    instansi: id.instansiUnitKerja,
    workUnit: id.instansiUnitKerja,
    photoUrl: id.fotoUrl ?? null,
    learningHours: hours,
  };
}

const Steps = ({ at }: { at: 1 | 2 | 3 }) => (
  <ol className="mb-5 grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
    {["1. Periksa identitas", "2. Persetujuan Approver/Admin", "3. Sertifikat terbit"].map((t, i) => (
      <li key={t} className={`rounded-lg px-2 py-1.5 text-center ${i + 1 < at ? "bg-emerald-100 text-emerald-800" : i + 1 === at ? "bg-marine text-white" : "bg-muted text-muted-foreground"}`}>
        {t}
      </li>
    ))}
  </ol>
);

/**
 * Tab 5 modul mandiri (PB-ACA-05, Slide 24): lulus kuis → periksa identitas →
 * persetujuan Approver/Admin → sertifikat terbit dari server (nomor unik,
 * identitas dibekukan, bisa diverifikasi).
 */
export function ModuleCertificatePanel({
  moduleId,
  moduleTitle,
  hours,
  passingScore,
  onOpenQuiz,
}: {
  moduleId: string;
  moduleTitle: string;
  hours: number;
  passingScore: number;
  onOpenQuiz: () => void;
}) {
  const qc = useQueryClient();
  const loadFn = useServerFn(getMyModuleCertificate);
  const submitFn = useServerFn(submitModuleCertificate);
  const [editing, setEditing] = useState(false);
  // What the participant is typing, shown live in the preview before submitting.
  const [draft, setDraft] = useState<Partial<Record<CertificateIdentityField, string>>>({});
  const key = ["module-certificate", moduleId];
  const q = useQuery({ queryKey: key, queryFn: () => loadFn({ data: { moduleId } }), staleTime: 10_000, refetchOnWindowFocus: true });
  const submitM = useMutation({
    mutationFn: (edits: Partial<Record<CertificateIdentityField, string>>) =>
      submitFn({ data: { moduleId, edits: Object.keys(edits).length ? edits : undefined } }),
    onSuccess: (r) => {
      setEditing(false);
      barunaToast(
        r.identityChanged
          ? "Biodata diperbarui dan sertifikat diajukan. Menunggu persetujuan Approver/Admin."
          : "Sertifikat diajukan. Menunggu persetujuan Approver/Admin.",
      );
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["my-participant-biodata"] });
    },
    onError: (e) => barunaToast(e instanceof Error ? e.message : String(e)),
  });

  if (q.isLoading) {
    return <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Memuat status sertifikat…</p>;
  }
  if (q.isError) {
    return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{q.error instanceof Error ? q.error.message : String(q.error)}</p>;
  }
  const c = q.data!;

  if (!c.passed) {
    return (
      <div className="py-10 text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground"><Award className="h-7 w-7" /></div>
        <h2 className="font-display text-lg font-bold text-navy">Sertifikat belum tersedia</h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
          Lulus kuis akhir dengan nilai minimal <strong>{passingScore}%</strong>, lalu periksa identitas Anda dan ajukan sertifikat untuk disetujui.
        </p>
        <button type="button" onClick={onOpenQuiz} className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-bold text-white hover:bg-marine/90">
          Buka Kuis Akhir <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const identity: CertificateIdentity | null = c.status === "approved" ? c.submittedIdentity : c.currentIdentity ?? c.submittedIdentity;
  const showForm = c.status === "none" || c.status === "data_fix" || editing;

  if (c.status === "approved" && c.submittedIdentity && c.certificateNumber) {
    const id = c.submittedIdentity;
    const data = certificateData(id, moduleTitle, hours, c.certificateNumber, c.issuedAt);
    return (
      <div>
        <Steps at={3} />
        <div className="mb-5 text-center">
          <h2 className="font-display text-xl font-extrabold text-navy">Sertifikat Anda sudah terbit</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Disetujui {c.decidedAt ? formatTanggalIndo(c.decidedAt.slice(0, 10)) : ""}. Identitas di sertifikat ini dibekukan saat disetujui.
          </p>
        </div>
        <CertificatePreview identity={id} moduleTitle={moduleTitle} hours={hours} certificateNumber={c.certificateNumber} issuedAt={c.issuedAt} />
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={() => { downloadCertificatePdf(data); barunaToast("Sertifikat diunduh."); }}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-xs font-bold text-white hover:bg-emerald-700">
            <Download className="h-4 w-4" /> Unduh Sertifikat (PDF)
          </button>
          <button type="button" onClick={() => openCertificatePdf(data)}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 bg-card px-5 py-3 text-xs font-bold text-emerald-700 hover:bg-emerald-50">
            <ExternalLink className="h-4 w-4" /> Buka di Tab Baru
          </button>
          <a href={data.verifyUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-3 text-xs font-bold text-navy hover:bg-muted">
            <ShieldCheck className="h-4 w-4" /> Cek Verifikasi
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Steps at={c.status === "pending_review" && !editing ? 2 : 1} />
      {showForm ? (
        <div className="space-y-6">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-navy"><UserCheck className="h-5 w-5 text-marine" /> Periksa identitas untuk sertifikat</h2>
            <p className="mb-4 mt-1 text-xs text-muted-foreground">
              Selamat, Anda lulus dengan nilai <b>{c.score ?? "-"}%</b>. Identitas di bawah ini akan tercetak di sertifikat. Perbaiki bila ada yang salah,
              lalu ajukan. Sertifikat terbit setelah disetujui Approver/Admin.
            </p>
            <IdentityCheckForm
              key={`${c.status}-${c.submittedAt ?? "new"}`}
              identity={identity}
              fixNote={c.status === "data_fix" ? c.decisionNote : null}
              submitting={submitM.isPending}
              onSubmit={(edits) => submitM.mutate(edits)}
              onCancel={editing ? () => { setEditing(false); setDraft({}); } : undefined}
              onChange={setDraft}
              onPreviewPdf={(form) => identity && openCertificatePdf(certificateData({ ...identity, ...form }, moduleTitle, hours, null, null))}
            />
          </div>
          {identity && (
            <div id="certificate-preview">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Eye className="h-3.5 w-3.5" />
                {Object.keys(draft).length
                  ? `Pratinjau sesuai isian di atas — ${Object.keys(draft).length} kolom diubah, belum disimpan`
                  : "Pratinjau sesuai isian di atas"}
              </p>
              <CertificatePreview
                identity={{ ...identity, ...draft }}
                changed={Object.keys(draft) as CertificateIdentityField[]}
                moduleTitle={moduleTitle}
                hours={hours}
                certificateNumber={null}
                issuedAt={null}
              />
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="mx-auto max-w-2xl rounded-xl border border-marine/30 bg-marine/5 p-4 text-sm text-navy">
            <p className="flex items-center gap-2 font-bold"><Clock className="h-4 w-4" /> Menunggu persetujuan Approver/Admin</p>
            <p className="mt-1 text-xs">
              Diajukan {c.submittedAt ? formatTanggalIndo(c.submittedAt.slice(0, 10)) : ""}. Anda akan menerima notifikasi saat sertifikat terbit
              atau bila ada data yang perlu diperbaiki.
            </p>
            <button type="button" onClick={() => setEditing(true)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-marine/40 px-3 py-1.5 text-xs font-semibold text-marine hover:bg-marine/10">
              <Pencil className="h-3.5 w-3.5" /> Perbaiki data yang diajukan
            </button>
          </div>
          {c.submittedIdentity && (
            <div className="mt-5">
              <CertificatePreview identity={c.submittedIdentity} moduleTitle={moduleTitle} hours={hours} certificateNumber={null} issuedAt={null} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

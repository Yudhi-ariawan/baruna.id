import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Award, Clock, Download, ExternalLink, Loader2, Pencil, ShieldCheck, UserCheck } from "lucide-react";
import { barunaToast } from "@/lib/downloads";
import { refreshWhileWaiting } from "@/lib/live/refresh-while-waiting";
import { downloadCertificatePdf, formatTanggalIndo, openCertificatePdf, type CertificateData } from "@/lib/certificate";
import { getMyModuleCertificate, submitModuleCertificate } from "@/lib/learning/module-certificate.functions";
import { IDENTITY_LABEL, type CertificateIdentity, type CertificateIdentityField } from "@/lib/learning/module-certificate";
import { CertificatePreview } from "./CertificatePreview";
import { IdentityCheckForm } from "./IdentityCheckForm";
import { CertificateFeedbackPrompt } from "./CertificateFeedbackPrompt";

const SUBMITTED_ORDER: CertificateIdentityField[] = ["nama", "nip", "pangkatGolongan", "tempatLahir", "tanggalLahir", "instansiUnitKerja", "jabatan"];

/** Data PDF sertifikat yang SUDAH TERBIT (nomor resmi dari server). Tidak ada PDF sebelum disetujui. */
function certificateData(id: CertificateIdentity, moduleTitle: string, hours: number, certNo: string, issuedAt: string | null): CertificateData {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://baruna.kkp.go.id";
  return {
    name: id.nama,
    country: "Indonesia",
    program: moduleTitle,
    dates: issuedAt ? formatTanggalIndo(issuedAt.slice(0, 10)) : "",
    certNo,
    verifyUrl: `${origin}/academy/certification?verify=${encodeURIComponent(certNo)}`,
    nip: id.nip,
    tempatLahir: id.tempatLahir,
    tanggalLahir: id.tanggalLahir,
    pangkatGolongan: id.pangkatGolongan,
    jabatan: id.jabatan,
    instansi: id.instansiUnitKerja,
    workUnit: id.instansiUnitKerja,
    photoUrl: id.fotoUrl ?? null,
    learningHours: hours,
    serverIssued: true,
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
  const key = ["module-certificate", moduleId];
  const q = useQuery({
    queryKey: key,
    queryFn: () => loadFn({ data: { moduleId } }),
    staleTime: 10_000,
    // Waiting for the Approver/Admin: the certificate appears without pressing refresh.
    ...refreshWhileWaiting<Awaited<ReturnType<typeof loadFn>>>((c) => c.status === "pending_review"),
  });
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

  // The feedback popup sits at the same place in every state, so a certificate approved
  // while the participant is typing (the page re-checks every 15 s) does not close it
  // and lose the text (CATATAN 2dw).
  const waiting = q.data?.status === "pending_review" && !editing;
  const withFeedback = (body: ReactNode) => (
    <>
      {body}
      <CertificateFeedbackPrompt waiting={waiting} moduleId={moduleId} />
    </>
  );

  if (q.isLoading) {
    return withFeedback(<p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Memuat status sertifikat…</p>);
  }
  if (q.isError) {
    return withFeedback(<p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{q.error instanceof Error ? q.error.message : String(q.error)}</p>);
  }
  const c = q.data!;

  if (!c.passed) {
    return withFeedback(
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
    // Title and JP frozen at issuance; a later module revision does not change this certificate.
    const issuedTitle = c.issuedModuleTitle ?? moduleTitle;
    const issuedHours = c.issuedHours ?? hours;
    const data = certificateData(id, issuedTitle, issuedHours, c.certificateNumber, c.issuedAt);
    return withFeedback(
      <div>
        <Steps at={3} />
        <div className="mb-5 text-center">
          <h2 className="font-display text-xl font-extrabold text-navy">Sertifikat Anda sudah terbit</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Disetujui {c.decidedAt ? formatTanggalIndo(c.decidedAt.slice(0, 10)) : ""}. Identitas di sertifikat ini dibekukan saat disetujui.
          </p>
        </div>
        <CertificatePreview identity={id} moduleTitle={issuedTitle} hours={issuedHours} certificateNumber={c.certificateNumber} issuedAt={c.issuedAt} />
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

  return withFeedback(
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
              onCancel={editing ? () => setEditing(false) : undefined}
            />
          </div>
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
            // Plain data list on purpose: nothing that looks like a certificate exists
            // before approval (MENUNGGU_ARAHAN_MENTOR butir 15).
            <div className="mx-auto mt-5 max-w-2xl rounded-xl border border-border p-4">
              <p className="mb-2 text-xs font-bold text-navy">Data yang diajukan</p>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
                {SUBMITTED_ORDER.map((k) => (
                  <div key={k} className="flex gap-2">
                    <dt className="w-32 shrink-0 text-muted-foreground">{IDENTITY_LABEL[k]}</dt>
                    <dd className="font-semibold text-navy">
                      {(k === "tanggalLahir" ? formatTanggalIndo(c.submittedIdentity![k]) : c.submittedIdentity![k]) || "-"}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

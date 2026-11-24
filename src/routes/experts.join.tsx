import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  User,
  Layers,
  ClipboardCheck,
  BookOpen,
  Upload,
  RotateCcw,
  X,
  Bookmark,
  Eye,
  type LucideIcon,
} from "lucide-react";
import { Navbar } from "@/components/baruna/Navbar";
import { PageSkeleton } from "@/components/baruna/loading/Skeletons";
import { AlreadyExpertNotice } from "@/components/baruna/experts/AlreadyExpertNotice";
import { CancelExpertProfileUpdate } from "@/components/baruna/experts/ExpertProfileUpdatePanel";
import { ExpertiseSelector } from "@/components/baruna/experts/ExpertiseSelector";
import { ApplicationPendingNotice } from "@/components/baruna/experts/ApplicationPendingNotice";
import { ProfessionalProfileSection } from "@/components/baruna/experts/ProfessionalProfileSection";
import { ExpertDocumentUpload } from "@/components/baruna/experts/ExpertDocumentUpload";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  getExpertApplicationBootstrap,
  saveExpertApplicationDraft,
  submitExpertApplication,
  resubmitExpertApplicationRevision,
} from "@/lib/experts/application.functions";
import {
  EXPERT_APPLICATION_BUCKET,
  type ExpertApplicationBootstrap,
  type ExpertApplicationDocument,
  type ExpertDocumentCategory,
} from "@/lib/experts/application.types";
import { resolveFileContentType } from "@/lib/storage/mime";
import {
  EXPERT_ROLES,
  PROFESSIONAL_TITLE_OPTIONS,
  CUSTOM_PROFESSIONAL_TITLE_VALUE,
  EXPERT_PIPELINE,
  emptyExpertApplication,
  genId,
  type ExpertApplicationDraft,
  type ExpertRole,
  type ExpertLanguageItem,
  type ExpertProjectItem,
  type ExpertPublicationItem,
  type LanguageProficiency,
} from "@/lib/experts";
import { useLanguage } from "@/lib/i18n";
import { FieldError, FieldErrorSummary } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls, focusField } from "@/components/baruna/forms/field-errors";
import { expertJoinLabels, expertJoinStepErrors, firstExpertStepWithErrors } from "@/components/baruna/experts/join-validation";
import { CountrySelect } from "@/components/ui/country-select";
import { PhoneInput } from "@/components/ui/phone-input";
import { ClaimBanner, ClaimEvidenceSection, CLAIM_STATEMENT_MIN } from "@/components/baruna/experts/claim/ClaimJoinParts";
import { ClaimSearch, getClaimTarget, type ClaimSearchParams, type ClaimTarget } from "@/lib/experts/claim.functions";

/** Loads the claimed profile into the form; a saved draft keeps what the person already typed. */
function withClaim(form: ExpertApplicationDraft, t: ClaimTarget, keepTyped: boolean): ExpertApplicationDraft {
  const pick = (current: string, next: string | null) => (keepTyped && current.trim() ? current : (next ?? current));
  return {
    ...form,
    fullName: pick(form.fullName, t.displayName),
    title: pick(form.title, t.headline),
    institution: pick(form.institution, t.institution),
    country: pick(form.country, t.country),
    biography: pick(form.biography, t.bio),
    expertise: keepTyped && form.expertise.length ? form.expertise : t.expertiseAreas.length ? t.expertiseAreas : form.expertise,
    claimExpertId: t.expertId,
    claimCode: t.code ?? null,
    claimProfileName: t.displayName,
  };
}

const STEPS = [
  {
    n: 1,
    titleEn: "Personal Info",
    titleId: "Data Diri",
    descEn: "Identity & contact details",
    descId: "Identitas & kontak",
    icon: User,
  },
  {
    n: 2,
    titleEn: "Expertise & Roles",
    titleId: "Keahlian & Peran",
    descEn: "Domains & participation",
    descId: "Bidang & peran",
    icon: Layers,
  },
  {
    n: 3,
    titleEn: "Professional Profile",
    titleId: "Profil Profesional",
    descEn: "Bio, languages, projects",
    descId: "Bio, bahasa, proyek",
    icon: BookOpen,
  },
  {
    n: 4,
    titleEn: "Documents",
    titleId: "Dokumen Berkas",
    descEn: "CV, photo & certificates",
    descId: "CV, foto & sertifikat",
    icon: Upload,
  },
  {
    n: 5,
    titleEn: "Review & Submit",
    titleId: "Review & Kirim",
    descEn: "Summary & final submit",
    descId: "Ringkasan & pengajuan",
    icon: ClipboardCheck,
  },
];

export const Route = createFileRoute("/experts/join")({
  // Profile Claim (Slide 37): ?code= (claim link) or ?profile= (public profile).
  validateSearch: (search: Record<string, unknown>): ClaimSearchParams => ClaimSearch.parse(search),
  head: () => ({
    meta: [
      { title: "Join as an Expert — BARUNA Experts" },
      {
        name: "description",
        content:
          "Register as a marine and fisheries expert and contribute to the BARUNA global expert network.",
      },
      { property: "og:title", content: "Join as an Expert — BARUNA Experts" },
      {
        property: "og:description",
        content: "Become a speaker, trainer, reviewer, mentor, or technical expert with BARUNA.",
      },
    ],
    links: [{ rel: "canonical", href: "/experts/join" }],
  }),
  component: JoinExpertPage,
});

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-marine focus:ring-1 focus:ring-marine";

function SectionCard({
  icon: Icon,
  n,
  title,
  children,
}: {
  icon: LucideIcon;
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <h2 className="flex items-center gap-2.5 font-display text-lg font-bold text-navy">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-marine/10 text-marine">
          <Icon className="h-4 w-4" />
        </span>
        Section {n} — {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted-foreground">
      {children}
      {required && <span className="text-destructive"> *</span>}
    </label>
  );
}

function JoinExpertPage() {
  const { language } = useLanguage();
  const isId = language === "id";

  const navigate = useNavigate();
  const bootstrapFn = useServerFn(getExpertApplicationBootstrap);
  const saveDraftFn = useServerFn(saveExpertApplicationDraft);
  const submitFn = useServerFn(submitExpertApplication);
  const resubmitRevisionFn = useServerFn(resubmitExpertApplicationRevision);
  const claimTargetFn = useServerFn(getClaimTarget);
  const claimSearch = Route.useSearch();
  const claimParamsRef = useRef(claimSearch);

  const [currentStep, setCurrentStep] = useState(1);
  const [form, setForm] = useState<ExpertApplicationDraft>({ ...emptyExpertApplication });
  const [submitted, setSubmitted] = useState(false);
  const [isRevisionSubmitted, setIsRevisionSubmitted] = useState(false);
  const [ready, setReady] = useState(false);
  const [bootstrapData, setBootstrapData] = useState<ExpertApplicationBootstrap | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlightRef = useRef(false);
  const [draftId, setDraftId] = useState<string | undefined>();
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [isRevision, setIsRevision] = useState(false);
  // Update of a published profile: the profile stays in the directory meanwhile.
  const [isProfileUpdate, setIsProfileUpdate] = useState(false);
  // The owner opened the update (not a verifier's request), so they may cancel it.
  const [isOwnUpdate, setIsOwnUpdate] = useState(false);
  const [latestDecision, setLatestDecision] = useState<{
    id?: string;
    decision?: string;
    action?: string;
    rationale: string | null;
    createdAt: string;
  } | null>(null);
  const [revisionNotes, setRevisionNotes] = useState("");
  const [userId, setUserId] = useState("");
  const [documents, setDocuments] = useState<ExpertApplicationDocument[]>([]);
  const [files, setFiles] = useState<Partial<Record<ExpertDocumentCategory, File>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedProfessionalTitle = !form.title
    ? ""
    : PROFESSIONAL_TITLE_OPTIONS.includes(form.title as (typeof PROFESSIONAL_TITLE_OPTIONS)[number])
      ? form.title
      : CUSTOM_PROFESSIONAL_TITLE_VALUE;

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      if (!data.user) {
        navigate({
          to: "/auth",
          search: { mode: "signin", redirect: "/experts/join" },
          replace: true,
        });
        return;
      }
      try {
        const bootstrap = await bootstrapFn();
        if (!active) return;
        setUserId(bootstrap.userId);
        setBootstrapData(bootstrap);
        if (bootstrap.editableDraft) {
          const draft = bootstrap.editableDraft;
          const payload = draft.payload;
          setDraftId(draft.draftId);
          setSubjectId(draft.subjectId ?? null);
          // An update the owner opened is sent through the same revision path.
          const revReq = draft.reviewStatus === "revision_requested" || Boolean(draft.updateOpen);
          setIsRevision(revReq);
          setIsProfileUpdate(Boolean(draft.updateOpen || draft.liveVersionKept));
          setIsOwnUpdate(Boolean(draft.updateOpen));
          setLatestDecision(draft.latestDecision ?? null);
          setDocuments(payload.documents ?? []);

          // Auto-migrate legacy string fields into structured arrays if not yet present
          const rawLangs: ExpertLanguageItem[] =
            Array.isArray(payload.structuredLanguages) && payload.structuredLanguages.length > 0
              ? payload.structuredLanguages
              : typeof payload.languages === "string" && payload.languages.trim()
              ? payload.languages
                  .split(",")
                  .map((l: string) => ({
                    id: genId("lang"),
                    language: l.trim().replace(/\s*\(.*\)$/, ""),
                    proficiency: "fluent" as const,
                  }))
                  .filter((l) => Boolean(l.language))
              : [];

          setForm({
            ...emptyExpertApplication,
            ...payload,
            structuredLanguages: rawLangs,
            structuredProjects: Array.isArray(payload.structuredProjects)
              ? payload.structuredProjects
              : [],
            structuredPublications: Array.isArray(payload.structuredPublications)
              ? payload.structuredPublications
              : [],
          });
          if (draft.updateOpen) {
            setNotice(
              "Draf pembaruan profil dimuat. Profil Anda saat ini tetap tampil di direktori sampai pembaruan disetujui verifikator.",
            );
          } else if (revReq) {
            setNotice(
              "Pengajuan ini membutuhkan revisi dokumen sesuai catatan verifikator admin. Silakan periksa berkas, unggah penggantinya, lalu kirim ulang.",
            );
          } else {
            setNotice("Draf pengajuan Anda berhasil dimuat kembali.");
          }
        } else {
          setForm((current) => ({
            ...current,
            fullName: bootstrap.profile.fullName,
            email: bootstrap.profile.email,
            institution: bootstrap.profile.institution,
            title: bootstrap.profile.title,
            phone: bootstrap.profile.phone,
            country: current.country || "Indonesia",
          }));
        }
        // Profile Claim: only a new application (a sent one keeps the claim it was sent with).
        const claimParams = claimParamsRef.current;
        if ((claimParams.code || claimParams.profile) && !bootstrap.editableDraft?.subjectId) {
          try {
            const target = await claimTargetFn({ data: claimParams });
            if (!active) return;
            setForm((current) => withClaim(current, target, Boolean(bootstrap.editableDraft)));
            setNotice(`Anda mengklaim profil "${target.displayName}". Lengkapi data, lalu isi bukti klaim di langkah Dokumen.`);
          } catch (cause) {
            if (!active) return;
            setError(cause instanceof Error ? cause.message : "Profil yang diklaim tidak dapat dimuat.");
          }
        }
        setReady(true);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Unable to load your account profile.");
        setReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [bootstrapFn, claimTargetFn, navigate]);

  const set = <K extends keyof ExpertApplicationDraft>(key: K, value: ExpertApplicationDraft[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const toggleExpertise = (area: string) =>
    setForm((f) => ({
      ...f,
      expertise: f.expertise.includes(area)
        ? f.expertise.filter((x) => x !== area)
        : [...f.expertise, area],
    }));

  const toggleRole = (role: ExpertRole) =>
    setForm((f) => ({
      ...f,
      roles: f.roles.includes(role) ? f.roles.filter((x) => x !== role) : [...f.roles, role],
    }));

  // Per-field errors for the current step (same rules as the server). They show after
  // the first "Next" on that step, then update while typing.
  const stepErrors = useMemo(() => expertJoinStepErrors(currentStep, form, isId), [currentStep, form, isId]);
  const [triedStep, setTriedStep] = useState<number | null>(null);
  const errors: Record<string, string> = triedStep === currentStep ? stepErrors : {};
  const cls = (k: string) => inputClass + fieldErrorCls(errors[k]);

  const showStepErrors = (step: number, keys: string[]) => {
    setCurrentStep(step);
    setTriedStep(step);
    setError(null);
    setTimeout(() => focusField(keys[0]), 60);
  };

  // Before submitting: back to the first step that still has a field to fix.
  const validate = () => {
    const pending = firstExpertStepWithErrors(form, isId);
    if (!pending) return true;
    showStepErrors(pending.step, Object.keys(pending.errors));
    toast.error(isId ? "Masih ada isian yang perlu diperbaiki (bertanda merah)." : "Some fields still need fixing (marked in red).");
    return false;
  };

  const uploadSelectedFiles = async (id: string) => {
    const uploaded = [...documents];
    for (const [category, file] of Object.entries(files) as [ExpertDocumentCategory, File][]) {
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
      const path = `users/${userId}/${id}/${category}-${Date.now()}-${safeName}`;
      const contentType = resolveFileContentType(file.name, file.type);
      const { error: uploadError } = await supabase.storage
        .from(EXPERT_APPLICATION_BUCKET)
        .upload(path, file, { contentType, upsert: true });
      if (uploadError) throw uploadError;
      const document: ExpertApplicationDocument = {
        category,
        path,
        name: file.name,
        size: file.size,
        type: contentType,
        uploadedAt: new Date().toISOString(),
      };
      const existingIndex = uploaded.findIndex((item) => item.category === category);
      if (existingIndex >= 0) uploaded[existingIndex] = document;
      else uploaded.push(document);
    }
    setDocuments(uploaded);
    setFiles({});
    return uploaded;
  };

  const removeStored = (category: ExpertDocumentCategory) => {
    setDocuments((current) => current.filter((item) => item.category !== category));
  };

  const persist = async (shouldSubmit: boolean) => {
    // `busy` only disables buttons after a re-render; the ref blocks a second
    // click that lands before that, which would otherwise create duplicate drafts.
    if (inFlightRef.current) return;
    if (shouldSubmit && !validate()) return;
    // Profile Claim evidence (the database checks the same on submit).
    if (shouldSubmit && !isRevision && form.claimExpertId) {
      const hasProof = documents.some((d) => d.category === "identity") || Boolean(files.identity);
      if ((form.claimStatement ?? "").trim().length < CLAIM_STATEMENT_MIN || !hasProof) {
        setCurrentStep(4);
        setTimeout(() => focusField("claimStatement"), 60);
        toast.error(
          isId
            ? `Lengkapi bukti klaim: pernyataan minimal ${CLAIM_STATEMENT_MIN} karakter dan satu dokumen identitas/afiliasi.`
            : `Complete the claim evidence: a statement of at least ${CLAIM_STATEMENT_MIN} characters and one identity/affiliation document.`,
        );
        return;
      }
    }
    if (form.fullName.trim().length < 2) {
      showStepErrors(1, ["fullName"]);
      toast.error(isId ? "Isi nama lengkap (minimal 2 huruf) sebelum menyimpan draf." : "Enter your full name (2+ characters) before saving a draft.");
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      // 1. Revision resubmission flow when admin requested changes
      if (shouldSubmit && isRevision && subjectId && draftId) {
        const uploaded = await uploadSelectedFiles(draftId);
        await resubmitRevisionFn({
          data: {
            draftId,
            subjectId,
            displayName: form.fullName,
            payload: { ...form, documents: uploaded, schemaVersion: 1 },
            notes: revisionNotes.trim() || undefined,
          },
        });
        toast.success("Revisi dokumen berhasil dikirimkan!");
        setIsRevisionSubmitted(true);
        setSubmitted(true);
        return;
      }

      // 2. Standard draft save or initial submission
      const initial = await saveDraftFn({
        data: {
          draftId,
          displayName: form.fullName,
          payload: { ...form, documents, schemaVersion: 1 },
        },
      });
      setDraftId(initial.draftId);
      const uploaded = await uploadSelectedFiles(initial.draftId);
      await saveDraftFn({
        data: {
          draftId: initial.draftId,
          displayName: form.fullName,
          payload: { ...form, documents: uploaded, schemaVersion: 1 },
        },
      });
      if (shouldSubmit) {
        await submitFn({ data: { draftId: initial.draftId } });
        toast.success("Aplikasi pendaftaran berhasil dikirim!");
        setSubmitted(true);
      } else {
        const msg = "Draft saved securely to your BARUNA account.";
        setNotice(msg);
        toast.success(msg);
      }
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "Unable to save the application.";
      setError(msg);
      toast.error(msg);
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <PageSkeleton label="Loading your expert application…" withStats={false} />
        </main>
      </div>
    );
  }

  // A published expert edits here only an update or a revision of their profile.
  if (bootstrapData?.isAlreadyExpert && !bootstrapData.editableDraft) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <AlreadyExpertNotice
          expertName={bootstrapData.expertName}
          expertSlug={bootstrapData.expertSlug}
          profileUpdate={bootstrapData.profileUpdate}
        />
      </div>
    );
  }

  if (bootstrapData?.pendingApplication) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <ApplicationPendingNotice application={bootstrapData.pendingApplication} />
      </div>
    );
  }

  if (submitted) {
    if (isRevisionSubmitted) {
      return (
        <div className="min-h-screen bg-background">
          <Navbar />
          <main className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-amber-500/15 text-amber-600">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h1 className="mt-6 font-display text-2xl font-extrabold text-navy">
              Revisi Dokumen Berhasil Dikirimkan
            </h1>
            <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
              Dokumen perbaikan telah diteruskan ke tim kurasi dan verifikator BARUNA. Status
              pengajuan profil Anda kini kembali menjadi <strong>Menunggu Verifikasi (Pending)</strong>.
              {isProfileUpdate && " Profil Anda saat ini tetap tampil di direktori sampai pembaruan disetujui."}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link
                to="/experts/profile"
                className="inline-flex items-center gap-2 rounded-xl bg-marine px-5 py-3 text-sm font-semibold text-marine-foreground transition-colors hover:bg-navy"
              >
                Lihat Status Pengajuan Saya <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/notifications"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-navy transition-colors hover:bg-muted"
              >
                Lihat Notifikasi
              </Link>
            </div>
          </main>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-eco-community/15 text-eco-community">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h1 className="mt-6 font-display text-2xl font-extrabold text-navy">
            Application submitted
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
            Thank you for applying to the BARUNA Expert Network. Your application now follows the
            approval workflow: Applied â†’ Under Review â†’ Approved Expert â†’ Published. Only approved
            experts appear in the public directory.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link
              to="/experts/profile"
              className="inline-flex items-center gap-2 rounded-xl bg-marine px-5 py-3 text-sm font-semibold text-marine-foreground transition-colors hover:bg-navy"
            >
              View My Expert Profile <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/experts"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-navy transition-colors hover:bg-muted"
            >
              Back to Experts
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link
          to="/experts"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-marine transition-colors hover:text-navy"
        >
          <ArrowLeft className="h-4 w-4" /> Experts
        </Link>

        <div className="mt-4">
          <h1 className="font-display text-3xl font-extrabold text-navy">Join as an Expert</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Register your profile to share knowledge, build capacity, and create impact as part of
            the BARUNA global marine and fisheries expert network.
          </p>
        </div>

        {/* Approval workflow */}
        <div className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-4 text-xs shadow-soft">
          <span className="font-bold uppercase tracking-wide text-muted-foreground">Approval:</span>
          {EXPERT_PIPELINE.map((stage, i) => (
            <div key={stage} className="flex items-center gap-2">
              <span className="rounded-full bg-muted px-3 py-1 font-semibold text-foreground/70">
                {stage}
              </span>
              {i < EXPERT_PIPELINE.length - 1 && (
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </div>
          ))}
        </div>

        {form.claimExpertId && (
          <ClaimBanner
            profileName={form.claimProfileName || form.fullName}
            canCancel={!subjectId}
            isId={isId}
            onCancel={() =>
              setForm((f) => ({ ...f, claimExpertId: null, claimCode: null, claimProfileName: null, claimStatement: null }))
            }
          />
        )}

        {isProfileUpdate && (
          <div className="mt-6 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-4 text-xs text-emerald-900">
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold text-navy">Pembaruan Profil Expert</p>
              <p className="mt-1 leading-relaxed">
                Profil Anda saat ini tetap tampil di direktori, dan role serta akses portal tidak berubah. Setelah
                dikirim, pembaruan diverifikasi; disetujui = profil diganti (versi naik), ditolak = profil lama tetap.
              </p>
            </div>
            {isOwnUpdate && subjectId && <CancelExpertProfileUpdate subjectId={subjectId} />}
          </div>
        )}

        {/* Banner Revisi jika ada permintaan perbaikan dari verifikator */}
        {isRevision && !isOwnUpdate && (
          <div className="mt-6 rounded-2xl border-2 border-amber-400 bg-amber-50/95 p-5 shadow-sm">
            <div className="flex items-start gap-3.5">
              <span className="rounded-xl bg-amber-200 p-2.5 text-amber-900 shrink-0 mt-0.5">
                <RotateCcw className="h-5 w-5 text-amber-800" />
              </span>
              <div className="flex-1 min-w-0">
                <span className="inline-block rounded-full bg-amber-200/90 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                  Permintaan Revisi Dokumen dari Admin
                </span>
                <h2 className="font-display text-base font-bold text-navy mt-1.5">
                  Pengajuan Profil Expert Memerlukan Perbaikan Dokumen
                </h2>
                {latestDecision?.rationale ? (
                  <div className="mt-2.5 rounded-xl border border-amber-300 bg-white/95 p-3.5 text-xs text-slate-800">
                    <span className="font-bold text-amber-900 block mb-1 uppercase tracking-wide text-[11px]">
                      Catatan / Evaluasi dari Verifikator:
                    </span>
                    <span className="italic leading-relaxed">&quot;{latestDecision.rationale}&quot;</span>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-amber-900">
                    Tim verifikator meminta Anda mengganti atau melengkapi dokumen pendukung pada pengajuan ini.
                  </p>
                )}
                <p className="mt-2.5 text-xs text-amber-900/90 leading-relaxed">
                  Silakan periksa dan perbarui berkas pada <strong>Section 5 (Upload Documents)</strong> di bawah. Anda dapat mengunggah berkas pengganti untuk CV, Sertifikat, atau Dokumen Pendukung lainnya.
                </p>

                {/* Kolom pesan balasan opsional */}
                <div className="mt-3.5 pt-3 border-t border-amber-200">
                  <label className="block text-xs font-bold text-amber-950 mb-1">
                    Catatan Tanggapan untuk Verifikator (Opsional):
                  </label>
                  <input
                    type="text"
                    value={revisionNotes}
                    onChange={(e) => setRevisionNotes(e.target.value)}
                    placeholder="Contoh: Berkas CV dan sertifikasi kompetensi terbaru telah diperbarui..."
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-muted-foreground outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Stepper Navigation Bar */}
        <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-soft">
          <div className="flex items-center justify-between mb-3 text-xs font-semibold text-muted-foreground">
            <span className="uppercase tracking-wider text-marine font-bold">
              {isId ? `Langkah ${currentStep} dari ${STEPS.length}` : `Step ${currentStep} of ${STEPS.length}`}
            </span>
            <span>
              {Math.round((currentStep / STEPS.length) * 100)}% {isId ? "Selesai" : "Completed"}
            </span>
          </div>

          {/* Step Progress Line */}
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden mb-4">
            <div
              className="h-full rounded-full bg-marine transition-all duration-300"
              style={{ width: `${(currentStep / STEPS.length) * 100}%` }}
            />
          </div>

          {/* Stepper Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {STEPS.map((s) => {
              const active = s.n === currentStep;
              const isDone = s.n < currentStep;
              const Icon = s.icon;

              return (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => {
                    setCurrentStep(s.n);
                    setError(null);
                  }}
                  className={`flex items-start gap-2.5 rounded-xl p-3 text-left transition-all border cursor-pointer ${
                    active
                      ? "border-marine bg-marine/10 shadow-xs ring-1 ring-marine/30"
                      : isDone
                        ? "border-eco-community/40 bg-eco-community/5 hover:bg-eco-community/10"
                        : "border-transparent bg-muted/40 hover:bg-muted text-muted-foreground"
                  }`}
                >
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${
                      active
                        ? "bg-marine text-white shadow-xs"
                        : isDone
                          ? "bg-eco-community text-white"
                          : "bg-background text-muted-foreground border border-border"
                    }`}
                  >
                    {isDone ? <Check className="h-4 w-4" /> : s.n}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs font-bold truncate ${
                        active ? "text-navy" : isDone ? "text-navy" : "text-muted-foreground"
                      }`}
                    >
                      {isId ? s.titleId : s.titleEn}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate hidden sm:block">
                      {isId ? s.descId : s.descEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Notice & Error Messages */}
        {notice && (
          <div className="mt-4 rounded-xl border border-eco-community/30 bg-eco-community/10 p-3.5 text-xs font-medium text-eco-community flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs font-medium text-destructive flex items-center gap-2">
            <X className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-6 space-y-5">
          {/* STEP 1: Personal Information */}
          {currentStep === 1 && (
            <div className="animate-in fade-in-50 duration-200">
              <SectionCard icon={User} n={1} title={isId ? "Data Diri & Kontak" : "Personal Information"}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div data-field="fullName">
                    <FieldLabel required>{isId ? "Nama Lengkap & Gelar" : "Full Name"}</FieldLabel>
                    <input
                      className={cls("fullName")}
                      value={form.fullName}
                      onChange={(e) => set("fullName", e.target.value)}
                      placeholder={isId ? "Contoh: Dr. Budi Santoso, M.Sc." : "e.g., Dr. Budi Santoso, M.Sc."}
                    />
                    <FieldError msg={errors.fullName} />
                  </div>
                  <div data-field="title">
                    <FieldLabel required>{isId ? "Jabatan / Gelar Profesional" : "Professional Title"}</FieldLabel>
                    <select
                      className={cls("title")}
                      value={selectedProfessionalTitle}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === CUSTOM_PROFESSIONAL_TITLE_VALUE) {
                          if (PROFESSIONAL_TITLE_OPTIONS.includes(form.title as (typeof PROFESSIONAL_TITLE_OPTIONS)[number])) {
                            set("title", "");
                          }
                        } else {
                          set("title", value);
                        }
                      }}
                    >
                      <option value="" disabled>{isId ? "Pilih jabatan profesional" : "Select a professional title"}</option>
                      {PROFESSIONAL_TITLE_OPTIONS.map((title) => (
                        <option key={title} value={title}>{title}</option>
                      ))}
                      <option value={CUSTOM_PROFESSIONAL_TITLE_VALUE}>Other / Custom Title</option>
                    </select>
                    {selectedProfessionalTitle === CUSTOM_PROFESSIONAL_TITLE_VALUE && (
                      <input
                        className={`${cls("title")} mt-2`}
                        value={form.title}
                        onChange={(e) => set("title", e.target.value)}
                        placeholder={isId ? "Masukkan jabatan fungsional lainnya" : "Enter another functional or professional title"}
                      />
                    )}
                    <FieldError msg={errors.title} />
                  </div>
                  <div data-field="institution">
                    <FieldLabel required>{isId ? "Institusi / Organisasi" : "Institution / Organization"}</FieldLabel>
                    <input
                      className={cls("institution")}
                      value={form.institution}
                      onChange={(e) => set("institution", e.target.value)}
                      placeholder={isId ? "Contoh: Badan Riset dan Inovasi Nasional (BRIN)" : "e.g., Marine Research Institute"}
                    />
                    <FieldError msg={errors.institution} />
                  </div>
                  <div data-field="country">
                    <FieldLabel required>{isId ? "Negara Domisili / Tugas" : "Country"}</FieldLabel>
                    <CountrySelect
                      value={form.country}
                      onChange={(countryName) => set("country", countryName)}
                      isId={isId}
                    />
                    <FieldError msg={errors.country} />
                  </div>
                  <div data-field="email">
                    <FieldLabel required>{isId ? "Alamat Email" : "Email Address"}</FieldLabel>
                    <input
                      className={cls("email")}
                      type="email"
                      value={form.email}
                      onChange={(e) => set("email", e.target.value)}
                      placeholder="name@example.com"
                    />
                    <FieldError msg={errors.email} />
                  </div>
                  <div data-field="phone">
                    <FieldLabel>{isId ? "Nomor Telepon / WhatsApp" : "Phone Number"}</FieldLabel>
                    <PhoneInput
                      value={form.phone}
                      onChange={(fullPhone) => set("phone", fullPhone)}
                      countryName={form.country || "Indonesia"}
                      isId={isId}
                    />
                    <FieldError msg={errors.phone} />
                  </div>
                  <div data-field="linkedin">
                    <FieldLabel>LinkedIn</FieldLabel>
                    <input
                      className={cls("linkedin")}
                      value={form.linkedin}
                      onChange={(e) => set("linkedin", e.target.value)}
                      placeholder="https://linkedin.com/in/…"
                    />
                    <FieldError msg={errors.linkedin} />
                  </div>
                  <div data-field="website">
                    <FieldLabel>{isId ? "Situs Web Pribadi / Portofolio" : "Personal Website / Portfolio"}</FieldLabel>
                    <input
                      className={cls("website")}
                      value={form.website}
                      onChange={(e) => set("website", e.target.value)}
                      placeholder="https://…"
                    />
                    <FieldError msg={errors.website} />
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {/* STEP 2: Areas of Expertise & Available Roles */}
          {currentStep === 2 && (
            <div className="space-y-5 animate-in fade-in-50 duration-200">
              <SectionCard icon={Layers} n={2} title={isId ? "Bidang Keahlian Maritim" : "Areas of Expertise"}>
                <p className="mb-3 text-xs sm:text-sm text-muted-foreground">
                  {isId ? "Pilih semua bidang yang sesuai dengan kompetensi Anda." : "Select all domains that apply to your background."}
                </p>
                <div data-field="expertise" tabIndex={-1} className="outline-none">
                  <ExpertiseSelector selected={form.expertise} onToggle={toggleExpertise} isId={isId} />
                  <FieldError msg={errors.expertise} />
                </div>
              </SectionCard>

              <SectionCard icon={ClipboardCheck} n={3} title={isId ? "Peran yang Diminati" : "Available Roles"}>
                <p className="mb-3 text-xs sm:text-sm text-muted-foreground">
                  {isId ? "Anda dapat memilih lebih dari satu peran kontribusi." : "You may select multiple roles."}
                </p>
                <p className="mb-3 rounded-lg border border-marine/20 bg-marine/5 px-3 py-2 text-xs text-navy">
                  {isId
                    ? "Memilih \"Trainer\" berarti setelah disetujui Anda langsung dapat mengajukan modul pelatihan. Tanpa memilih Trainer, Anda tetap terdaftar sebagai expert dan dapat mengajukan Kualifikasi Trainer kemudian."
                    : "Choosing \"Trainer\" lets you submit training modules once approved. Without it you are still listed as an expert and may apply for trainer qualification later."}
                </p>
                <FieldError msg={errors.roles} />
                <div data-field="roles" className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {EXPERT_ROLES.map((role) => {
                    const active = form.roles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleRole(role)}
                        className={`flex items-center gap-2.5 rounded-xl border p-3 text-left text-sm font-semibold transition-all cursor-pointer ${
                          active
                            ? "border-marine bg-marine/10 text-marine shadow-2xs"
                            : "border-border text-foreground/80 hover:border-marine/40 hover:bg-muted"
                        }`}
                      >
                        <span
                          className={`grid h-5 w-5 place-items-center rounded border ${
                            active
                              ? "border-marine bg-marine text-marine-foreground"
                              : "border-muted-foreground/40"
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" />}
                        </span>
                        {role}
                      </button>
                    );
                  })}
                </div>
              </SectionCard>
            </div>
          )}

          {/* STEP 3: Professional Profile */}
          {currentStep === 3 && (
            <div className="animate-in fade-in-50 duration-200">
              <ProfessionalProfileSection
                form={form}
                set={set}
                setForm={setForm}
                inputClass={inputClass}
                errors={errors}
              />
            </div>
          )}

          {/* STEP 4: Upload Documents */}
          {currentStep === 4 && (
            <div className="animate-in fade-in-50 duration-200">
              <SectionCard icon={Upload} n={4} title={isId ? "Unggah Dokumen Pendukung" : "Upload Documents"}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <ExpertDocumentUpload
                    label={isId ? "CV / Riwayat Hidup" : "CV / Resume"}
                    file={files.cv ?? null}
                    stored={documents.find((item) => item.category === "cv") ?? null}
                    onFile={(file) => setFiles((current) => ({ ...current, cv: file ?? undefined }))}
                    onRemoveStored={() => removeStored("cv")}
                  />
                  <ExpertDocumentUpload
                    label={isId ? "Foto Profil Profesional" : "Professional Photo"}
                    file={files.photo ?? null}
                    stored={documents.find((item) => item.category === "photo") ?? null}
                    onFile={(file) => setFiles((current) => ({ ...current, photo: file ?? undefined }))}
                    onRemoveStored={() => removeStored("photo")}
                    accept=".jpg,.jpeg,.png,.webp,image/*"
                    helperText={isId ? "Format gambar: JPG, PNG, WebP (Maks. 2MB)" : "Image format: JPG, PNG, WebP (Max 2MB)"}
                  />
                  <ExpertDocumentUpload
                    label={isId ? "Sertifikasi Kompetensi" : "Certifications"}
                    file={files.certifications ?? null}
                    stored={documents.find((item) => item.category === "certifications") ?? null}
                    onFile={(file) =>
                      setFiles((current) => ({ ...current, certifications: file ?? undefined }))
                    }
                    onRemoveStored={() => removeStored("certifications")}
                  />
                  <ExpertDocumentUpload
                    label={isId ? "Dokumen Pendukung Lainnya" : "Supporting Documents"}
                    file={files.supporting ?? null}
                    stored={documents.find((item) => item.category === "supporting") ?? null}
                    onFile={(file) =>
                      setFiles((current) => ({ ...current, supporting: file ?? undefined }))
                    }
                    onRemoveStored={() => removeStored("supporting")}
                  />
                </div>
                <p className="mt-4 text-xs text-muted-foreground leading-relaxed">
                  {isId
                    ? "Batas ukuran: dokumen PDF/DOC maks. 10 MB, gambar maks. 2 MB. Berkas disimpan aman di penyimpanan privat dan hanya dapat diakses oleh Anda dan tim verifikator resmi BARUNA. Dokumen dapat dibuka langsung di tab browser dan diganti kapan saja bila verifikator meminta revisi."
                    : "Size limits: PDF/DOC documents max 10 MB, images max 2 MB. Files are stored in a private bucket and are visible only to you and authorized BARUNA reviewers. Documents can be previewed or replaced whenever needed."}
                </p>
                {form.claimExpertId && (
                  <ClaimEvidenceSection
                    isId={isId}
                    statement={form.claimStatement ?? ""}
                    onStatement={(v) => setForm((f) => ({ ...f, claimStatement: v }))}
                    file={files.identity ?? null}
                    stored={documents.find((item) => item.category === "identity") ?? null}
                    onFile={(file) => setFiles((current) => ({ ...current, identity: file ?? undefined }))}
                    onRemoveStored={() => removeStored("identity")}
                  />
                )}
              </SectionCard>
            </div>
          )}

          {/* STEP 5: Review & Submit */}
          {currentStep === 5 && (
            <div className="space-y-5 animate-in fade-in-50 duration-200">
              {/* Summary Card Preview */}
              <div className="rounded-2xl border border-marine/30 bg-marine/5 p-5 shadow-soft">
                <div className="flex items-center gap-2 font-display text-sm font-bold text-navy mb-3">
                  <Eye className="h-4 w-4 text-marine" />
                  {isId ? "Pratinjau Ringkasan Profil Pakar" : "Expert Profile Summary Preview"}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                      {isId ? "Nama & Gelar" : "Name & Title"}
                    </span>
                    <p className="font-semibold text-navy truncate mt-0.5">
                      {form.fullName || "-"}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">{form.title || "-"}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                      {isId ? "Institusi & Negara" : "Institution & Country"}
                    </span>
                    <p className="font-semibold text-navy truncate mt-0.5">
                      {form.institution || "-"}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">{form.country || "-"}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                      {isId ? "Keahlian & Peran" : "Expertise & Roles"}
                    </span>
                    <p className="font-semibold text-navy truncate mt-0.5">
                      {form.expertise.length} {isId ? "Keahlian" : "Domains"},{" "}
                      {form.roles.length} {isId ? "Peran" : "Roles"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                      {isId ? "Dokumen Terlampir" : "Attached Documents"}
                    </span>
                    <p className="font-semibold text-navy truncate mt-0.5">
                      {documents.length + Object.keys(files).length} {isId ? "Dokumen" : "Files"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Revision Response Notes Box (if revising) */}
              {isRevision && (
                <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/95 p-5 shadow-sm">
                  <h3 className="font-display text-sm font-bold text-navy mb-2">
                    {isId ? "Tanggapan untuk Tim Verifikator" : "Response for Review Team"}
                  </h3>
                  <p className="text-xs text-amber-900/90 mb-3">
                    {isId
                      ? "Tuliskan keterangan perbaikan berkas atau klarifikasi data yang telah Anda sesuaikan."
                      : "Provide a brief note explaining the revised documents or updated profile information."}
                  </p>
                  <input
                    type="text"
                    value={revisionNotes}
                    onChange={(e) => setRevisionNotes(e.target.value)}
                    placeholder={
                      isId
                        ? "Contoh: Berkas CV dan sertifikasi kompetensi terbaru telah diperbarui..."
                        : "e.g., Updated CV and latest competency certificate attached..."
                    }
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-muted-foreground outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
                  />
                </div>
              )}
            </div>
          )}

          <FieldErrorSummary
            errors={errors}
            labels={expertJoinLabels(isId)}
            title={(n) =>
              isId
                ? `Perbaiki ${n} isian bertanda merah (klik untuk menuju ke isiannya):`
                : `Please fix ${n} field${n > 1 ? "s" : ""} marked in red (click to go to the field):`
            }
          />

          {/* Stepper Bottom Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border/80">
            <div>
              {currentStep > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setCurrentStep((s) => Math.max(1, s - 1));
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-navy hover:bg-muted transition shadow-2xs cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {isId ? "Kembali" : "Previous Step"}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Save Draft (always available) */}
              <button
                type="button"
                disabled={busy}
                onClick={() => void persist(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-navy hover:bg-muted transition cursor-pointer shadow-2xs disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Bookmark className="h-3.5 w-3.5" />
                {busy
                  ? isId
                    ? "Menyimpan…"
                    : "Saving…"
                  : isId
                    ? "Simpan sebagai Draf"
                    : "Save Draft"}
              </button>

              {/* Next Step Button (Step 1, 2, 3, 4) */}
              {currentStep < 5 ? (
                <button
                  type="button"
                  onClick={() => {
                    const keys = Object.keys(stepErrors);
                    if (keys.length) {
                      showStepErrors(currentStep, keys);
                      return;
                    }
                    setTriedStep(null);
                    setError(null);
                    setCurrentStep((s) => Math.min(5, s + 1));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-semibold text-white hover:bg-navy transition shadow-xs cursor-pointer"
                >
                  {isId ? "Lanjut ke Langkah Berikutnya" : "Next Step"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                /* Final Submit (Step 5) */
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void persist(true)}
                  className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer shadow-xs ${
                    isRevision
                      ? "bg-amber-600 text-white hover:bg-amber-700"
                      : "bg-marine text-white hover:bg-navy"
                  }`}
                >
                  {busy ? (
                    isId
                      ? "Memproses…"
                      : "Processing…"
                  ) : isRevision ? (
                    <>
                      <RotateCcw className="h-4 w-4" />{" "}
                      {isId ? "Kirim Ulang Revisi Dokumen" : "Resubmit Revised Application"}
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />{" "}
                      {isId ? "Kirim Pengajuan Pakar" : "Submit Expert Application"}
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

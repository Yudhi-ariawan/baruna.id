import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  ListChecks,
  PlayCircle,
  Presentation,
  Sparkles,
  Target,
  Trophy,
  User,
  Video,
} from "lucide-react";
import { AcademyShell } from "@/components/baruna/academy/AcademyShell";
import { Toaster } from "@/components/baruna/Toaster";
import { masterByCode, MINUTES_PER_JP } from "@/data/masterModules";
import { LMS_MODULES, type LmsModule } from "@/data/lms";
import { instructorBySlug } from "@/data/instructors";
import { programs, type Program } from "@/data/programs";
import { downloadCertificatePdf, formatTodayIndonesian, type CertificateData } from "@/lib/certificate";
import { getMyParticipantBiodata } from "@/lib/academy/participant-biodata.functions";
import { useQuery } from "@tanstack/react-query";
import {
  useShortCourses,
  enrollShortCourse,
} from "@/lib/shortCourses";
import { barunaToast } from "@/lib/downloads";
import {
  getPublishedModuleDetail,
  type PublishedModuleDetail,
} from "@/lib/learning/learning.functions";
import { CourseEnrollmentAction } from "@/components/baruna/academy/CourseEnrollmentAction";
import { useLanguage } from "@/lib/i18n";
import { RelatedContent } from "@/components/baruna/search/RelatedContent";

type LoaderData =
  | { kind: "master"; master: NonNullable<ReturnType<typeof lookupMaster>>; lms: LmsModule | undefined }
  | { kind: "dynamic"; module: PublishedModuleDetail }
  | { kind: "program"; program: Program };

function lookupMaster(code: string) {
  return masterByCode[code];
}
function lookupLms(lmsId: string) {
  return LMS_MODULES.find((m) => m.id === lmsId);
}

export const Route = createFileRoute("/academy/self-paced/$code")({
  loader: async ({ params }): Promise<LoaderData> => {
    const master = lookupMaster(params.code);
    if (master) return { kind: "master", master, lms: lookupLms(master.lmsId) };
    const program = programs.find((p) => p.id === params.code && p.type === "self-paced");
    if (program) return { kind: "program", program };

    // Dynamic module lookup from module_registry
    try {
      const publishedModule = await getPublishedModuleDetail({ data: { moduleId: params.code } });
      if (publishedModule) {
        return { kind: "dynamic", module: publishedModule };
      }
    } catch (err) {
      console.warn("Could not load dynamic module:", err);
    }

    throw notFound();
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    if (loaderData.kind === "master") {
      const m = loaderData.master;
      return {
        meta: [
          { title: `${m.title} — Self-Paced Course (${m.code}) — BARUNA Academy` },
          {
            name: "description",
            content: `Self-Paced access to the ${m.title} Master Module. Complete online at your own pace.`,
          },
        ],
        links: [{ rel: "canonical", href: `/academy/self-paced/${m.code}` }],
      };
    }
    if (loaderData.kind === "dynamic") {
      const mod = loaderData.module;
      return {
        meta: [
          { title: `${mod.title} — Self-Paced Course — BARUNA Academy` },
          { name: "description", content: mod.summary || "BARUNA self-paced course." },
        ],
        links: [{ rel: "canonical", href: `/academy/self-paced/${mod.id}` }],
      };
    }
    const p = loaderData.program;
    return {
      meta: [
        { title: `${p.title} — Self-Paced Course — BARUNA Academy` },
        { name: "description", content: p.description },
      ],
      links: [{ rel: "canonical", href: `/academy/self-paced/${p.id}` }],
    };
  },
  errorComponent: ({ error }: { error: any }) => (
    <AcademyShell active="self-paced">
      <div className="rounded-2xl border border-border bg-card p-10 text-center shadow-soft">
        <h1 className="font-display text-2xl font-bold text-navy">Kendala Memuat Modul Pembelajaran</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          {String(error?.message || error || "Terjadi kendala saat memuat detail modul pelatihan. Silakan coba kembali.")}
        </p>
        <Link
          to="/academy/self-paced"
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-marine px-4 py-2 text-sm font-semibold text-white"
        >
          Kembali ke Katalog Pelatihan <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </AcademyShell>
  ),
  notFoundComponent: () => (
    <AcademyShell active="self-paced">
      <div className="rounded-2xl border border-border bg-card p-10 text-center shadow-soft">
        <h1 className="font-display text-2xl font-bold text-navy">Modul Pembelajaran Tidak Ditemukan</h1>
        <Link
          to="/academy/self-paced"
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-marine px-4 py-2 text-sm font-semibold text-white"
        >
          Kembali ke Katalog Pelatihan <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </AcademyShell>
  ),
  component: SelfPacedDetail,
});

function SelfPacedDetail() {
  const data = Route.useLoaderData();
  if (data.kind === "dynamic") return <DynamicModuleOverview module={data.module} />;
  if (data.kind === "program") return <StandaloneProgramDetail program={data.program} />;
  return <MasterModuleOverview master={data.master} lms={data.lms} />;
}

// ─── 1. OVERVIEW MODUL DINAMIS (DARI EXPERT REGISTRY) ─────────────────────────
function DynamicModuleOverview({ module }: { module: PublishedModuleDetail }) {
  const { isId } = useLanguage();
  const navigate = useNavigate();
  const { get, isCompleted } = useShortCourses();
  const enrollment = get(module.id);
  const done = isCompleted(module.id);

  const handleEnroll = () => {
    enrollShortCourse(module.id, {
      title: module.title,
      hours: module.hours,
      instructor: module.trainer.name,
      category: module.topic || "Fisheries Management",
    });
    barunaToast("Berhasil mendaftar! Mengalihkan ke Ruang Belajar...");
    navigate({ to: "/academy/learn/$id", params: { id: module.id } });
  };

  const { data: myBioRes } = useQuery({
    queryKey: ["my-participant-biodata"],
    queryFn: () => getMyParticipantBiodata(),
    staleTime: 30 * 1000,
  });

  const getCertData = (): CertificateData => {
    const bio = myBioRes?.biodata;
    const certNumber = `B.589/BDA/RSDM.510/V/${new Date().getFullYear()}`;
    return {
      name: bio?.nama || myBioRes?.prefill.nama || "Peserta Pelatihan",
      country: "Indonesia",
      program: module.title,
      dates: formatTodayIndonesian(),
      certNo: certNumber,
      verifyUrl: `${typeof window !== "undefined" ? window.location.origin : "https://baruna.kkp.go.id"}/academy/certification?verify=${module.id}`,
      nip: bio?.nip || null,
      tempatLahir: bio?.tempatLahir || null,
      tanggalLahir: bio?.tanggalLahir || null,
      pangkatGolongan: bio?.pangkatGolongan || null,
      jabatan: bio?.jabatan || myBioRes?.prefill.jabatan || null,
      instansi: bio?.instansiUnitKerja || myBioRes?.prefill.instansi || null,
      workUnit: bio?.instansiUnitKerja || myBioRes?.prefill.instansi || null,
      photoUrl: bio?.fotoUrl || null,
      learningHours: module.hours || 8,
    };
  };

  const handleDownloadCertificate = () => {
    downloadCertificatePdf(getCertData());
    barunaToast("Sertifikat kelulusan berhasil diunduh!");
  };

  const coverDoc = module.documents.find(
    (d) =>
      d.type.toLowerCase().includes("cover") ||
      d.fileType?.includes("image") ||
      d.name.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/),
  );

  const aside = (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="flex items-center justify-between">
          <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[0.65rem] font-bold text-foreground/70">
            MOD-{module.id.slice(0, 8).toUpperCase()}
          </span>
          {done ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-success">
              <CheckCircle2 className="h-3 w-3" /> {isId ? "Selesai 100%" : "100% Completed"}
            </span>
          ) : enrollment ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-marine/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-marine">
              <Sparkles className="h-3 w-3" /> {isId ? "Aktif Belajar" : "Learning in Progress"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-eco-community/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-eco-community">
              {isId ? "Tersedia Online" : "Available Online"}
            </span>
          )}
        </div>

        <h3 className="mt-3 font-display text-base font-bold text-navy">{isId ? "Informasi Modul" : "Module Information"}</h3>
        <ul className="mt-3 space-y-2 text-xs">
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">{isId ? "Durasi Belajar" : "Learning Duration"}</span>
            <span className="font-semibold text-navy">{isId ? `${module.hours} Jam Belajar (JP)` : `${module.hours} Learning Hours`}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">Format</span>
            <span className="font-semibold text-navy">{isId ? "Self-Paced (Mandiri Online)" : "Self-Paced (Online)"}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">{isId ? "Bahasa Pengantar" : "Language of Instruction"}</span>
            <span className="font-semibold text-navy">{module.language}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">Passing Grade</span>
            <span className="font-semibold text-navy">{module.passingScore}%</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">{isId ? "Sertifikat" : "Certificate"}</span>
            <span className="font-semibold text-navy">Certificate of Completion</span>
          </li>
        </ul>

        {/* CTA ACTIONS */}
        <div className="mt-5 space-y-2.5">
          <CourseEnrollmentAction
            courseId={module.id}
            courseTitle={module.title}
            hours={module.hours}
            instructorName={module.trainer.name}
            category={module.topic || "Fisheries Management"}
            done={done}
            onDownloadCertificate={handleDownloadCertificate}
            variant="aside"
          />

          <Link
            to="/academy/learn"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/40 py-2 text-xs font-semibold text-foreground/80 hover:bg-muted transition"
          >
            ← {isId ? "Buka Dashboard My Learning" : "Open My Learning Dashboard"}
          </Link>
        </div>
      </div>

      {/* Trainer Card */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <span className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
          {isId ? "Instruktur Modul" : "Course Instructor"}
        </span>
        <div className="mt-3 flex items-start gap-3">
          {module.trainer.avatarUrl ? (
            <img
              src={module.trainer.avatarUrl}
              alt={module.trainer.name}
              className="h-12 w-12 rounded-full object-cover ring-2 ring-marine/20"
            />
          ) : (
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-marine/15 font-display text-base font-bold text-marine">
              {module.trainer.name.charAt(0)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h4 className="font-display text-sm font-bold text-navy truncate">{module.trainer.name}</h4>
              <BadgeCheck className="h-4 w-4 shrink-0 text-marine" />
            </div>
            {module.trainer.headline && (
              <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{module.trainer.headline}</p>
            )}
            {module.trainer.institution && (
              <p className="mt-1 flex items-center gap-1 text-[0.7rem] text-foreground/70">
                <Building2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{module.trainer.institution}</span>
              </p>
            )}
          </div>
        </div>
        {module.trainer.slug && (
          <div className="mt-4 pt-3 border-t border-border flex justify-end">
            <Link
              to="/experts/$slug"
              params={{ slug: module.trainer.slug }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-marine hover:underline"
            >
              {isId ? "Lihat Profil Lengkap" : "View Full Profile"} <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <AcademyShell active="self-paced" aside={aside}>
      <Toaster />
      <div className="space-y-6">
        {/* Breadcrumb */}
        <nav className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link to="/academy" className="font-medium text-foreground/70 hover:text-marine">Academy</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link to="/academy/programs" className="font-medium text-foreground/70 hover:text-marine">{isId ? "Program & Modul" : "Programs & Modules"}</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-semibold text-navy truncate max-w-xs">{module.title}</span>
        </nav>

        {/* Cover Banner if available */}
        {coverDoc?.downloadUrl && (
          <div className="relative overflow-hidden rounded-2xl border border-border bg-slate-900 shadow-soft max-h-64">
            <img
              src={coverDoc.downloadUrl}
              alt={module.title}
              className="w-full h-full max-h-64 object-cover object-center"
            />
          </div>
        )}

        {/* Hero Header */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-marine/10 px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-marine">
              Self-Paced Course
            </span>
            <span className="rounded-md bg-muted px-2 py-1 font-mono text-[0.65rem] font-bold text-foreground/70">
              MOD-{module.id.slice(0, 8).toUpperCase()}
            </span>
            {done ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-success/15 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-success">
                <CheckCircle2 className="h-3 w-3" /> {isId ? "Selesai" : "Completed"}
              </span>
            ) : enrollment ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-blue-700">
                <Clock className="h-3 w-3" /> {isId ? "Terdaftar" : "Enrolled"}
              </span>
            ) : null}
          </div>

          <h1 className="mt-3 font-display text-2xl sm:text-3xl font-extrabold text-navy">
            {module.title}
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-muted-foreground whitespace-pre-line">
            {module.summary}
          </p>

          <div className="mt-5 flex flex-wrap gap-2.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-foreground/80">
              <Clock className="h-3.5 w-3.5 text-marine" /> {isId ? `${module.hours} Jam Belajar` : `${module.hours} Learning Hours`}
            </span>
            {module.topic && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-foreground/80">
                <Layers className="h-3.5 w-3.5 text-marine" /> {module.topic}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-foreground/80">
              <User className="h-3.5 w-3.5 text-marine" /> {module.trainer.name}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-foreground/80">
              <FileText className="h-3.5 w-3.5 text-marine" /> {module.language}
            </span>
          </div>

          {/* Action Button Banner inside hero */}
          <div className="mt-6 pt-5 border-t border-border flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {isId
                ? "Akses seluruh materi video, handbook modul, slide tayang, dan kuis kelulusan resmi."
                : "Access all video materials, module handbooks, lecture slides, and official completion quizzes."}
            </div>

            <CourseEnrollmentAction
              courseId={module.id}
              courseTitle={module.title}
              hours={module.hours}
              instructorName={module.trainer.name}
              category={module.topic || "Fisheries Management"}
              done={done}
              variant="hero_banner"
            />
          </div>
        </div>

        {/* Learning Objectives */}
        {module.learningObjectives.length > 0 && (
          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-marine/10 text-marine">
                <Target className="h-4 w-4" />
              </span>
              <h2 className="font-display text-base font-bold text-navy">Tujuan &amp; Capaian Pembelajaran</h2>
            </div>
            <ul className="mt-4 space-y-2.5">
              {module.learningObjectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm text-foreground/85">
                  <CheckCircle2 className="h-4 w-4 text-marine shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{obj}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Syllabus / Module Structure Preview */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center gap-2.5 mb-4">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-marine/10 text-marine">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-navy">Silabus &amp; Struktur Ruang Belajar</h2>
              <p className="text-xs text-muted-foreground">Aktivitas pembelajaran yang akan diselesaikan peserta di Ruang Belajar:</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                <Video className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-navy">1. Video Pembelajaran</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Paparan interaktif dan telaah substansi utama oleh instruktur.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-navy">2. Modul Pembelajaran</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Ringkasan modul, dokumen lengkap, dan pedoman teknis resmi.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                <Presentation className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-navy">3. Slide Presentasi PPT</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Slide tayang ringkas untuk penelaahan mandiri dan presentasi.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <ListChecks className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-navy">4. Kuis Kelulusan Modul</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Evaluasi pemahaman dengan passing grade {module.passingScore}%.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Kurikulum 4.2 hari 3 (CATATAN 2ep). */}
        <RelatedContent
          target={{ kind: "module", key: module.id }}
          fallback={{ label: module.title, summary: module.summary, keywords: [module.competency], topics: [module.topic] }}
          excludeRefs={module.trainer.slug ? [{ kind: "expert", key: module.trainer.slug }] : undefined}
        />
      </div>
    </AcademyShell>
  );
}

// ─── 2. OVERVIEW MASTER MODULE (M-01 .. M-13) ──────────────────────────────────
function MasterModuleOverview({
  master,
  lms: lmsModule,
}: {
  master: NonNullable<ReturnType<typeof lookupMaster>>;
  lms: LmsModule | undefined;
}) {
  const { isId } = useLanguage();
  const navigate = useNavigate();
  const { get, isCompleted } = useShortCourses();
  const enrollment = get(master.code);
  const done = isCompleted(master.code);
  const instructor = instructorBySlug[master.instructorSlug];

  const handleEnroll = () => {
    enrollShortCourse(master.code, {
      title: master.title,
      hours: master.hours,
      instructor: master.instructorSlug,
      category: master.subCategory,
    });
    barunaToast("Berhasil mendaftar! Mengalihkan ke Ruang Belajar...");
    navigate({ to: "/academy/learn/$id", params: { id: master.code } });
  };

  const { data: myBioRes } = useQuery({
    queryKey: ["my-participant-biodata"],
    queryFn: () => getMyParticipantBiodata(),
    staleTime: 30 * 1000,
  });

  const getMasterCertData = (): CertificateData => {
    const bio = myBioRes?.biodata;
    const certNumber = `B.589/BDA/RSDM.510/V/${new Date().getFullYear()}`;
    return {
      name: bio?.nama || myBioRes?.prefill.nama || "Peserta Pelatihan",
      country: "Indonesia",
      program: master.title,
      dates: formatTodayIndonesian(),
      certNo: certNumber,
      verifyUrl: `${typeof window !== "undefined" ? window.location.origin : "https://baruna.kkp.go.id"}/academy/certification?verify=${master.code}`,
      nip: bio?.nip || null,
      tempatLahir: bio?.tempatLahir || null,
      tanggalLahir: bio?.tanggalLahir || null,
      pangkatGolongan: bio?.pangkatGolongan || null,
      jabatan: bio?.jabatan || myBioRes?.prefill.jabatan || null,
      instansi: bio?.instansiUnitKerja || myBioRes?.prefill.instansi || null,
      workUnit: bio?.instansiUnitKerja || myBioRes?.prefill.instansi || null,
      photoUrl: bio?.fotoUrl || null,
      learningHours: master.hours || 8,
    };
  };

  const handleDownloadMasterCertificate = () => {
    downloadCertificatePdf(getMasterCertData());
    barunaToast("Sertifikat kelulusan berhasil diunduh!");
  };

  const aside = (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="flex items-center justify-between">
          <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[0.65rem] font-bold text-foreground/70">
            {master.code}
          </span>
          {done ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-success">
              <CheckCircle2 className="h-3 w-3" /> {isId ? "Selesai 100%" : "100% Completed"}
            </span>
          ) : enrollment ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-marine/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-marine">
              <Sparkles className="h-3 w-3" /> {isId ? "Aktif Belajar" : "Learning in Progress"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-eco-community/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-eco-community">
              Master Module
            </span>
          )}
        </div>

        <h3 className="mt-3 font-display text-base font-bold text-navy">{isId ? "Informasi Modul" : "Module Information"}</h3>
        <ul className="mt-3 space-y-2 text-xs">
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">{isId ? "Durasi Belajar" : "Learning Duration"}</span>
            <span className="font-semibold text-navy">{isId ? `${master.hours} Jam Belajar (${master.jp} JP)` : `${master.hours} Learning Hours`}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">Level</span>
            <span className="font-semibold text-navy">{master.level}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">{isId ? "Instruktur" : "Instructor"}</span>
            <span className="font-semibold text-navy">{instructor?.name ?? master.instructorSlug}</span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-muted-foreground">{isId ? "Sertifikat" : "Certificate"}</span>
            <span className="font-semibold text-navy">Certificate of Completion</span>
          </li>
        </ul>

        <div className="mt-5 space-y-2.5">
          <CourseEnrollmentAction
            courseId={master.code}
            courseTitle={master.title}
            hours={master.hours}
            instructorName={instructor?.name ?? master.instructorSlug}
            category={master.subCategory}
            done={done}
            onDownloadCertificate={handleDownloadMasterCertificate}
            variant="aside"
          />

          <Link
            to="/academy/learn"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/40 py-2 text-xs font-semibold text-foreground/80 hover:bg-muted transition"
          >
            ← {isId ? "Buka Dashboard My Learning" : "Open My Learning Dashboard"}
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <AcademyShell active="self-paced" aside={aside}>
      <Toaster />
      <div className="space-y-6">
        <nav className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link to="/academy" className="font-medium text-foreground/70 hover:text-marine">Academy</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link to="/academy/programs" className="font-medium text-foreground/70 hover:text-marine">{isId ? "Program & Modul" : "Programs & Modules"}</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-semibold text-navy">{master.code} · {master.title}</span>
        </nav>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-marine/10 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-marine">
              Master Module · No. {master.no}
            </span>
            <span className="rounded-md bg-muted px-2 py-1 font-mono text-[0.65rem] font-bold text-foreground/70">
              {master.code}
            </span>
            {done && (
              <span className="inline-flex items-center gap-1 rounded-md bg-success/15 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-success">
                <CheckCircle2 className="h-3 w-3" /> {isId ? "Selesai" : "Completed"}
              </span>
            )}
          </div>
          <h1 className="mt-3 font-display text-2xl font-extrabold text-navy sm:text-3xl">{master.title}</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{master.summary}</p>
          <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1">
              <Clock className="h-3.5 w-3.5" /> {isId ? `${master.hours} Jam Belajar · ${master.jp} JP` : `${master.hours} Learning Hours`}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1">
              <Layers className="h-3.5 w-3.5" /> {master.subCategory}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1">
              <User className="h-3.5 w-3.5" /> {instructor?.name ?? master.instructorSlug}
            </span>
          </div>

          <div className="mt-6 pt-5 border-t border-border flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {isId
                ? "Akses modul kurikulum master, handbook pembelajaran, dan evaluasi kelulusan resmi."
                : "Access the master curriculum module, learning handbook, and official completion assessment."}
            </span>

            <CourseEnrollmentAction
              courseId={master.code}
              courseTitle={master.title}
              hours={master.hours}
              instructorName={instructor?.name ?? master.instructorSlug}
              category={master.subCategory}
              done={done}
              variant="hero_banner"
            />
          </div>
        </div>

        {/* Learning objectives */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-marine/10 text-marine">
              <Target className="h-4 w-4" />
            </span>
            <h2 className="font-display text-base font-bold text-navy">Tujuan Pembelajaran</h2>
          </div>
          <ul className="mt-4 space-y-2">
            {master.objectives.map((o: string) => (
              <li key={o} className="flex items-start gap-2.5 text-sm">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-marine" />
                <span className="text-foreground/80">{o}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Master modules are defined in code; their title, summary and sub-category find related records (CATATAN 2ep). */}
        <RelatedContent
          target={{ kind: "module", key: master.code }}
          fallback={{ label: master.title, summary: master.summary, topics: [master.subCategory] }}
        />
      </div>
    </AcademyShell>
  );
}

// ─── 3. OVERVIEW STANDALONE PROGRAM ──────────────────────────────────────────
function StandaloneProgramDetail({ program }: { program: Program }) {
  return (
    <AcademyShell active="self-paced">
      <div className="space-y-6">
        <Link
          to="/academy/programs"
          className="inline-flex items-center gap-1 text-sm font-semibold text-marine hover:text-navy"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Katalog Program
        </Link>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          <div className="relative aspect-[21/9] w-full bg-muted">
            <img
              src={program.image}
              alt={program.title}
              className="h-full w-full object-cover"
              loading="eager"
            />
            <span className="absolute left-4 top-4 rounded-full bg-white/95 px-3 py-1 text-xs font-bold uppercase tracking-wide text-marine shadow-sm ring-1 ring-marine/20">
              Self-Paced Course
            </span>
          </div>
          <div className="p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-marine">{program.category}</p>
            <h1 className="mt-2 font-display text-2xl font-extrabold text-navy sm:text-3xl">
              {program.title}
            </h1>
            <p className="mt-3 max-w-3xl text-sm text-muted-foreground">{program.description}</p>

            <div className="mt-5 flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-foreground/80">
                <Clock className="h-3.5 w-3.5 text-marine" /> {program.duration}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-foreground/80">
                <BookOpen className="h-3.5 w-3.5 text-marine" /> {program.level}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-foreground/80">
                <FileText className="h-3.5 w-3.5 text-marine" /> {program.language}
              </span>
            </div>

            <div className="mt-6 pt-5 border-t border-border flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                Akses program pembelajaran mandiri dan rekam kelulusan sertifikasi resmi.
              </span>
              <CourseEnrollmentAction
                courseId={program.id}
                courseTitle={program.title}
                hours={8}
                instructorName="BARUNA Academy"
                category={program.category}
                variant="hero_banner"
              />
            </div>
          </div>
        </div>
      </div>
    </AcademyShell>
  );
}

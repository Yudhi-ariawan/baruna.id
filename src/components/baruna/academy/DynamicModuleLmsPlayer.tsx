import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  HelpCircle,
  Info,
  Layers,
  Lock,
  ListChecks,
  Maximize2,
  Play,
  PlayCircle,
  Presentation,
  RotateCcw,
  Sparkles,
  Trophy,
  User,
  Video,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { AcademyShell } from "@/components/baruna/academy/AcademyShell";
import { Toaster } from "@/components/baruna/Toaster";
import { barunaToast } from "@/lib/downloads";
import {
  downloadCertificatePdf,
  openCertificatePdf,
  formatTodayIndonesian,
  formatTanggalIndo,
  numberToIndonesianWords,
  type CertificateData,
} from "@/lib/certificate";
import { getMyParticipantBiodata } from "@/lib/academy/participant-biodata.functions";
import { useQuery } from "@tanstack/react-query";
import {
  useShortCourses,
  syncWithCloud,
  updateShortCourseSteps,
} from "@/lib/shortCourses";
import { gradePublishedModuleQuiz, type PublishedModuleDetail, type QuizGradeResult } from "@/lib/learning/learning.functions";
import { useServerFn } from "@tanstack/react-start";
import { InteractiveVideoPlayer } from "@/components/baruna/academy/interactive-video/InteractiveVideoPlayer";

function getDynamicModuleSlides(module: PublishedModuleDetail) {
  const slides = [];

  // Slide 1: Pendahuluan & Module Summary
  slides.push({
    title: `1. ${module.title}`,
    subtitle: `Prepared by ${module.trainer.name} • ${module.hours} learning hours (JP)`,
    bullets: [
      `Gambaran Umum: ${module.summary || "Pelatihan terstruktur berbasis kompetensi BARUNA Academy."}`,
      `Bidang Kajian / Topik: ${module.topic || "Pengembangan Kapasitas & Standar Profesional"}`,
      `Competency Area: ${module.competency || "Application of practical methodologies, tools, and standards"}`,
      `Language: ${module.language || "Indonesian"}`,
    ],
    badge: "Module Summary",
  });

  // Slide 2: Target Peserta & Prasyarat
  slides.push({
    title: "2. Target Participants & Prerequisites",
    subtitle: "Participant qualifications and target audience",
    bullets: [
      `Target Participant Profile: ${module.targetParticipants || "Practitioners, academics, researchers, and related professionals."}`,
      `Format Pembelajaran: Pembelajaran Mandiri Interaktif (Self-Paced Learning).`,
      `Standar Kelulusan: Wajib membaca modul, menelaah materi slide, dan lulus kuis (Passing Grade: ${module.passingScore}%).`,
    ],
    badge: "Learning Goals",
  });

  // Slide 3: Learning Objectives (Learning Objectives)
  const objBullets =
    module.learningObjectives.length > 0
      ? module.learningObjectives.map((obj, i) => `${i + 1}. ${obj}`)
      : [
          "1. Understand the module’s conceptual foundation and framework.",
          "2. Master technical implementation and supporting tools.",
          "3. Analyze and solve real-world case studies.",
        ];
  slides.push({
    title: "3. Learning Goals & Objectives",
    subtitle: "Specific competencies targeted by this material",
    bullets: objBullets,
    badge: "Learning Objectives",
  });

  // Slide 4: Capaian Hasil Kompetensi (Competency Outcomes)
  slides.push({
    title: "4. Competency Outcomes",
    subtitle: "Measurable outcomes and practical application of the training",
    bullets: [
      `Expected Outcome: ${module.competencyOutcomes || "Participants can independently and professionally apply the knowledge and skills learned."}`,
      `Assessment Method: ${module.assessmentMethod || "Knowledge Quiz & Self-Assessment"}`,
      `Digital Credential: An official competency certificate is automatically issued after the assessment result is verified.`,
    ],
    badge: "Hasil Kompetensi",
  });

  // Slide 5: Learning Guide & Evaluasi Kuis
  slides.push({
    title: "5. Learning Guide & Final Assessment",
    subtitle: "Preparation for the assessment quiz and certificate eligibility",
    bullets: [
      "Study the comprehensive module document below for deeper understanding.",
      "Continue to Tab 3 (Presentation Slides) to review the trainer’s visual materials.",
      `Complete the Assessment Quiz in Tab 4 to test your understanding and achieve a minimum score of ${module.passingScore}%.`,
    ],
    badge: "Learning Guide",
  });

  return slides;
}

type DynamicQuizQuestion = {
  id: number | string;
  question: string;
  options: string[];
};

/**
 * The trainer's official quiz only (graded and recorded on the server). A module
 * without one has no quiz here: passing is not possible until the trainer adds
 * it (decision 21 Okt 2026, migration 20261021100000).
 */
function getDynamicModuleQuiz(module: PublishedModuleDetail): DynamicQuizQuestion[] {
  return (module.quizQuestions ?? []).map((q, idx) => ({
    id: q.id ?? idx + 1,
    question: q.question,
    options: Array.isArray(q.options) && q.options.length >= 2 ? q.options : ["Pilihan A", "Pilihan B"],
  }));
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function InlinePdfReader({
  url,
  fileName,
  fileSize,
}: {
  url: string;
  fileName: string;
  fileSize: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const viewerUrl = `${url}#toolbar=1&navpanes=1&view=FitH&zoom=${zoom}`;

  useEffect(() => {
    const syncFullscreenState = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", syncFullscreenState);
    return () => document.removeEventListener("fullscreenchange", syncFullscreenState);
  }, []);

  const openFullscreen = async () => {
    try {
      await containerRef.current?.requestFullscreen();
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div
      ref={containerRef}
      className={`overflow-hidden border border-slate-300 bg-slate-900 shadow-lg ${
        isFullscreen ? "flex h-screen flex-col rounded-none" : "rounded-2xl"
      }`}
    >
      <div className="flex flex-col gap-3 border-b border-slate-700 bg-slate-900 px-4 py-3 text-white sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{fileName}</p>
          <p className="text-[11px] text-slate-300">Official module document • {formatBytes(fileSize)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-600 bg-slate-800">
            <button
              type="button"
              onClick={() => setZoom((value) => Math.max(50, value - 25))}
              className="p-2 text-slate-200 hover:bg-slate-700 hover:text-white"
              aria-label="Zoom out PDF"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="min-w-12 px-1 text-center text-xs font-semibold">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((value) => Math.min(200, value + 25))}
              className="p-2 text-slate-200 hover:bg-slate-700 hover:text-white"
              aria-label="Zoom in PDF"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={openFullscreen}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-bold hover:bg-slate-700"
          >
            <Maximize2 className="h-4 w-4" /> Fullscreen
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-bold hover:bg-slate-700"
          >
            <ExternalLink className="h-4 w-4" /> Open in New Tab
          </a>
          <a
            href={url}
            download={fileName}
            className="inline-flex items-center gap-1.5 rounded-lg bg-marine px-3 py-2 text-xs font-bold text-white hover:bg-marine/90"
          >
            <Download className="h-4 w-4" /> Download Document
          </a>
        </div>
      </div>
      <object
        key={viewerUrl}
        data={viewerUrl}
        type="application/pdf"
        className={isFullscreen ? "min-h-0 w-full flex-1 bg-white" : "h-[75vh] min-h-[640px] w-full bg-white lg:min-h-[800px]"}
        aria-label={`PDF reader for ${fileName}`}
      >
        <div className="grid min-h-[640px] place-items-center bg-white p-8 text-center">
          <div>
            <FileText className="mx-auto h-12 w-12 text-marine" />
            <p className="mt-3 text-sm font-bold text-navy">Your browser cannot display this PDF inline.</p>
            <a href={url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex rounded-lg bg-marine px-4 py-2 text-xs font-bold text-white">
              Open the document in a new tab
            </a>
          </div>
        </div>
      </object>
    </div>
  );
}

export function DynamicModuleLmsPlayer({ module }: { module: PublishedModuleDetail }) {
  const navigate = useNavigate();
  const { get, isCompleted } = useShortCourses();
  const enrollment = get(module.id);
  const done = isCompleted(module.id);

  const { data: myBioRes } = useQuery({
    queryKey: ["my-participant-biodata"],
    queryFn: () => getMyParticipantBiodata(),
    staleTime: 30 * 1000,
  });

  const dynamicSlides = getDynamicModuleSlides(module);
  const dynamicQuizQuestions = getDynamicModuleQuiz(module);

  // LMS Tab State
  const [activeTab, setActiveTab] = useState<"video" | "pdf" | "ppt" | "quiz" | "certificate">("video");
  const [completedSteps, setCompletedSteps] = useState<{
    video: boolean;
    pdf: boolean;
    ppt: boolean;
    quiz: boolean;
  }>({
    video: enrollment?.completedSteps?.video ?? false,
    pdf: enrollment?.completedSteps?.pdf ?? false,
    ppt: enrollment?.completedSteps?.ppt ?? false,
    quiz: done || (enrollment?.completedSteps?.quiz ?? false),
  });

  // Video State
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  // Interactive video (migration 20261202010000): the server decides when the video
  // step is done; the manual "Mark as Watched" button is not offered.
  const [interactiveVideo, setInteractiveVideo] = useState<{ enabled: boolean; completed: boolean } | null>(null);
  const isInteractiveVideo = Boolean(interactiveVideo?.enabled);
  const handleInteractiveStatus = (status: { enabled: boolean; completed: boolean }) => {
    setInteractiveVideo((prev) =>
      prev && prev.enabled === status.enabled && prev.completed === status.completed ? prev : status,
    );
    if (status.enabled && status.completed && !enrollment?.completedSteps?.video) {
      setCompletedSteps((prev) => (prev.video ? prev : { ...prev, video: true }));
      // Only a local enrollment record can be updated (admin/author preview has none);
      // the server progress is the record that counts, so a failure here is harmless.
      if (enrollment?.explicitlyEnrolled) {
        try {
          updateShortCourseSteps(module.id, { video: true });
        } catch {
          /* local copy only */
        }
      }
    }
  };

  // Overview Deck State (in Tab 2 Modul)
  const [overviewSlide, setOverviewSlide] = useState(0);
  const [showModuleSummary, setShowModuleSummary] = useState(false);

  // Quiz State
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(done);
  const [quizScore, setQuizScore] = useState<number | null>(done ? (enrollment?.score ?? null) : null);
  // Only the trainer's official quiz exists; it is graded and recorded on the server,
  // and the answer keys arrive only after a pass.
  const hasOfficialQuiz = dynamicQuizQuestions.length > 0;
  const gradeQuizFn = useServerFn(gradePublishedModuleQuiz);
  const [quizGrades, setQuizGrades] = useState<QuizGradeResult["results"]>(null);
  const [quizGrading, setQuizGrading] = useState(false);
  const correctAnswerAt = (idx: number) => quizGrades?.[idx]?.correctAnswer;

  // Keep state synced with enrollment changes
  useEffect(() => {
    if (enrollment?.completedSteps) {
      setCompletedSteps({
        video: Boolean(enrollment.completedSteps.video),
        pdf: Boolean(enrollment.completedSteps.pdf),
        ppt: Boolean(enrollment.completedSteps.ppt),
        quiz: done || Boolean(enrollment.completedSteps.quiz),
      });
    }
  }, [enrollment?.completedSteps, done]);

  // Interactive video: the next steps open only after the video (with every
  // checkpoint) is completed (manual test 3 Des: tab 2 opened before the video ended).
  const videoLocked = isInteractiveVideo && !interactiveVideo?.completed && !done;
  const VIDEO_LOCK_TEXT = "Selesaikan video pembelajaran terlebih dahulu, termasuk semua kuis sela. Tab berikutnya terbuka setelah video selesai.";
  const goTab = (tab: "video" | "pdf" | "ppt" | "quiz" | "certificate") => {
    if (tab !== "video" && videoLocked) {
      barunaToast(VIDEO_LOCK_TEXT);
      return;
    }
    setActiveTab(tab);
  };
  useEffect(() => {
    if (videoLocked && activeTab !== "video") setActiveTab("video");
  }, [videoLocked, activeTab]);
  const wasLocked = useRef(false);
  useEffect(() => {
    if (videoLocked) wasLocked.current = true;
    else if (wasLocked.current && isInteractiveVideo) {
      wasLocked.current = false;
      barunaToast("Video selesai. Module Material dan tab berikutnya sekarang terbuka.");
    }
  }, [videoLocked, isInteractiveVideo]);

  const handleToggleStep = (step: "video" | "pdf" | "ppt") => {
    const nextState = !completedSteps[step];
    setCompletedSteps((prev) => ({ ...prev, [step]: nextState }));
    updateShortCourseSteps(module.id, { [step]: nextState });
    barunaToast(nextState ? `Activity ${step.toUpperCase()} marked as completed!` : `${step.toUpperCase()} status updated.`);
  };

  const handleSubmitQuiz = async () => {
    if (quizGrading || !hasOfficialQuiz) return;
    setQuizGrading(true);
    let graded: QuizGradeResult;
    try {
      graded = await gradeQuizFn({
        data: {
          moduleId: module.id,
          answers: dynamicQuizQuestions.map((_, idx) => quizAnswers[idx]),
          // Questions arrive in this participant's own order; the server grades in that order.
          orderVersion: module.quizOrderVersion,
        },
      });
    } catch (err) {
      barunaToast(err instanceof Error ? err.message : "Gagal menilai kuis. Silakan coba lagi.");
      return;
    } finally {
      setQuizGrading(false);
    }

    setQuizGrades(graded.results);
    setQuizScore(graded.score);
    setQuizSubmitted(true);

    if (!graded.record.recorded) {
      barunaToast(
        graded.record.reason === "already_passed"
          ? "Anda sudah lulus modul ini; hasil percobaan ini tidak mengubah catatan kelulusan."
          : `Nilai: ${graded.score}%. Hasil tidak dicatat karena akun ini bukan peserta yang pendaftarannya disetujui (pratinjau).`,
      );
      return;
    }
    if (graded.passed) {
      // The pass is recorded on the server; refresh the local copy from it.
      await syncWithCloud();
      barunaToast(`Selamat! Anda lulus dengan nilai ${graded.score}% (batas lulus ${graded.passingScore}%). Kelulusan tercatat di server.`);
      setActiveTab("certificate");
    } else {
      barunaToast(`Nilai Anda ${graded.score}%, di bawah batas lulus ${graded.passingScore}%. Silakan pelajari materi lalu coba lagi.`);
    }
  };

  const handleRetakeQuiz = () => {
    setQuizGrades(null);
    setQuizAnswers({});
    setQuizSubmitted(false);
    setQuizScore(null);
  };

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
    barunaToast("Completion certificate downloaded successfully!");
  };

  const handleOpenCertificate = () => {
    openCertificatePdf(getCertData());
  };

  const topic = module.topic;
  const passingScore = module.passingScore;

  // 1. Presentation Slides (PPTX or PDF Slide)
  const pptDoc = module.documents.find(
    (d) =>
      d.type === "Presentation slides (PDF or PPT)" ||
      d.type?.toLowerCase().includes("presentation") ||
      d.type?.toLowerCase().includes("slide") ||
      d.type?.toLowerCase().includes("tayang") ||
      d.name.toLowerCase().match(/\.(ppt|pptx)$/) ||
      d.fileType?.includes("presentation") ||
      d.fileType?.includes("powerpoint"),
  );

  // 2. Complete Module Document (PDF / DOCX / Naskah Modul)
  const moduleDoc =
    module.documents.find(
      (d) =>
        d.type === "Complete module document (PDF)" ||
        d.type?.toLowerCase().includes("complete module") ||
        d.type?.toLowerCase().includes("naskah") ||
        d.type?.toLowerCase().includes("handbook"),
    ) ||
    module.documents.find(
      (d) =>
        d !== pptDoc &&
        !d.type?.toLowerCase().includes("presentation") &&
        !d.type?.toLowerCase().includes("slide") &&
        !d.type?.toLowerCase().includes("trainer guide") &&
        !d.type?.toLowerCase().includes("evaluation") &&
        !d.type?.toLowerCase().includes("quiz") &&
        !d.type?.toLowerCase().includes("video") &&
        !d.type?.toLowerCase().includes("cover") &&
        (d.fileType?.includes("pdf") ||
          d.name.toLowerCase().endsWith(".pdf") ||
          d.name.toLowerCase().endsWith(".docx")),
    );

  // 3. Trainer Guide
  const trainerGuideDoc = module.documents.find(
    (d) =>
      d.type === "Trainer guide" ||
      d.type?.toLowerCase().includes("trainer guide") ||
      d.type?.toLowerCase().includes("panduan") ||
      d.name.toLowerCase().includes("trainer_guide"),
  );

  // 4. Evaluation Form
  const evaluationDoc = module.documents.find(
    (d) =>
      d.type === "Evaluation form" ||
      d.type?.toLowerCase().includes("evaluation") ||
      d.type?.toLowerCase().includes("evaluasi") ||
      d.name.toLowerCase().includes("evaluation"),
  );

  // 5. Video
  const vidDoc = module.documents.find(
    (d) =>
      d.type?.toLowerCase().includes("video") ||
      d.fileType?.includes("video") ||
      d.name.toLowerCase().match(/\.(mp4|webm|mov)$/) ||
      (d.downloadUrl &&
        (d.downloadUrl.includes("youtube.com") ||
          d.downloadUrl.includes("youtu.be") ||
          d.downloadUrl.includes("vimeo.com"))),
  );

  // Check if PPT is in PDF format for inline rendering
  const isPptInPdfFormat = Boolean(
    pptDoc?.downloadUrl &&
      (pptDoc.downloadUrl.toLowerCase().includes(".pdf") ||
        pptDoc.fileType?.includes("pdf") ||
        pptDoc.name.toLowerCase().endsWith(".pdf")),
  );

  // Check if PPT is a tiny placeholder file (e.g. 50 bytes)
  const isPptVerySmall = Boolean(pptDoc && pptDoc.size > 0 && pptDoc.size < 1024);

  const stepsDoneCount =
    (completedSteps.video ? 1 : 0) +
    (completedSteps.pdf ? 1 : 0) +
    (completedSteps.ppt ? 1 : 0) +
    (done || completedSteps.quiz ? 1 : 0);
  const totalSteps = 4;
  const progressPct = Math.min(100, Math.round((stepsDoneCount / totalSteps) * 100));

  const aside = (
    <div className="space-y-5">
      {/* Module Progress Card */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="flex items-center justify-between">
          <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[0.65rem] font-bold text-foreground/70">
            MOD-{module.id.slice(0, 8).toUpperCase()}
          </span>
          {done ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-success">
              <CheckCircle2 className="h-3 w-3" /> COMPLETED 100%
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-marine/15 px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-marine">
              <Sparkles className="h-3 w-3" /> Sedang Berjalan
            </span>
          )}
        </div>

        <h3 className="mt-3 font-display text-base font-bold text-navy">Learning Progress</h3>

        {/* Progress Bar */}
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
            <span>{stepsDoneCount} of {totalSteps} Activities Completed</span>
            <span className="font-bold text-marine">{progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                done ? "bg-emerald-600" : "bg-marine"
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Step List in Sidebar */}
        <div className="mt-4 space-y-1.5 text-xs [&_button[aria-disabled=true]]:cursor-not-allowed [&_button[aria-disabled=true]]:opacity-45">
          <button
            onClick={() => setActiveTab("video")}
            className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition ${
              activeTab === "video" ? "bg-marine/10 font-bold text-marine" : "hover:bg-muted text-muted-foreground"
            }`}
          >
            <span className="flex items-center gap-2">
              <Video className="h-3.5 w-3.5" /> 1. Video Lecture
            </span>
            {completedSteps.video ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
            ) : (
              <span className="text-[10px] text-muted-foreground">Belum</span>
            )}
          </button>

          <button
            onClick={() => goTab("pdf")}
            aria-disabled={videoLocked || undefined}
            className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition ${
              activeTab === "pdf" ? "bg-marine/10 font-bold text-marine" : "hover:bg-muted text-muted-foreground"
            }`}
          >
            <span className="flex items-center gap-2">
              <FileText className="h-3.5 w-3.5" /> 2. Module Material
            </span>
            {completedSteps.pdf ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
            ) : (
              <span className="text-[10px] text-muted-foreground">Belum</span>
            )}
          </button>

          <button
            onClick={() => goTab("ppt")}
            aria-disabled={videoLocked || undefined}
            className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition ${
              activeTab === "ppt" ? "bg-marine/10 font-bold text-marine" : "hover:bg-muted text-muted-foreground"
            }`}
          >
            <span className="flex items-center gap-2">
              <Presentation className="h-3.5 w-3.5" /> 3. Presentation Slides
            </span>
            {completedSteps.ppt ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
            ) : (
              <span className="text-[10px] text-muted-foreground">Belum</span>
            )}
          </button>

          <button
            onClick={() => goTab("quiz")}
            aria-disabled={videoLocked || undefined}
            className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition ${
              activeTab === "quiz" ? "bg-marine/10 font-bold text-marine" : "hover:bg-muted text-muted-foreground"
            }`}
          >
            <span className="flex items-center gap-2">
              <ListChecks className="h-3.5 w-3.5" /> 4. Assessment Quiz
            </span>
            {done || completedSteps.quiz ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
            ) : (
              <span className="text-[10px] text-muted-foreground">Min {passingScore}%</span>
            )}
          </button>

          <button
            onClick={() => goTab("certificate")}
            aria-disabled={videoLocked || undefined}
            className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition ${
              activeTab === "certificate" ? "bg-amber-500/10 font-bold text-amber-700 dark:text-amber-400" : "hover:bg-muted text-muted-foreground"
            }`}
          >
            <span className="flex items-center gap-2">
              <Award className="h-3.5 w-3.5" /> 5. Certificate
            </span>
            {done ? (
              <Trophy className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <span className="text-[10px] text-muted-foreground">Locked</span>
            )}
          </button>
        </div>

        <div className="mt-5 space-y-2.5">
          {done ? (
            <div className="rounded-xl border border-success/40 bg-success/5 p-3 text-xs text-success">
              <p className="flex items-center gap-1.5 font-bold">
                <Award className="h-4 w-4" /> Module Completed
              </p>
              <p className="mt-1 text-success/80">
                Nilai kuis resmi: <strong>{enrollment?.score ?? quizScore ?? "-"}%</strong>. Kelulusan tercatat di server BARUNA.
              </p>
              <button
                onClick={handleDownloadCertificate}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition"
              >
                <Download className="h-3.5 w-3.5" /> Download Certificate (PDF)
              </button>
            </div>
          ) : (
            <Link
              to="/academy/learn"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/40 py-2 text-xs font-semibold text-foreground/80 hover:bg-muted"
            >
              ← Back to My Learning
            </Link>
          )}
          <Link
            to="/academy/self-paced/$code"
            params={{ code: module.id }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-card py-2 text-xs font-semibold text-muted-foreground hover:text-navy"
          >
            View Summary &amp; Syllabus
          </Link>
        </div>
      </div>

      {/* Trainer Profile Card */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <span className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
          MODULE INSTRUCTOR
        </span>
        <div className="mt-3 flex items-start gap-3">
          {module.trainer.avatarUrl ? (
            <img
              src={module.trainer.avatarUrl}
              alt={module.trainer.name}
              className="h-11 w-11 rounded-full object-cover ring-2 ring-marine/20"
            />
          ) : (
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-marine/15 font-display text-sm font-bold text-marine">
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
      </div>
    </div>
  );

  return (
    <AcademyShell active="my-learning" aside={aside}>
      <Toaster />
      <div className="space-y-6">
        {/* Breadcrumb */}
        <nav className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link to="/academy" className="font-medium text-foreground/70 hover:text-marine">Academy</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link to="/academy/learn" className="font-medium text-foreground/70 hover:text-marine">My Learning</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-semibold text-navy truncate max-w-xs">{module.title}</span>
        </nav>

        {/* LMS Header Banner */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-marine/10 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-marine">
                  SELF-PACED LEARNING
                </span>
                <span className="rounded-md bg-muted px-2 py-1 font-mono text-[0.65rem] font-bold text-foreground/70">
                  MOD-{module.id.slice(0, 8).toUpperCase()}
                </span>
                {done ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-success/15 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-success">
                    <CheckCircle2 className="h-3 w-3" /> Selesai
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-blue-700">
                    <Clock className="h-3 w-3" /> LEARNING IN PROGRESS
                  </span>
                )}
              </div>
              <h1 className="mt-3 font-display text-2xl font-extrabold text-navy sm:text-3xl">
                {module.title}
              </h1>
              <p className="mt-2 text-xs text-muted-foreground">
                Prepared by <span className="font-semibold text-navy">{module.trainer.name}</span> • {module.hours} learning hours (JP) • Passing Grade {passingScore}%
              </p>
            </div>

            <Link
              to="/academy/self-paced/$code"
              params={{ code: module.id }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs font-semibold text-foreground/80 hover:bg-muted transition"
            >
              <BookOpen className="h-3.5 w-3.5" /> View Module Summary
            </Link>
          </div>
        </div>

        {/* 5-TAB INTERACTIVE LMS PLAYER NAVIGATION */}
        <div className="rounded-2xl border border-border bg-card p-2 shadow-soft">
          {videoLocked && (
            <p className="mb-2 flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              <Lock className="h-3.5 w-3.5 shrink-0" /> {VIDEO_LOCK_TEXT}
            </p>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 [&_button[aria-disabled=true]]:cursor-not-allowed [&_button[aria-disabled=true]]:opacity-45">
            <button
              onClick={() => setActiveTab("video")}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
                activeTab === "video"
                  ? "bg-marine text-white shadow-xs"
                  : "bg-muted/40 text-foreground/80 hover:bg-muted"
              }`}
            >
              <Video className="h-4 w-4 shrink-0" />
              <span>1. Video Lecture</span>
              {completedSteps.video && <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0 ml-1" />}
            </button>

            <button
              onClick={() => goTab("pdf")}
              aria-disabled={videoLocked || undefined}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
                activeTab === "pdf"
                  ? "bg-marine text-white shadow-xs"
                  : "bg-muted/40 text-foreground/80 hover:bg-muted"
              }`}
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span>2. Module Material</span>
              {completedSteps.pdf && <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0 ml-1" />}
            </button>

            <button
              onClick={() => goTab("ppt")}
              aria-disabled={videoLocked || undefined}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
                activeTab === "ppt"
                  ? "bg-marine text-white shadow-xs"
                  : "bg-muted/40 text-foreground/80 hover:bg-muted"
              }`}
            >
              <Presentation className="h-4 w-4 shrink-0" />
              <span>3. Presentation Slides</span>
              {completedSteps.ppt && <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0 ml-1" />}
            </button>

            <button
              onClick={() => goTab("quiz")}
              aria-disabled={videoLocked || undefined}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
                activeTab === "quiz"
                  ? "bg-marine text-white shadow-xs"
                  : "bg-muted/40 text-foreground/80 hover:bg-muted"
              }`}
            >
              <ListChecks className="h-4 w-4 shrink-0" />
              <span>4. Assessment Quiz</span>
              {(done || completedSteps.quiz) && <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0 ml-1" />}
            </button>

            <button
              onClick={() => goTab("certificate")}
              aria-disabled={videoLocked || undefined}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
                activeTab === "certificate"
                  ? "bg-amber-600 text-white shadow-xs"
                  : done
                    ? "bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20"
                    : "bg-muted/40 text-foreground/80 hover:bg-muted"
              }`}
            >
              <Award className="h-4 w-4 shrink-0" />
              <span>5. Certificate</span>
              {done && <Trophy className="h-3 w-3 text-amber-300 shrink-0 ml-1" />}
            </button>
          </div>
        </div>

        {/* TAB CONTENT: 1. VIDEO MATERI */}
        {activeTab === "video" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-navy">
                    Main Learning Video
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Paparan materi interaktif oleh {module.trainer.name}.
                  </p>
                </div>
                {isInteractiveVideo ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                      interactiveVideo?.completed
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                        : "bg-muted text-muted-foreground border border-border"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {interactiveVideo?.completed ? "Completed ✓" : "Tercatat otomatis saat video selesai"}
                  </span>
                ) : (
                <button
                  onClick={() => handleToggleStep("video")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    completedSteps.video
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                      : "bg-marine text-white hover:bg-marine/90"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {completedSteps.video ? "Completed ✓" : "Mark as Watched"}
                </button>
                )}
              </div>

              {/* Video Player Display: interactive video when the module has one, otherwise the legacy player. */}
              <InteractiveVideoPlayer
                moduleId={module.id}
                onStatus={handleInteractiveStatus}
                fallback={
              <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-800 shadow-inner flex flex-col justify-center items-center">
                {vidDoc?.downloadUrl ? (
                  vidDoc.downloadUrl.includes("youtube.com") || vidDoc.downloadUrl.includes("youtu.be") ? (
                    <iframe
                      src={
                        vidDoc.downloadUrl.includes("embed")
                          ? vidDoc.downloadUrl
                          : `https://www.youtube.com/embed/${vidDoc.downloadUrl.split("v=")[1]?.split("&")[0] || (vidDoc.downloadUrl || "").split("/").pop()}`
                      }
                      title={module.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : vidDoc.downloadUrl.includes("vimeo.com") ? (
                    <iframe
                      src={`https://player.vimeo.com/video/${(vidDoc.downloadUrl || "").split("/").pop()}`}
                      title={module.title}
                      allow="autoplay; fullscreen; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <video
                      src={vidDoc.downloadUrl}
                      controls
                      className="w-full h-full object-contain"
                    />
                  )
                ) : isVideoPlaying ? (
                  <div className="p-8 text-center max-w-md">
                    <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-marine/20 text-marine animate-pulse mb-4">
                      <Play className="h-8 w-8 ml-1" />
                    </div>
                    <p className="text-sm font-bold text-white">Playing the learning video...</p>
                    <p className="text-xs text-slate-400 mt-2">
                      Sesi 1: Introduksi Standar &amp; Terminologi Pembelajaran.
                    </p>
                    <button
                      onClick={() => setIsVideoPlaying(false)}
                      className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
                    >
                      Jeda Pemutaran
                    </button>
                  </div>
                ) : (
                  <div className="p-8 text-center max-w-md">
                    <button
                      onClick={() => setIsVideoPlaying(true)}
                      className="group mx-auto grid h-20 w-20 place-items-center rounded-full bg-marine text-white shadow-xl hover:scale-105 transition-all mb-4"
                    >
                      <Play className="h-10 w-10 ml-1.5 group-hover:scale-110 transition-transform" />
                    </button>
                    <h3 className="text-base font-bold text-white">
                      {module.title}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Introductory video duration: ~{module.hours * 30} Minutes • Self-Paced Learning Video
                    </p>
                    <button
                      onClick={() => setIsVideoPlaying(true)}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white px-4 py-2 text-xs font-semibold backdrop-blur transition"
                    >
                      <PlayCircle className="h-4 w-4" /> Watch Video
                    </button>
                  </div>
                )}
              </div>
                }
              />

              {/* Video Chapters Outline */}
              <div className="mt-6 pt-6 border-t border-border">
                <h3 className="font-display text-sm font-bold text-navy mb-3">
                  Video Syllabus &amp; Chapters
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {module.learningObjectives.length > 0 ? (
                    module.learningObjectives.map((obj, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2.5 p-3 rounded-xl border border-border/80 bg-muted/20 text-xs"
                      >
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-marine/10 text-marine font-bold text-[10px]">
                          {i + 1}
                        </span>
                        <span className="text-foreground/85 leading-relaxed">{obj}</span>
                      </div>
                    ))
                  ) : (
                    <div className="p-3 rounded-xl border border-border bg-muted/20 text-xs text-muted-foreground">
                      The material covers core concepts, real-world case studies, and assessment preparation.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  disabled={videoLocked}
                  onClick={() => {
                    if (!isInteractiveVideo && !completedSteps.video) handleToggleStep("video");
                    goTab("pdf");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-bold text-white hover:bg-marine/90 transition shadow-xs disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {videoLocked ? (
                    <>
                      <Lock className="h-4 w-4" /> Selesaikan video dulu
                    </>
                  ) : (
                    <>
                      Continue to Module Material <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB CONTENT: 2. MODUL (RINGKASAN & NASKAH LENGKAP) */}
        {activeTab === "pdf" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                <div>
                  <h2 className="font-display text-lg font-bold text-navy">
                    Learning Module &amp; Materials
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Official curriculum summary, syllabus, and complete module document.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {moduleDoc?.downloadUrl && (
                    <a
                      href={moduleDoc.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-marine bg-card px-3.5 py-2 text-xs font-bold text-marine hover:bg-marine hover:text-white transition shadow-2xs"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Document ({formatBytes(moduleDoc.size)})
                    </a>
                  )}
                  <button
                    onClick={() => handleToggleStep("pdf")}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      completedSteps.pdf
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                        : "bg-marine text-white hover:bg-marine/90"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {completedSteps.pdf ? "Completed ✓" : "Mark Module as Read"}
                  </button>
                </div>
              </div>

              {/* The official PDF is the primary learning surface. Its URL is a
                  short-lived signed Storage URL produced by the server loader. */}
              {moduleDoc?.downloadUrl &&
              (moduleDoc.fileType?.toLowerCase().includes("pdf") || moduleDoc.name.toLowerCase().endsWith(".pdf")) ? (
                <InlinePdfReader
                  url={moduleDoc.downloadUrl}
                  fileName={moduleDoc.name}
                  fileSize={moduleDoc.size}
                />
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                  <FileText className="mx-auto h-10 w-10 text-slate-400" />
                  <h3 className="mt-3 text-sm font-bold text-navy">Inline PDF preview is not available</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Use the document action below to open or download the complete module material.
                  </p>
                </div>
              )}

              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => setShowModuleSummary((value) => !value)}
                  className="inline-flex items-center gap-2 rounded-xl border border-marine/30 bg-marine/5 px-4 py-2.5 text-xs font-bold text-marine hover:bg-marine/10"
                  aria-expanded={showModuleSummary}
                >
                  <BookOpen className="h-4 w-4" />
                  {showModuleSummary ? "Hide Summary & Syllabus" : "View Summary & Syllabus"}
                  <ChevronRight className={`h-4 w-4 transition-transform ${showModuleSummary ? "rotate-90" : ""}`} />
                </button>
              </div>

              {/* Curriculum summary remains available as a secondary, collapsible deck. */}
              {showModuleSummary && (
              <div className="mt-4 rounded-2xl border-2 border-slate-800 bg-slate-900 p-6 text-white shadow-lg min-h-[300px] flex flex-col justify-between mb-6">
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3 mb-4">
                    <span className="rounded-full bg-marine/30 text-marine px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                      {dynamicSlides[overviewSlide]?.badge || "Module Summary"}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">
                      Page {overviewSlide + 1} of {dynamicSlides.length}
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-bold text-white">
                    {dynamicSlides[overviewSlide]?.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {dynamicSlides[overviewSlide]?.subtitle}
                  </p>

                  <div className="mt-5 space-y-2.5">
                    {dynamicSlides[overviewSlide]?.bullets.map((b, i) => (
                      <div key={i} className="flex items-start gap-2.5 text-xs text-slate-200">
                        <span className="mt-1 h-1.5 w-1.5 rounded-full bg-marine shrink-0" />
                        <span className="leading-relaxed">{b}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-8 pt-4 border-t border-slate-800 flex items-center justify-between">
                  <button
                    disabled={overviewSlide === 0}
                    onClick={() => setOverviewSlide((prev) => Math.max(0, prev - 1))}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition"
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </button>
                  <div className="flex items-center gap-1">
                    {dynamicSlides.map((_, idx) => (
                      <button
                        key={idx}
                        onClick={() => setOverviewSlide(idx)}
                        className={`h-2 rounded-full transition-all ${
                          overviewSlide === idx ? "w-6 bg-marine" : "w-2 bg-slate-700"
                        }`}
                        title={`Page ${idx + 1}`}
                      />
                    ))}
                  </div>
                  <button
                    disabled={overviewSlide === dynamicSlides.length - 1}
                    onClick={() => setOverviewSlide((prev) => Math.min(dynamicSlides.length - 1, prev + 1))}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition"
                  >
                    Selanjutnya <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              )}

              {/* Document details and fallback actions. */}
              <div className="mt-6 rounded-xl border border-border bg-muted/10 p-6">
                <div className="flex items-start gap-4">
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-destructive/10 text-destructive">
                    <FileText className="h-7 w-7" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-block rounded-md bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive uppercase tracking-wider mb-1">
                      Verified Module Document
                    </span>
                    <h3 className="font-display text-base font-bold text-navy">
                      {moduleDoc?.name || `Module Document: ${module.title}.pdf`}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      File Size: {formatBytes(moduleDoc?.size ?? 0)} • Prepared by {module.trainer.name}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {moduleDoc?.downloadUrl ? (
                        <>
                          <a
                            href={moduleDoc.downloadUrl}
                            download={moduleDoc.name}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-4 py-2 text-xs font-bold text-white hover:bg-navy/90 transition shadow-2xs"
                          >
                            <Download className="h-3.5 w-3.5" /> Download Module Document (PDF)
                          </a>
                          <a
                            href={moduleDoc.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 text-xs font-bold text-navy hover:bg-muted transition shadow-2xs"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Open in New Tab
                          </a>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-marine/10 text-marine px-3 py-1.5 text-xs font-medium">
                          Module document is ready for learning access
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Supplementary Attached Documents (Trainer Guide, Evaluation, etc.) */}
                {(trainerGuideDoc || evaluationDoc) && (
                  <div className="mt-6 pt-5 border-t border-border/80">
                    <h4 className="font-display text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                      <FileCheck className="h-4 w-4 text-marine" /> Supporting Module Files
                    </h4>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {trainerGuideDoc && (
                        <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-card">
                          <div className="min-w-0 flex-1 pr-2">
                            <p className="text-xs font-bold text-navy truncate">{trainerGuideDoc.name}</p>
                            <p className="text-[11px] text-muted-foreground">Trainer Guide ({formatBytes(trainerGuideDoc.size)})</p>
                          </div>
                          {trainerGuideDoc.downloadUrl && (
                            <a
                              href={trainerGuideDoc.downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 p-1.5 rounded-lg bg-muted hover:bg-marine hover:text-white text-muted-foreground transition"
                              title="Download Trainer Guide"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      )}
                      {evaluationDoc && (
                        <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-card">
                          <div className="min-w-0 flex-1 pr-2">
                            <p className="text-xs font-bold text-navy truncate">{evaluationDoc.name}</p>
                            <p className="text-[11px] text-muted-foreground">Evaluation Form ({formatBytes(evaluationDoc.size)})</p>
                          </div>
                          {evaluationDoc.downloadUrl && (
                            <a
                              href={evaluationDoc.downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 p-1.5 rounded-lg bg-muted hover:bg-marine hover:text-white text-muted-foreground transition"
                              title="Download Evaluation Form"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6 flex items-center justify-between">
                <button
                  onClick={() => setActiveTab("video")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-navy"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Video
                </button>
                <button
                  onClick={() => {
                    handleToggleStep("pdf");
                    setActiveTab("ppt");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-bold text-white hover:bg-marine/90 transition shadow-xs"
                >
                  Continue to Presentation Slides <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB CONTENT: 3. SLIDE PPT (LEMBAR PEMBACA SLIDE & BERKAS PRESENTASI) */}
        {activeTab === "ppt" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                <div>
                  <h2 className="font-display text-lg font-bold text-navy">
                    Presentation Slides &amp; Materials
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Trainer presentation slides for guided and independent study.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {pptDoc?.downloadUrl && (
                    <a
                      href={pptDoc.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-600/30 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-700 hover:bg-amber-100 transition shadow-2xs"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Slides ({formatBytes(pptDoc.size)})
                    </a>
                  )}
                  <button
                    onClick={() => handleToggleStep("ppt")}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      completedSteps.ppt
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                        : "bg-marine text-white hover:bg-marine/90"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {completedSteps.ppt ? "Completed ✓" : "Mark Slides as Reviewed"}
                  </button>
                </div>
              </div>

              {/* 1. KARTU BERKAS PRESENTASI RESMI */}
              {pptDoc && (
                <div className="rounded-xl border border-amber-300/80 bg-amber-50/70 p-5 shadow-2xs mb-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-600/10 text-amber-700">
                        <Presentation className="h-6 w-6" />
                      </span>
                      <div>
                        <span className="inline-block rounded-md bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                          Official Presentation Slides
                        </span>
                        <h3 className="font-display text-base font-bold text-navy">
                          {pptDoc.name || `Slides: ${module.title}.pptx`}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          File Size: {formatBytes(pptDoc.size)} • Prepared by {module.trainer.name}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                      {pptDoc.downloadUrl && (
                        <>
                          <a
                            href={pptDoc.downloadUrl}
                            download={pptDoc.name}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 transition shadow-2xs"
                          >
                            <Download className="h-3.5 w-3.5" /> Download Slides
                          </a>
                          <a
                            href={pptDoc.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 transition shadow-2xs"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Open File
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 2. LEMBAR PEMBACA PDF SLIDE INTERAKTIF (IFRAME READER) */}
              {isPptInPdfFormat && pptDoc?.downloadUrl ? (
                <div className="overflow-hidden rounded-xl border border-border bg-white shadow-inner">
                  <div className="bg-muted/60 px-4 py-2 text-xs font-semibold text-navy flex items-center justify-between border-b border-border">
                    <span className="flex items-center gap-1.5">
                      <Presentation className="h-4 w-4 text-marine" /> Interactive PDF Slide Viewer:
                    </span>
                    <a
                      href={pptDoc.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-marine hover:underline inline-flex items-center gap-1"
                    >
                      <ExternalLink className="h-3 w-3" /> Layar Penuh
                    </a>
                  </div>
                  <iframe
                    src={pptDoc.downloadUrl}
                    title={pptDoc.name}
                    className="w-full h-[650px] border-0 bg-slate-900"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-5">
                  <div className="flex items-start gap-3">
                    <Info className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        Presentation File Format (.PPTX)
                      </h4>
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                        The presentation file above is in Microsoft PowerPoint format (<code>.pptx</code>). It can be downloaded and opened with PowerPoint, Google Slides, or WPS Office.
                      </p>
                      {isPptVerySmall && (
                        <p className="mt-2 text-xs text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                          ⚠️ <strong>Testing Note:</strong> The uploaded <code>{pptDoc?.name}</code> file is a 50 B mock/placeholder text file, so PowerPoint will not recognize it as a complete presentation. In production, upload a valid PPTX file or a PDF slide deck.
                        </p>
                      )}
                      <p className="mt-2 text-[11px] text-slate-500">
                        💡 <em>Trainer Tip:</em> To display slides directly in the learning space without requiring a download, trainers can export the presentation to <strong>PDF</strong> when submitting the module.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. KEY TAKEAWAYS / POIN KRUSIAL MATERI TAYANG */}
              <div className="mt-6 rounded-xl border border-border bg-card p-5">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-navy mb-3 flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4 text-marine" /> Key Points Before Taking the Assessment
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs text-muted-foreground">
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
                    <span className="font-semibold text-navy block mb-1">1. Core Concept Mastery</span>
                    Review the definitions, operating principles, and reference standards presented in the module and learning video.
                  </div>
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
                    <span className="font-semibold text-navy block mb-1">2. Competency Outcomes</span>
                    Ensure all competency outcomes ({module.competencyOutcomes || "applied competency mastery"}) have been fully understood.
                  </div>
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
                    <span className="font-semibold text-navy block mb-1">3. Assessment &amp; Passing Score</span>
                    The assessment requires a minimum score of <strong>{passingScore}%</strong> to unlock the digital certificate.
                  </div>
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
                    <span className="font-semibold text-navy block mb-1">4. Retake Opportunities</span>
                    If you do not reach the passing score, you may review the module and retake the assessment at any time.
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between">
                <button
                  onClick={() => setActiveTab("pdf")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-navy"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Module Material
                </button>
                <button
                  onClick={() => {
                    handleToggleStep("ppt");
                    setActiveTab("quiz");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-bold text-white hover:bg-marine/90 transition shadow-xs"
                >
                  Continue to Assessment Quiz <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB CONTENT: 4. KUIS KELULUSAN */}
        {activeTab === "quiz" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                <div>
                  <h2 className="font-display text-lg font-bold text-navy">
                    Module Assessment Quiz
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Passing Grade: <strong>{passingScore}%</strong> • {dynamicQuizQuestions.length} Soal Pilihan Ganda
                  </p>
                  {isInteractiveVideo && !interactiveVideo?.completed && !done && (
                    <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Kuis akhir terbuka setelah video pembelajaran (Tab 1) selesai ditonton, termasuk kuis selanya.
                    </p>
                  )}
                </div>
                {quizSubmitted && quizScore !== null && (
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
                        quizScore >= passingScore
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                          : "bg-destructive/10 text-destructive border border-destructive/30"
                      }`}
                    >
                      {quizScore >= passingScore ? <CheckCircle2 className="h-4 w-4" /> : null}
                      Your Score: {quizScore}% {quizScore >= passingScore ? "(PASSED)" : "(NOT PASSED)"}
                    </span>
                    <button
                      onClick={handleRetakeQuiz}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <RotateCcw className="h-3 w-3" /> Retake Quiz
                    </button>
                  </div>
                )}
              </div>

              {!hasOfficialQuiz && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
                  <p className="font-bold">Kuis resmi belum tersedia</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    Trainer modul ini belum menambahkan kuis penilaian. Materi tetap bisa Anda pelajari, tetapi kelulusan
                    dan sertifikat baru bisa dicatat setelah kuis resmi tersedia.
                  </p>
                </div>
              )}

              {/* Questions List */}
              <div className="space-y-6">
                {dynamicQuizQuestions.map((q, qIndex) => {
                  const selectedAnswer = quizAnswers[qIndex];
                  const correctAnswer = correctAnswerAt(qIndex);
                  const isCorrect = correctAnswer !== undefined && selectedAnswer === correctAnswer;

                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-border bg-background p-5 transition-all"
                    >
                      <div className="flex items-start gap-3">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-marine/15 text-xs font-bold text-marine">
                          {qIndex + 1}
                        </span>
                        <div className="flex-1">
                          <p className="text-sm font-bold text-navy">{q.question}</p>
                          <div className="mt-3 space-y-2">
                            {q.options.map((opt, optIndex) => {
                              const isSelected = selectedAnswer === optIndex;
                              let optClasses = "border-border hover:bg-muted/40 text-foreground/80";

                              if (quizSubmitted) {
                                if (optIndex === correctAnswer) {
                                  optClasses = "border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold";
                                } else if (isSelected && !isCorrect) {
                                  optClasses = "border-destructive bg-destructive/10 text-destructive";
                                }
                              } else if (isSelected) {
                                optClasses = "border-marine bg-marine/10 text-navy font-semibold";
                              }

                              return (
                                <button
                                  key={optIndex}
                                  disabled={quizSubmitted}
                                  onClick={() => setQuizAnswers((prev) => ({ ...prev, [qIndex]: optIndex }))}
                                  className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left text-xs transition ${optClasses}`}
                                >
                                  <span className="font-bold text-muted-foreground uppercase">
                                    {String.fromCharCode(65 + optIndex)}.
                                  </span>
                                  <span>{opt}</span>
                                </button>
                              );
                            })}
                          </div>

                          {quizSubmitted && correctAnswer !== undefined && (
                            <div className="mt-3 rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
                              <strong>Penjelasan:</strong>{" "}
                              {quizGrades?.[qIndex]?.explanation ||
                                `Pilihan ${String.fromCharCode(65 + correctAnswer)} adalah jawaban yang tepat untuk pertanyaan ini.`}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 pt-4 border-t border-border flex items-center justify-between">
                <button
                  onClick={() => setActiveTab("ppt")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-navy"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Presentation Slides
                </button>

                {!quizSubmitted ? (
                  <button
                    disabled={!hasOfficialQuiz || quizGrading || Object.keys(quizAnswers).length < dynamicQuizQuestions.length}
                    onClick={handleSubmitQuiz}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-6 py-2.5 text-xs font-bold text-white hover:bg-marine/90 disabled:opacity-50 disabled:pointer-events-none transition shadow-xs"
                  >
                    {quizGrading ? "Menilai jawaban…" : "Submit Quiz Answers"} <CheckCircle2 className="h-4 w-4" />
                  </button>
                ) : done ? (
                  <button
                    onClick={() => setActiveTab("certificate")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-amber-700 transition shadow-xs"
                  >
                    Open Certificate <Award className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    onClick={handleRetakeQuiz}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-6 py-2.5 text-xs font-bold text-white hover:bg-marine/90 transition shadow-xs"
                  >
                    <RotateCcw className="h-4 w-4" /> Retake Quiz
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB CONTENT: 5. SERTIFIKAT KELULUSAN */}
        {activeTab === "certificate" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
              {done ? (
                <div className="text-center py-4">
                  <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-amber-500/10 text-amber-600 mb-4">
                    <Trophy className="h-9 w-9" />
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-navy">
                    Congratulations on Completing the Module!
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-lg text-xs text-muted-foreground leading-relaxed">
                    You have completed all learning activities and passed the module assessment. Your official certificate has been issued.
                  </p>

                  {/* Official KKP STTP Certificate Card */}
                  <div className="mx-auto mt-6 max-w-2xl rounded-2xl border-2 border-navy/20 bg-card p-6 sm:p-8 text-left shadow-card">
                    {/* Header: Title & Nomor Surat */}
                    <div className="text-center pb-4 border-b border-border">
                      <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-700">
                        <Award className="h-7 w-7" />
                      </div>
                      <h3 className="font-display text-lg sm:text-xl font-extrabold uppercase tracking-wide text-navy">
                        SURAT TANDA TAMAT PELATIHAN
                      </h3>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-muted-foreground">
                        Nomor : B.589/BDA/RSDM.510/V/2026
                      </p>
                      <p className="mt-3 text-[11px] leading-relaxed text-foreground/80 text-justify sm:text-center">
                        Pusat Pelatihan dan Penyuluhan Kelautan dan Perikanan berdasarkan Undang-undang Nomor 20 Tahun 2023 tentang Aparatur Sipil Negara, serta ketentuan pelaksanaannya menyatakan bahwa :
                      </p>
                    </div>

                    {/* Identitas Peserta: Foto di Kiri + 7 Kolom Identitas Resmi di Kanan */}
                    <div className="my-5 flex flex-col sm:flex-row items-start gap-4 sm:gap-6 rounded-xl border border-border/80 bg-muted/20 p-4">
                      {/* Pas Foto Resmi */}
                      <div className="shrink-0 mx-auto sm:mx-0 text-center">
                        <div className="relative h-36 w-28 overflow-hidden rounded border border-navy/30 bg-red-600 shadow-xs">
                          {myBioRes?.biodata?.fotoUrl ? (
                            <img
                              src={myBioRes.biodata.fotoUrl}
                              alt="Pas Foto Peserta"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="grid h-full w-full place-items-center text-center text-white p-2">
                              <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider">Pas Foto</p>
                                <p className="text-[8px] opacity-80">3 x 4 Resmi</p>
                              </div>
                            </div>
                          )}
                        </div>
                        <span className="mt-1.5 inline-block text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          ✓ Pas foto resmi
                        </span>
                      </div>

                      {/* 7 Kolom Identitas Lengkap Sesuai Form */}
                      <div className="flex-1 w-full text-xs space-y-1.5">
                        <div className="grid grid-cols-12 gap-1 py-0.5">
                          <span className="col-span-5 sm:col-span-4 text-muted-foreground font-medium">Nama</span>
                          <span className="col-span-1 text-center text-muted-foreground">:</span>
                          <span className="col-span-6 sm:col-span-7 font-bold text-navy">
                            {myBioRes?.biodata?.nama || myBioRes?.prefill.nama || "Peserta Pelatihan"}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 gap-1 py-0.5">
                          <span className="col-span-5 sm:col-span-4 text-muted-foreground font-medium">NIP</span>
                          <span className="col-span-1 text-center text-muted-foreground">:</span>
                          <span className="col-span-6 sm:col-span-7 font-mono font-medium text-foreground">
                            {myBioRes?.biodata?.nip || "-"}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 gap-1 py-0.5">
                          <span className="col-span-5 sm:col-span-4 text-muted-foreground font-medium">Tempat Lahir</span>
                          <span className="col-span-1 text-center text-muted-foreground">:</span>
                          <span className="col-span-6 sm:col-span-7 text-foreground">
                            {myBioRes?.biodata?.tempatLahir || "-"}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 gap-1 py-0.5">
                          <span className="col-span-5 sm:col-span-4 text-muted-foreground font-medium">Tanggal Lahir</span>
                          <span className="col-span-1 text-center text-muted-foreground">:</span>
                          <span className="col-span-6 sm:col-span-7 text-foreground">
                            {formatTanggalIndo(myBioRes?.biodata?.tanggalLahir) || "-"}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 gap-1 py-0.5">
                          <span className="col-span-5 sm:col-span-4 text-muted-foreground font-medium">Pangkat/ Gol. Ruang</span>
                          <span className="col-span-1 text-center text-muted-foreground">:</span>
                          <span className="col-span-6 sm:col-span-7 text-foreground">
                            {myBioRes?.biodata?.pangkatGolongan || "-"}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 gap-1 py-0.5">
                          <span className="col-span-5 sm:col-span-4 text-muted-foreground font-medium">Jabatan</span>
                          <span className="col-span-1 text-center text-muted-foreground">:</span>
                          <span className="col-span-6 sm:col-span-7 text-foreground">
                            {myBioRes?.biodata?.jabatan || myBioRes?.prefill.jabatan || "-"}
                          </span>
                        </div>
                        <div className="grid grid-cols-12 gap-1 py-0.5">
                          <span className="col-span-5 sm:col-span-4 text-muted-foreground font-medium">Instansi</span>
                          <span className="col-span-1 text-center text-muted-foreground">:</span>
                          <span className="col-span-6 sm:col-span-7 text-foreground">
                            {myBioRes?.biodata?.instansiUnitKerja || myBioRes?.prefill.instansi || "Kementerian Kelautan dan Perikanan"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Pernyataan Kelulusan Pelatihan */}
                    <div className="my-4 text-center">
                      <p className="text-xs text-foreground/80">Telah mengikuti pengembangan kompetensi melalui pelatihan :</p>
                      <h4 className="mt-1 font-display text-base font-bold text-navy">{module.title}</h4>
                      <p className="mt-1 text-xs text-muted-foreground">
                        oleh Balai Diklat Aparatur Kementerian Kelautan dan Perikanan metode full e-learning meliputi {module.hours || 8} ({numberToIndonesianWords(module.hours || 8)}) jam pelajaran (JP).
                      </p>
                    </div>

                    {/* Footer: QR Code & Pengesahan Pejabat */}
                    <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-border pt-4 text-xs">
                      <div className="flex items-center gap-3">
                        <div className="h-16 w-16 rounded-lg border border-border bg-white p-1 shadow-2xs flex items-center justify-center text-center">
                          <span className="font-mono text-[9px] text-muted-foreground leading-tight">QR CODE<br/>VERIFIED<br/>OFFICIAL</span>
                        </div>
                        <div>
                          <span className="text-emerald-700 font-bold flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Terverifikasi Resmi
                          </span>
                          <p className="font-mono text-[10px] text-muted-foreground">Nomor: B.589/BDA/RSDM.510/V/2026</p>
                        </div>
                      </div>

                      <div className="text-center sm:text-right">
                        <p className="text-[11px] text-muted-foreground">{formatTodayIndonesian()}</p>
                        <p className="font-semibold text-navy text-[11px]">Kepala Pusat Pelatihan Kelautan dan Perikanan</p>
                        <p className="mt-6 font-bold text-navy text-xs underline decoration-navy/40">Lilly Aprilya Pregiwati</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      onClick={handleDownloadCertificate}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition"
                    >
                      <Download className="h-4 w-4" /> Download Official Certificate (PDF)
                    </button>
                    <button
                      onClick={handleOpenCertificate}
                      className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 bg-card px-5 py-3 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition"
                    >
                      <ExternalLink className="h-4 w-4" /> Preview / Buka di Tab Baru
                    </button>
                    <Link
                      to="/academy/learn"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-3 text-xs font-bold text-foreground hover:bg-muted transition"
                    >
                      Back to My Learning Dashboard
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="text-center py-10">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground mb-4">
                    <Award className="h-7 w-7" />
                  </div>
                  <h2 className="font-display text-lg font-bold text-navy">
                    Certificate Not Yet Available
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                    Complete all learning activities (Video, Module Material, Presentation Slides) and achieve a minimum assessment score of <strong>{passingScore}%</strong> to issue your completion certificate.
                  </p>
                  <button
                    onClick={() => setActiveTab("quiz")}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-bold text-white hover:bg-marine/90 transition shadow-xs"
                  >
                    Open Assessment Quiz Now <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AcademyShell>
  );
}

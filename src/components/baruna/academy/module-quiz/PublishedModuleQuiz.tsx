// Kuis akhir modul trainer di ruang belajar (Tab 4): satu soal per layar, batas waktu
// dari server, jawaban tersimpan per soal sehingga refresh melanjutkan, bukan mengulang.
// Penilaian tetap di server (gradePublishedModuleQuiz); kunci jawaban hanya setelah lulus.
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Cloud, CloudOff, Loader2, Lock, Send } from "lucide-react";
import { gradePublishedModuleQuiz, type QuizGradeResult } from "@/lib/learning/learning.functions";
import { barunaToast } from "@/lib/downloads";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { quizText } from "./quiz-text";
import { useModuleQuizSession } from "./useModuleQuizSession";
import { QuizIntroCard } from "./QuizIntroCard";
import { QuizQuestionCard } from "./QuizQuestionCard";
import { QuizNavigator } from "./QuizNavigator";
import { QuizResultCard, type QuizReview } from "./QuizResultCard";
import { QuizTimer } from "./QuizTimer";
import { useCopyGuard } from "./useCopyGuard";

export type ModuleQuizQuestion = { question: string; options: string[] };

export function PublishedModuleQuiz({
  moduleId,
  questions,
  passingScore,
  timeLimitMinutes,
  orderVersion,
  done,
  doneScore,
  videoLocked,
  onGraded,
  onBack,
  onCertificate,
}: {
  moduleId: string;
  questions: ModuleQuizQuestion[];
  passingScore: number;
  timeLimitMinutes: number | null;
  orderVersion?: "u1";
  /** The module is already passed (server record). */
  done: boolean;
  doneScore: number | null;
  /** Interactive video not finished yet: the quiz cannot start. */
  videoLocked: boolean;
  onGraded: (graded: QuizGradeResult) => void | Promise<void>;
  onBack: () => void;
  onCertificate: () => void;
}) {
  const { isId } = useLanguage();
  const text = quizText(isId);
  const gradeFn = useServerFn(gradePublishedModuleQuiz);
  const total = questions.length;
  const [grading, setGrading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{
    score: number;
    passed: boolean;
    review: QuizReview | null;
    attemptsLeft: number | null;
  } | null>(null);

  const submit = useCallback(
    async (answers: Array<number | null>, auto: boolean) => {
      if (grading) return;
      setGrading(true);
      setConfirming(false);
      try {
        const graded = await gradeFn({ data: { moduleId, answers, orderVersion, session: true } });
        setResult({
          score: graded.score,
          passed: graded.passed,
          review: graded.results ? { questions, answers, results: graded.results } : null,
          attemptsLeft: graded.record.recorded ? (graded.record.attemptsLeft ?? null) : null,
        });
        quiz.reset();
        await onGraded(graded);
      } catch (err) {
        barunaToast(err instanceof Error ? err.message : "Gagal menilai kuis. Silakan coba lagi.");
        // The session may have been closed elsewhere (another tab): read it again.
        if (auto) quiz.reload();
      } finally {
        setGrading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gradeFn, grading, moduleId, onGraded, orderVersion, questions],
  );

  const quiz = useModuleQuizSession({
    moduleId,
    questionCount: total,
    enabled: total > 0 && !done && !videoLocked,
    onTimeUp: (answers) => {
      barunaToast(text.timeUp);
      void submit(answers, true);
    },
    onError: (message) => barunaToast(message),
  });

  const running = Boolean(quiz.session) && !result;
  const answeredCount = quiz.answers.filter((a) => a !== null).length;
  const unanswered = total - answeredCount;
  const timeUp = quiz.secondsLeft === 0;

  // Keyboard: A-Z picks an option, arrows move between questions.
  useEffect(() => {
    if (!running || grading) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight") quiz.goTo(quiz.current + 1);
      else if (e.key === "ArrowLeft") quiz.goTo(quiz.current - 1);
      else if (/^[a-z]$/i.test(e.key)) {
        const choice = e.key.toUpperCase().charCodeAt(0) - 65;
        if (choice < (questions[quiz.current]?.options.length ?? 0)) quiz.choose(quiz.current, choice);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running, grading, quiz, questions]);

  // No copying, cutting, right-click, dragging or printing of the questions while the quiz runs.
  const quizBox = useRef<HTMLDivElement>(null);
  const onCopyBlocked = useCallback(() => barunaToast(text.copyBlocked), [text.copyBlocked]);
  useCopyGuard(quizBox, running, onCopyBlocked);

  const backLink = (
    <button type="button" onClick={onBack}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-navy">
      <ArrowLeft className="h-3.5 w-3.5" /> {text.back}
    </button>
  );

  if (total === 0) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-900">
        <p className="font-bold">{text.noQuizTitle}</p>
        <p className="mt-1 text-sm leading-relaxed">{text.noQuizBody}</p>
        <div className="mt-4">{backLink}</div>
      </div>
    );
  }

  if (result || done) {
    return (
      <QuizResultCard
        text={text}
        score={result?.score ?? doneScore ?? 0}
        passingScore={passingScore}
        review={result?.review ?? null}
        attemptsLeft={result?.attemptsLeft ?? null}
        reviewHidden={Boolean(result?.passed && !result.review)}
        onRetake={
          done
            ? undefined
            : () => {
                setResult(null);
                quiz.reload(); // attempts used changed
              }
        }
        onCertificate={onCertificate}
      />
    );
  }

  if (quiz.loading) {
    return (
      <div className="grid place-items-center rounded-2xl border border-border bg-card p-12 text-muted-foreground shadow-soft">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (quiz.loadError) {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6">
        <p className="flex items-center gap-2 text-sm font-bold text-destructive"><AlertTriangle className="h-4 w-4" /> {text.loadError}</p>
        <p className="mt-1 text-xs text-muted-foreground">{quiz.loadError}</p>
        <button type="button" onClick={quiz.reload}
          className="mt-3 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold hover:bg-muted">{text.retry}</button>
      </div>
    );
  }

  if (!running) {
    return (
      <div className="space-y-4">
        {videoLocked && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" /> {text.lockedVideo}
          </p>
        )}
        <QuizIntroCard
          text={text}
          questionCount={total}
          passingScore={passingScore}
          timeLimitMinutes={timeLimitMinutes}
          attempts={quiz.attempts}
          schedule={quiz.schedule}
          scores={quiz.scores}
          serverNowMs={quiz.serverNowMs}
          resumeAnswered={null}
          starting={quiz.starting}
          disabled={videoLocked}
          onStart={() => void quiz.start()}
        />
        {backLink}
      </div>
    );
  }

  const q = questions[quiz.current];
  const isLast = quiz.current === total - 1;
  const saveBadge =
    quiz.saveStatus === "saving" ? (
      <span className="inline-flex items-center gap-1 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{text.saving}</span>
    ) : quiz.saveStatus === "saved" ? (
      <span className="inline-flex items-center gap-1 text-emerald-700"><Cloud className="h-3.5 w-3.5" />{text.saved}</span>
    ) : quiz.saveStatus === "error" ? (
      <span className="inline-flex items-center gap-1 text-amber-700"><CloudOff className="h-3.5 w-3.5" />{text.saveError}</span>
    ) : null;

  return (
    <div ref={quizBox} className="grid select-none gap-4 print:hidden lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="rounded-2xl border border-border bg-card shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
          <div>
            <p className="font-display text-sm font-bold text-navy">{text.title}</p>
            <p className="text-[11px] font-medium">{saveBadge}</p>
          </div>
          {quiz.secondsLeft !== null && <QuizTimer seconds={quiz.secondsLeft} label={text.timeLeft} />}
        </div>

        <div className="p-5 sm:p-6">
          {timeUp || grading ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-marine" />
              {timeUp ? text.timeUp : text.submitting}
            </div>
          ) : confirming ? (
            <div className="space-y-4 py-4">
              <p className="font-display text-lg font-bold text-navy">{text.confirmTitle}</p>
              <p className={`text-sm ${unanswered > 0 ? "text-amber-800" : "text-muted-foreground"}`}>{text.confirmBody(unanswered)}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setConfirming(false)}
                  className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold hover:bg-muted">{text.cancel}</button>
                <button type="button" disabled={unanswered > 0} onClick={() => void submit(quiz.answers, false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2.5 text-xs font-bold text-white shadow-soft hover:bg-marine/90 disabled:pointer-events-none disabled:opacity-50">
                  <Send className="h-4 w-4" /> {text.submit}
                </button>
              </div>
            </div>
          ) : (
            <QuizQuestionCard
              key={quiz.current}
              label={text.questionOf(quiz.current + 1, total)}
              question={q.question}
              options={q.options}
              selected={quiz.answers[quiz.current]}
              onSelect={(choice) => quiz.choose(quiz.current, choice)}
            />
          )}
        </div>

        {!timeUp && !grading && !confirming && (
          <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
            <button type="button" disabled={quiz.current === 0} onClick={() => quiz.goTo(quiz.current - 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-40">
              <ArrowLeft className="h-4 w-4" /> {text.prev}
            </button>
            {isLast ? (
              <button type="button" onClick={() => setConfirming(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2 text-xs font-bold text-white shadow-soft hover:bg-marine/90">
                <CheckCircle2 className="h-4 w-4" /> {text.review}
              </button>
            ) : (
              <button type="button" onClick={() => quiz.goTo(quiz.current + 1)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-5 py-2 text-xs font-bold text-white hover:bg-navy/90">
                {text.next} <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <QuizNavigator text={text} answers={quiz.answers} current={quiz.current} onGo={(i) => { setConfirming(false); quiz.goTo(i); }} />
        {!timeUp && !grading && (
          <button type="button" onClick={() => setConfirming(true)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-marine/40 bg-marine/5 px-4 py-2.5 text-xs font-bold text-marine hover:bg-marine/10">
            <Send className="h-4 w-4" /> {text.review}
          </button>
        )}
      </div>
    </div>
  );
}

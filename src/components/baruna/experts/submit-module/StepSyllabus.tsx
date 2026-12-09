import { FieldError } from "@/components/baruna/forms/FieldError";
import { ModuleQuizBuilder } from "@/components/baruna/experts/ModuleQuizBuilder";
import type { CustomQuizQuestion } from "@/lib/learning/learning.functions";
import { Section, Grid, Field, inp } from "./FormPrimitives";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import type { ModuleFormFields, UpdateField } from "./config";
import { QUIZ_MAX_ATTEMPTS_LIMIT, QUIZ_TIME_LIMIT_MAX_MINUTES } from "@/lib/learning/quiz-session";

export function StepSyllabus({
  isId,
  formFields,
  updateField,
  errors = {},
  quizQuestions,
  setQuizQuestions,
}: {
  isId: boolean;
  formFields: ModuleFormFields;
  updateField: UpdateField;
  errors?: Record<string, string>;
  quizQuestions: CustomQuizQuestion[];
  setQuizQuestions: (q: CustomQuizQuestion[]) => void;
}) {
  return (
      <Section
        title={isId ? "2. Rancangan Pembelajaran & Evaluasi" : "2. Learning Design & Evaluation"}
        subtitle={
          isId
            ? "Tentukan tujuan pembelajaran per baris, capaian kompetensi, serta metode evaluasi kelulusan."
            : "Define learning objectives, expected outcomes, assessment methods, and passing criteria."
        }
      >
        <Field
          label={isId ? "Tujuan Pembelajaran (Satu per baris)" : "Learning Objectives (One per line)"}
          required
         name="objectives" error={errors.objectives}>
          <textarea
            value={formFields.objectives}
            onChange={(e) => updateField("objectives", e.target.value)}
            className={`${inp}${fieldErrorCls(errors.objectives)} min-h-[110px] font-mono text-xs`}
            required
            placeholder={
              isId
                ? "1. Memahami prinsip penetapan batas kawasan konservasi laut\n2. Mampu menyusun indikator kesehatan terumbu karang\n3. Mengetahui regulasi perizinan zonasi pemanfaatan"
                : "1. Understand marine protected area zoning principles\n2. Analyze coral reef ecosystem health indicators\n3. Apply national fisheries compliance standards"
            }
          />
        </Field>

        <Field
          label={
            isId
              ? "Capaian Hasil Kompetensi (Expected Outcomes)"
              : "Expected Competency Outcomes"
          }
          required
         name="outcomes" error={errors.outcomes}>
          <textarea
            value={formFields.outcomes}
            onChange={(e) => updateField("outcomes", e.target.value)}
            className={`${inp}${fieldErrorCls(errors.outcomes)} min-h-[90px]`}
            required
            placeholder={
              isId
                ? "Peserta mampu merancang dokumen rencana pengelolaan kawasan konservasi perairan sesuai pedoman nasional..."
                : "Participants will be able to design a marine management document aligned with national guidelines..."
            }
          />
        </Field>

        <Grid>
          <Field label={isId ? "Metode Penilaian / Ujian" : "Assessment Method"} required name="assessment" error={errors.assessment}>
            <input
              value={formFields.assessment}
              onChange={(e) => updateField("assessment", e.target.value)}
              className={inp + fieldErrorCls(errors.assessment)}
              required
              placeholder={
                isId
                  ? "Contoh: Kuis Pilihan Ganda 20 Soal & Studi Kasus"
                  : "e.g., 20 Multiple Choice Questions & Case Study"
              }
            />
          </Field>
          <Field
            label={
              isId
                ? "Nilai Kelulusan Minimum (Passing Score %)"
                : "Minimum Passing Score (%)"
            }
            required
           name="passingScore" error={errors.passingScore}>
            <input
              type="number"
              min={0}
              max={100}
              value={formFields.passingScore}
              onChange={(e) => updateField("passingScore", Number(e.target.value))}
              className={inp + fieldErrorCls(errors.passingScore)}
              required
            />
          </Field>
          <Field
            label={isId ? "Batas Waktu Kuis Akhir (menit)" : "Final Quiz Time Limit (minutes)"}
            name="timeLimitMinutes"
            error={errors.timeLimitMinutes}
          >
            <input
              type="number"
              min={0}
              max={QUIZ_TIME_LIMIT_MAX_MINUTES}
              step={1}
              value={formFields.timeLimitMinutes}
              onChange={(e) => updateField("timeLimitMinutes", e.target.value === "" ? 0 : Number(e.target.value))}
              className={inp + fieldErrorCls(errors.timeLimitMinutes)}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {isId
                ? "0 = tanpa batas waktu. Waktu dihitung server sejak peserta menekan Mulai dan tidak berulang bila halaman dimuat ulang; saat habis, jawaban terkirim otomatis."
                : "0 = no limit. The server counts from when the participant presses Start; reloading does not reset it, and answers are submitted automatically when time is up."}
            </p>
          </Field>
          <Field
            label={isId ? "Batas Percobaan Kuis Akhir" : "Final Quiz Attempt Limit"}
            name="maxAttempts"
            error={errors.maxAttempts}
          >
            <input
              type="number"
              min={0}
              max={QUIZ_MAX_ATTEMPTS_LIMIT}
              step={1}
              value={formFields.maxAttempts}
              onChange={(e) => updateField("maxAttempts", e.target.value === "" ? 0 : Number(e.target.value))}
              className={inp + fieldErrorCls(errors.maxAttempts)}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {isId
                ? "0 = tanpa batas. Isi 1 untuk tes yang hanya boleh dikerjakan sekali; peserta yang kesempatannya habis tidak bisa memulai lagi."
                : "0 = no limit. Use 1 for a test that may be taken only once; a participant with no attempt left cannot start again."}
            </p>
          </Field>
        </Grid>

        <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3 text-sm">
          <input
            type="checkbox"
            checked={formFields.showReview !== false}
            onChange={(e) => updateField("showReview", e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-marine"
          />
          <span>
            <span className="font-semibold text-navy">
              {isId ? "Tampilkan pembahasan jawaban setelah peserta lulus" : "Show the answer review after a participant passes"}
            </span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              {isId
                ? "Matikan untuk tes yang dikerjakan bersamaan, supaya peserta yang selesai lebih dulu tidak bisa membagikan kunci jawaban."
                : "Turn off for a test taken at the same time, so those who finish first cannot share the answer key."}
            </span>
          </span>
        </label>

        <div className="mt-6 pt-5 border-t border-border" data-field="quiz">
          <FieldError msg={errors.quiz} />
          <ModuleQuizBuilder
            questions={quizQuestions}
            onChange={setQuizQuestions}
            isId={isId}
          />
        </div>
      </Section>
  );
}

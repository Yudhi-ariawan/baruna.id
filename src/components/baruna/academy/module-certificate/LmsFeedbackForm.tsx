// Isi popup saran uji coba (CATATAN 2dw). Pengirim = akun yang login (ditampilkan
// "Dikirim sebagai"), jadi peserta tidak mengetik nama atau email.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, Send, UserRound } from "lucide-react";
import { FieldError } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";
import { submitLmsFeedback } from "@/lib/learning/lms-feedback.functions";
import {
  FEEDBACK_AREAS, FEEDBACK_DEVICES, FEEDBACK_RATINGS, FEEDBACK_TEXT_MAX,
  emptyFeedback, feedbackErrors, type FeedbackDraft, type FeedbackState,
} from "@/lib/learning/lms-feedback";

const INPUT = "mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm";

export function LmsFeedbackForm({ moduleId, state, onSent }: { moduleId: string | null; state: FeedbackState; onSent: () => void }) {
  const submitFn = useServerFn(submitLmsFeedback);
  const [d, setD] = useState<FeedbackDraft>(emptyFeedback);
  const [tried, setTried] = useState(false);
  const all = feedbackErrors(d);
  const errors = tried ? all : {};
  const set = <K extends keyof FeedbackDraft>(k: K, v: FeedbackDraft[K]) => setD((s) => ({ ...s, [k]: v }));
  const m = useMutation({
    mutationFn: () =>
      submitFn({
        data: {
          moduleId,
          rating: d.rating ?? 0,
          problemArea: d.problemArea || null,
          problem: d.problem.trim() ? d.problem : null,
          suggestion: d.suggestion.trim() ? d.suggestion.trim() : null,
          device: d.device || null,
        },
      }),
    onSuccess: onSent,
  });

  if (m.isSuccess) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
        <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-5 w-5" /> Terima kasih, saran Anda sudah kami terima.</p>
        <p className="mt-1 text-emerald-900/80">Masukan Anda akan dipakai untuk memperbaiki BARUNA sebelum digunakan lebih luas.</p>
      </section>
    );
  }

  const send = () => {
    if (Object.keys(all).length) {
      setTried(true);
      return;
    }
    m.mutate();
  };

  return (
    <section className="space-y-4">
      <p className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-navy">
        <UserRound className="h-4 w-4 shrink-0 text-marine" />
        <span>
          Dikirim sebagai <b>{state.name || "akun Anda"}</b>{state.email ? <> ({state.email})</> : null}
        </span>
      </p>

      <div data-field="fb.rating">
        <p className="text-sm font-semibold text-navy">
          Secara keseluruhan, bagaimana pengalaman Anda belajar di BARUNA? <span className="text-red-600">*</span>
        </p>
        <div className="mt-2 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Penilaian">
          {[...FEEDBACK_RATINGS].reverse().map((r) => (
            <button
              key={r.value}
              type="button"
              role="radio"
              aria-checked={d.rating === r.value}
              onClick={() => set("rating", r.value)}
              className={`rounded-lg border px-1 py-2 text-center text-[11px] font-semibold transition ${
                d.rating === r.value ? "border-marine bg-marine text-white" : "border-border bg-white text-navy hover:bg-muted"
              }`}
            >
              <span className="block text-base font-bold">{r.value}</span>
              {r.label}
            </button>
          ))}
        </div>
        <FieldError msg={errors.rating} />
      </div>

      <label className="block text-sm font-semibold text-navy">
        Bagian mana yang paling bermasalah atau membingungkan?
        <select value={d.problemArea} onChange={(e) => set("problemArea", e.target.value as FeedbackDraft["problemArea"])} className={INPUT}>
          <option value="">— pilih —</option>
          {FEEDBACK_AREAS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </label>

      <label className="block text-sm font-semibold text-navy" data-field="fb.problem">
        Kendala atau keluhan yang Anda alami
        <textarea rows={3} maxLength={FEEDBACK_TEXT_MAX} value={d.problem} onChange={(e) => set("problem", e.target.value)}
          placeholder="Contoh: video tersendat, tombol tidak bisa ditekan, soal tidak muncul."
          className={INPUT + fieldErrorCls(errors.problem)} />
        <FieldError msg={errors.problem} />
      </label>

      <label className="block text-sm font-semibold text-navy" data-field="fb.suggestion">
        Saran atau fitur yang perlu ditambah atau diperbaiki
        <textarea rows={3} maxLength={FEEDBACK_TEXT_MAX} value={d.suggestion} onChange={(e) => set("suggestion", e.target.value)}
          className={INPUT + fieldErrorCls(errors.suggestion)} />
        <FieldError msg={errors.suggestion} />
      </label>

      <label className="block text-sm font-semibold text-navy">
        Perangkat yang Anda pakai
        <select value={d.device} onChange={(e) => set("device", e.target.value as FeedbackDraft["device"])} className={INPUT}>
          <option value="">— pilih —</option>
          {FEEDBACK_DEVICES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        </select>
      </label>

      <p className="text-xs text-muted-foreground">
        Hanya penilaian yang wajib dipilih untuk mengirim; isian lain boleh dikosongkan. Tidak ingin mengisi? Tutup saja jendela ini.
      </p>
      <button type="button" onClick={send} disabled={m.isPending}
        className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-4 py-2 text-sm font-semibold text-white hover:bg-navy disabled:opacity-50">
        {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Kirim saran
      </button>
      {tried && Object.keys(all).length ? <p className="text-xs font-semibold text-red-700">Perbaiki isian bertanda merah.</p> : null}
      {m.isError ? <p className="text-xs text-red-700">{(m.error as Error).message}</p> : null}
    </section>
  );
}

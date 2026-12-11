// Isi popup saran uji coba (CATATAN 2dw; tampilan diperbarui 11 Des, 2dx). Pengirim =
// akun yang login (ditampilkan di kepala popup), jadi peserta tidak mengetik nama/email.
// Hanya penilaian yang wajib untuk mengirim; "Nanti saja" menutup tanpa mengirim.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Laptop, Loader2, Send, Smartphone, Tablet, TabletSmartphone } from "lucide-react";
import { submitLmsFeedback } from "@/lib/learning/lms-feedback.functions";
import {
  FEEDBACK_AREAS, FEEDBACK_DEVICES, FEEDBACK_TEXT_MAX,
  emptyFeedback, feedbackErrors, type FeedbackDraft,
} from "@/lib/learning/lms-feedback";

const FACES: Record<number, { emoji: string; label: string; ring: string; bg: string }> = {
  1: { emoji: "😞", label: "Sangat kurang", ring: "ring-rose-400", bg: "bg-rose-50" },
  2: { emoji: "🙁", label: "Kurang", ring: "ring-orange-400", bg: "bg-orange-50" },
  3: { emoji: "😐", label: "Cukup", ring: "ring-amber-400", bg: "bg-amber-50" },
  4: { emoji: "🙂", label: "Baik", ring: "ring-lime-500", bg: "bg-lime-50" },
  5: { emoji: "🤩", label: "Sangat baik", ring: "ring-emerald-500", bg: "bg-emerald-50" },
};
const DEVICE_ICON = { laptop: Laptop, android: Smartphone, iphone: TabletSmartphone, tablet: Tablet } as const;

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
    on ? "border-marine bg-marine text-white shadow-sm" : "border-border bg-white text-navy hover:border-marine/50 hover:bg-marine/5"
  }`;
const AREA = "mt-1.5 w-full rounded-xl border border-border bg-white px-3 py-2 text-sm outline-none transition focus:border-marine focus:ring-2 focus:ring-marine/15";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="text-sm font-bold text-navy">
        {title} {hint ? <span className="font-normal text-muted-foreground">{hint}</span> : null}
      </p>
      {children}
    </section>
  );
}

export function LmsFeedbackForm({ moduleId, onSent, onClose }: { moduleId: string | null; onSent: () => void; onClose: () => void }) {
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
      <div className="flex flex-col items-center px-6 py-10 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-600 ring-8 ring-emerald-50">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <p className="mt-4 font-display text-lg font-extrabold text-navy">Terima kasih atas masukan Anda!</p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Saran Anda sudah kami terima dan akan dipakai untuk memperbaiki BARUNA sebelum digunakan lebih luas.
        </p>
        <button type="button" onClick={onClose} className="mt-6 rounded-xl bg-marine px-6 py-2.5 text-sm font-bold text-white hover:bg-navy">
          Tutup
        </button>
      </div>
    );
  }

  const send = () => {
    if (Object.keys(all).length) {
      setTried(true);
      return;
    }
    m.mutate();
  };
  const face = d.rating ? FACES[d.rating] : null;

  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Bagaimana pengalaman Anda belajar di BARUNA?" hint="(wajib untuk mengirim)">
          <div className="mt-2 grid grid-cols-5 gap-2" role="radiogroup" aria-label="Penilaian">
            {[1, 2, 3, 4, 5].map((v) => {
              const f = FACES[v];
              const on = d.rating === v;
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${v} - ${f.label}`}
                  onClick={() => set("rating", v)}
                  className={`flex flex-col items-center rounded-2xl border px-1 py-2.5 transition ${
                    on ? `border-transparent ${f.bg} ring-2 ${f.ring} scale-[1.04] shadow-sm` : "border-border bg-white hover:-translate-y-0.5 hover:shadow-sm"
                  }`}
                >
                  <span className={`text-2xl leading-none transition sm:text-3xl ${on || !d.rating ? "" : "opacity-45 grayscale"}`} aria-hidden>{f.emoji}</span>
                  <span className="mt-1.5 text-[10px] font-bold leading-tight text-navy sm:text-[11px]">{f.label}</span>
                </button>
              );
            })}
          </div>
          {errors.rating ? (
            <p className="mt-1.5 text-xs font-semibold text-red-600">{errors.rating}</p>
          ) : face ? (
            <p className="mt-1.5 text-xs text-muted-foreground">Anda memilih <b className="text-navy">{d.rating} - {face.label}</b>.</p>
          ) : null}
        </Section>

        <Section title="Bagian mana yang paling bermasalah atau membingungkan?" hint="(opsional)">
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FEEDBACK_AREAS.map((a) => (
              <button key={a.value} type="button" aria-pressed={d.problemArea === a.value}
                onClick={() => set("problemArea", d.problemArea === a.value ? "" : a.value)} className={chip(d.problemArea === a.value)}>
                {a.label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Kendala atau keluhan yang Anda alami" hint="(opsional)">
          <textarea rows={3} maxLength={FEEDBACK_TEXT_MAX} value={d.problem} onChange={(e) => set("problem", e.target.value)}
            placeholder="Contoh: video tersendat, tombol tidak bisa ditekan, soal tidak muncul." className={AREA} />
          <p className="mt-0.5 text-right text-[10px] text-muted-foreground">{d.problem.length}/{FEEDBACK_TEXT_MAX}</p>
        </Section>

        <Section title="Saran atau fitur yang perlu ditambah atau diperbaiki" hint="(opsional)">
          <textarea rows={3} maxLength={FEEDBACK_TEXT_MAX} value={d.suggestion} onChange={(e) => set("suggestion", e.target.value)}
            placeholder="Contoh: ada pilihan kualitas video, tombol lanjut lebih jelas." className={AREA} />
          <p className="mt-0.5 text-right text-[10px] text-muted-foreground">{d.suggestion.length}/{FEEDBACK_TEXT_MAX}</p>
        </Section>

        <Section title="Perangkat yang Anda pakai" hint="(opsional)">
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FEEDBACK_DEVICES.map((x) => {
              const Icon = DEVICE_ICON[x.value];
              const on = d.device === x.value;
              return (
                <button key={x.value} type="button" aria-pressed={on} onClick={() => set("device", on ? "" : x.value)}
                  className={`inline-flex items-center gap-1.5 ${chip(on)}`}>
                  <Icon className="h-3.5 w-3.5" /> {x.label}
                </button>
              );
            })}
          </div>
        </Section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-5 py-3 sm:px-6">
        <p className="text-[11px] text-muted-foreground">Mengisi saran tidak memengaruhi nilai atau sertifikat Anda.</p>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-border bg-white px-4 py-2 text-sm font-semibold text-navy hover:bg-muted">
            Nanti saja
          </button>
          <button type="button" onClick={send} disabled={m.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-navy disabled:opacity-50">
            {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Kirim saran
          </button>
        </div>
        {m.isError ? <p className="w-full text-xs text-red-700">{(m.error as Error).message}</p> : null}
      </div>
    </>
  );
}

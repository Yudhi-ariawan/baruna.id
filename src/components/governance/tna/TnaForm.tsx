// TNA record + Recommendation record (Slide 25). Editable by its author while it is a
// draft or returned; read-only for everyone else. "Ajukan" saves first, then submits:
// the database checks again that every request finished its substance review.
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  getTnaOfferingOptions,
  saveTna,
  submitTna,
  type TnaDetail,
  type TnaFieldsInput,
  type TnaPriority,
  type TnaRecommendation,
} from "@/lib/governance/tna.functions";
import { PRIORITY_LABEL, RECOMMENDATION_LABEL, tnaField } from "./labels";

type Props = { tna: TnaDetail; onChanged: () => Promise<unknown> | void };

const fromDetail = (t: TnaDetail): TnaFieldsInput => ({
  title: t.title,
  summary: t.summary ?? "",
  competencyGap: t.competencyGap ?? "",
  targetParticipants: t.targetParticipants ?? "",
  participantEstimate: t.participantEstimate,
  priority: t.priority,
  recommendation: t.recommendation,
  recommendedOfferingId: t.recommendedOfferingId,
  proposedCourseTitle: t.proposedCourseTitle ?? "",
  recommendationNote: t.recommendationNote ?? "",
});

/** Same rules as public._tna_problem (fields only; the requests are checked by the server). */
function tnaFieldProblem(f: TnaFieldsInput): string | null {
  if (f.title.trim().length < 3) return "Judul TNA wajib diisi (minimal 3 karakter).";
  if (f.summary.trim().length < 20) return "Ringkasan analisis wajib diisi (minimal 20 karakter).";
  if (f.competencyGap.trim().length < 20) return "Kesenjangan kompetensi wajib diisi (minimal 20 karakter).";
  if (f.targetParticipants.trim().length < 3) return "Sasaran peserta wajib diisi.";
  if (!f.participantEstimate) return "Perkiraan jumlah peserta wajib diisi.";
  if (!f.priority) return "Pilih prioritas.";
  if (!f.recommendation) return "Pilih rekomendasi.";
  if (f.recommendation === "existing_offering" && !f.recommendedOfferingId) return "Pilih Course Offering yang direkomendasikan.";
  if (f.recommendation === "new_master_course" && f.proposedCourseTitle.trim().length < 3) return "Tuliskan judul usulan program baru.";
  if (f.recommendationNote.trim().length < 20) return "Alasan rekomendasi wajib diisi (minimal 20 karakter). Alasan ini dibaca pemohon.";
  return null;
}

export function TnaForm({ tna, onChanged }: Props) {
  const save = useServerFn(saveTna);
  const submit = useServerFn(submitTna);
  const offeringsFn = useServerFn(getTnaOfferingOptions);
  const [f, setF] = useState<TnaFieldsInput>(() => fromDetail(tna));
  const [busy, setBusy] = useState<"save" | "submit" | null>(null);
  const inFlight = useRef(false);
  const editable = tna.canEdit;
  const initial = useMemo(() => JSON.stringify(fromDetail(tna)), [tna]);
  const dirty = JSON.stringify(f) !== initial;
  const set = <K extends keyof TnaFieldsInput>(k: K, v: TnaFieldsInput[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const offerings = useQuery({
    queryKey: ["governance", "tna", "offerings"],
    queryFn: () => offeringsFn(),
    enabled: editable && f.recommendation === "existing_offering",
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  });

  const run = async (kind: "save" | "submit") => {
    if (inFlight.current) return;
    if (kind === "submit") {
      const problem = tnaFieldProblem(f);
      if (problem) return toast.error(problem);
    } else if (f.title.trim().length < 3) {
      return toast.error("Judul TNA wajib diisi (minimal 3 karakter).");
    }
    inFlight.current = true;
    setBusy(kind);
    try {
      let expected = tna.updatedAt;
      if (dirty) expected = await save({ data: { id: tna.id, fields: f, expectedUpdatedAt: expected } });
      if (kind === "submit") {
        await submit({ data: { id: tna.id, expectedUpdatedAt: expected } });
        toast.success("TNA diajukan", { description: "Approver/Admin lain akan menyetujui atau mengembalikan rekomendasinya." });
      } else {
        toast.success("TNA disimpan");
      }
      await onChanged();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal menyimpan TNA.");
      await onChanged();
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  const ro = !editable;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-navy sm:col-span-2">
          Judul TNA *
          <input value={f.title} disabled={ro} onChange={(e) => set("title", e.target.value)} maxLength={200} className={tnaField} />
        </label>
        <label className="block text-xs font-semibold text-navy sm:col-span-2">
          Ringkasan analisis *
          <textarea value={f.summary} disabled={ro} onChange={(e) => set("summary", e.target.value)} maxLength={4000} rows={3} className={tnaField}
            placeholder="Siapa yang meminta, kebutuhan apa yang sama, dan apa temuan utamanya." />
        </label>
        <label className="block text-xs font-semibold text-navy sm:col-span-2">
          Kesenjangan kompetensi *
          <textarea value={f.competencyGap} disabled={ro} onChange={(e) => set("competencyGap", e.target.value)} maxLength={4000} rows={3} className={tnaField}
            placeholder="Kemampuan yang belum dimiliki peserta dibanding yang dibutuhkan." />
        </label>
        <label className="block text-xs font-semibold text-navy">
          Sasaran peserta *
          <input value={f.targetParticipants} disabled={ro} onChange={(e) => set("targetParticipants", e.target.value)} maxLength={500} className={tnaField}
            placeholder="Misal: penyuluh perikanan di 3 kabupaten" />
        </label>
        <label className="block text-xs font-semibold text-navy">
          Perkiraan jumlah peserta *
          <input
            type="number"
            min={1}
            max={100000}
            step={1}
            value={f.participantEstimate ?? ""}
            disabled={ro}
            onChange={(e) => {
              const n = Number(e.target.value);
              set("participantEstimate", e.target.value === "" || !Number.isInteger(n) || n < 1 ? null : Math.min(n, 100000));
            }}
            className={tnaField}
          />
        </label>
        <label className="block text-xs font-semibold text-navy">
          Prioritas *
          <select value={f.priority ?? ""} disabled={ro} onChange={(e) => set("priority", (e.target.value || null) as TnaPriority | null)} className={tnaField}>
            <option value="">Pilih…</option>
            {(Object.keys(PRIORITY_LABEL) as TnaPriority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="space-y-2 rounded-xl border border-border p-3">
        <legend className="px-1 text-xs font-bold text-navy">Rekomendasi *</legend>
        {(Object.keys(RECOMMENDATION_LABEL) as TnaRecommendation[]).map((r) => (
          <label key={r} className="flex items-start gap-2 text-sm">
            <input type="radio" name={`rec-${tna.id}`} checked={f.recommendation === r} disabled={ro} onChange={() => set("recommendation", r)} className="mt-1" />
            <span>{RECOMMENDATION_LABEL[r]}</span>
          </label>
        ))}
        {f.recommendation === "existing_offering" ? (
          <label className="block text-xs font-semibold text-navy">
            Course Offering yang direkomendasikan *
            {ro ? (
              <p className="mt-1 text-sm font-normal">{tna.offering ? `${tna.offering.title} (${tna.offering.code})` : "-"}</p>
            ) : (
              <select value={f.recommendedOfferingId ?? ""} onChange={(e) => set("recommendedOfferingId", e.target.value || null)} className={tnaField}>
                <option value="">{offerings.isLoading ? "Memuat…" : "Pilih program yang sedang tayang…"}</option>
                {tna.offering && !tna.offering.available ? <option value={tna.offering.id}>{tna.offering.title} (tidak tayang lagi)</option> : null}
                {(offerings.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>{o.title}{o.courseTitle && o.courseTitle !== o.title ? ` — ${o.courseTitle}` : ""}</option>
                ))}
              </select>
            )}
          </label>
        ) : null}
        {f.recommendation === "new_master_course" ? (
          <label className="block text-xs font-semibold text-navy">
            Judul usulan program baru *
            <input value={f.proposedCourseTitle} disabled={ro} onChange={(e) => set("proposedCourseTitle", e.target.value)} maxLength={200} className={tnaField} />
            <span className="mt-1 block font-normal text-muted-foreground">
              Setelah disetujui, sistem membuat draf Master Course atas nama penyusun TNA di Program Academy. Kode dan modulnya dilengkapi di sana,
              lalu disetujui orang lain sebelum aktif.
            </span>
          </label>
        ) : null}
        <label className="block text-xs font-semibold text-navy">
          Alasan rekomendasi * <span className="font-normal text-muted-foreground">(dibaca pemohon)</span>
          <textarea value={f.recommendationNote} disabled={ro} onChange={(e) => set("recommendationNote", e.target.value)} maxLength={2000} rows={3} className={tnaField} />
        </label>
      </fieldset>

      {editable ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty ? <span className="text-xs text-amber-700">Ada perubahan yang belum disimpan.</span> : null}
          <Button variant="outline" size="sm" disabled={busy !== null || !dirty} onClick={() => void run("save")}>
            {busy === "save" ? "Menyimpan…" : "Simpan"}
          </Button>
          <Button size="sm" disabled={busy !== null} onClick={() => void run("submit")} className="bg-navy text-white hover:bg-navy/90">
            {busy === "submit" ? "Mengajukan…" : "Simpan & ajukan untuk disetujui"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

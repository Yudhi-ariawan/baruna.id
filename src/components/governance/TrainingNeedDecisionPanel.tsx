import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RotateCcw, XCircle } from "lucide-react";
import { recordFinalDecision } from "@/lib/governance/governance.functions";

// Database messages of finalize_decision / return_for_revision, in plain words.
const DECISION_ERRORS: Array<[RegExp, string]> = [
  [/use_tna_for_approval/, "Permintaan pelatihan disetujui lewat TNA: kelompokkan ke TNA, isi rekomendasinya, lalu Approver/Admin lain menyetujuinya."],
  [/request_in_tna_review/, "Permintaan ini ada di TNA yang sedang menunggu persetujuan. Putuskan atau kembalikan TNA-nya dulu."],
  [/tn_operator_pending_only/, "Operator hanya bisa meminta perbaikan saat cek kelengkapan, sebelum reviewer ditugaskan."],
  [/recommendations_incomplete/, "Rekomendasi reviewer belum lengkap. Tugaskan reviewer dan tunggu rekomendasinya."],
  [/non_approval_recommendation_present/, "Ada rekomendasi yang tidak menyetujui; pengajuan tidak bisa disetujui."],
  [/subject_not_ready_for_decision/, "Pengajuan belum siap diputuskan (rekomendasi belum masuk)."],
  [/reviewer_cannot_approve_same_subject/, "Anda meninjau pengajuan ini, jadi tidak boleh sekaligus memutuskannya."],
  [/self_approval_forbidden|self_decision_forbidden/, "Anda tidak dapat memutuskan pengajuan Anda sendiri."],
  [/rationale_required/, "Alasan keputusan wajib diisi."],
  [/subject_not_open/, "Pengajuan ini sudah diputuskan atau ditarik pemohon."],
  [/already_awaiting_revision/, "Pengajuan ini sudah dikembalikan dan masih menunggu revisi dari pemohon."],
  [/forbidden/, "Hanya Approver atau Administrator yang dapat memutuskan."],
];

function friendly(message: string): string {
  for (const [pattern, text] of DECISION_ERRORS) if (pattern.test(message)) return text;
  return message;
}

/**
 * Close or return a Request a Training submission. Approval is not here: it goes
 * through the TNA recommendation (Slide 25). Deciders (Approver/Admin) may close or
 * return; an Operator may only ask for completion while the request waits for its
 * completeness check. The server checks every rule again.
 */
export function TrainingNeedDecisionPanel({
  subjectId,
  onDecided,
  mode,
}: {
  subjectId: string;
  onDecided: () => void;
  mode: "decider" | "operator";
}) {
  const decideFn = useServerFn(recordFinalDecision);
  const [rationale, setRationale] = useState("");
  const mutation = useMutation({
    mutationFn: (decision: "reject" | "return_for_revision") => decideFn({ data: { subjectId, decision, rationale } }),
    onSuccess: () => {
      setRationale("");
      onDecided();
    },
  });
  const disabled = mutation.isPending || rationale.trim().length === 0;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {mode === "operator"
          ? "Cek kelengkapan: bila data permintaan belum lengkap, minta pemohon memperbaikinya. Bila lengkap, tugaskan reviewer."
          : "Persetujuan permintaan pelatihan dilakukan lewat TNA. Di sini hanya untuk menutup permintaan atau mengembalikannya ke pemohon."}
      </p>
      <textarea
        value={rationale}
        onChange={(e) => setRationale(e.target.value)}
        rows={3}
        maxLength={5000}
        placeholder={mode === "operator" ? "Apa yang perlu dilengkapi pemohon (wajib, dibaca pemohon)" : "Alasan (wajib, dibaca pemohon dan tercatat di jejak audit)"}
        className="w-full rounded-lg border border-border p-2 text-sm focus:border-marine focus:outline-none"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => mutation.mutate("return_for_revision")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-semibold text-amber-800 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> {mode === "operator" ? "Minta Perbaikan ke Pemohon" : "Kembalikan untuk Revisi"}
        </button>
        {mode === "decider" ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => mutation.mutate("reject")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" /> Tutup permintaan
          </button>
        ) : null}
      </div>
      {mutation.error ? <p className="text-xs text-destructive">{friendly((mutation.error as Error).message)}</p> : null}
    </div>
  );
}

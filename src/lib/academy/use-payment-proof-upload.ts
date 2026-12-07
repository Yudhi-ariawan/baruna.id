// Upload a proof of payment and submit it (3.3 hari 3): signed upload URL from the
// server, upload to the private bucket, then payment_proof_submit records it (the
// database checks the file again). Used by the participant and by program managers.
import { useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { createPaymentProofUpload, submitPaymentProof } from "@/lib/academy/billing.functions";
import { PAYMENT_PROOF_BUCKET, paymentProofProblem } from "@/lib/academy/billing";

export function usePaymentProofUpload(lang: "id" | "en" = "id") {
  const prepareFn = useServerFn(createPaymentProofUpload);
  const submitFn = useServerFn(submitPaymentProof);
  return useCallback(
    async (bill: { id: string; updatedAt: string }, file: File, reference: string) => {
      const problem = paymentProofProblem(file);
      if (problem) throw new Error(lang === "id" ? problem.id : problem.en);
      const { path, token, contentType } = await prepareFn({
        data: { billId: bill.id, fileName: file.name, size: file.size, contentType: file.type },
      });
      const { error } = await supabase.storage.from(PAYMENT_PROOF_BUCKET).uploadToSignedUrl(path, token, file, { contentType });
      if (error) throw new Error(lang === "id" ? `Gagal mengunggah bukti: ${error.message}` : `Upload failed: ${error.message}`);
      return submitFn({
        data: { billId: bill.id, path, fileName: file.name, reference: reference.trim() || undefined, expectedUpdatedAt: bill.updatedAt },
      });
    },
    [prepareFn, submitFn, lang],
  );
}

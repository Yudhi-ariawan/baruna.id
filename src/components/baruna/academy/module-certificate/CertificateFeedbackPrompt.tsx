// Saran dan masukan saat peserta menunggu persetujuan sertifikat (uji internal kantor,
// sementara; CATATAN 2dw, migrasi 20261211010000). Kiriman tersimpan di lms_feedback
// atas akun yang login dan dibaca di Konsol Kurasi → "Saran Uji Coba" (nama, email,
// ekspor CSV). Popup hanya ada selama "Tampilkan popup" di menu itu menyala; setelah
// uji selesai, Approver/Admin mematikannya tanpa mengubah kode.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquareHeart } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getLmsFeedbackState } from "@/lib/learning/lms-feedback.functions";
import { LmsFeedbackForm } from "./LmsFeedbackForm";

const STATE_KEY = ["lms-feedback-state"] as const;
const DISMISSED_KEY = "baruna.lms-feedback-prompt.dismissed";

function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}
function rememberDismissed() {
  try {
    window.localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Private window or blocked storage: the popup may simply show again next time.
  }
}

/**
 * While the certificate waits for approval (`waiting`): a "Beri saran" banner, and the
 * popup opens once by itself until the participant sends feedback or closes it. The
 * dialog stays mounted when `waiting` turns false, so an approval arriving mid-typing
 * does not close it.
 */
export function CertificateFeedbackPrompt({ waiting, moduleId }: { waiting: boolean; moduleId: string }) {
  const qc = useQueryClient();
  const stateFn = useServerFn(getLmsFeedbackState);
  const [open, setOpen] = useState(false);
  const stateQ = useQuery({
    queryKey: STATE_KEY,
    queryFn: () => stateFn(),
    enabled: waiting || open,
    staleTime: 60_000,
    retry: false,
  });
  const state = stateQ.data;
  const active = Boolean(state?.popupEnabled);
  const alreadySent = (state?.sentCount ?? 0) > 0;

  useEffect(() => {
    if (!waiting || !active || alreadySent || wasDismissed()) return;
    // A short pause so the participant first sees that the certificate was submitted.
    const t = window.setTimeout(() => setOpen(true), 1500);
    return () => window.clearTimeout(t);
  }, [waiting, active, alreadySent]);

  if (!state || (!active && !open)) return null;

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) rememberDismissed();
  };

  return (
    <>
      {waiting && active && (
        <div className="mx-auto mt-4 flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="min-w-0 flex-1 text-xs">
            <b>BARUNA masih dalam tahap pengembangan.</b>{" "}
            {alreadySent
              ? "Terima kasih atas saran Anda. Bila ada hal lain, Anda boleh mengirim lagi."
              : "Sambil menunggu, bantu kami dengan saran dari pengalaman Anda mengikuti pelatihan ini."}
          </p>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <MessageSquareHeart className="h-3.5 w-3.5" /> Beri saran
          </button>
        </div>
      )}

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-navy">
              <MessageSquareHeart className="h-5 w-5 text-amber-600" /> Bantu kami menyempurnakan BARUNA
            </DialogTitle>
            <DialogDescription className="space-y-2 text-left text-sm leading-relaxed text-foreground/80">
              <span className="block">
                Sertifikat Anda sedang diperiksa oleh Approver/Admin. Sambil menunggu, kami ingin mendengar pengalaman Anda.
              </span>
              <span className="block">
                Website BARUNA masih dalam <b>tahap pengembangan</b>, jadi setiap masukan sangat berarti: apa yang masih kurang, bagian
                yang membingungkan, kendala atau keluhan selama mengikuti pelatihan di LMS ini, maupun fitur yang Anda harapkan.
              </span>
              <span className="block text-xs text-muted-foreground">
                Mengisi saran tidak memengaruhi nilai atau penerbitan sertifikat Anda.
              </span>
            </DialogDescription>
          </DialogHeader>
          <LmsFeedbackForm
            moduleId={moduleId}
            state={state}
            onSent={() => {
              rememberDismissed();
              void qc.invalidateQueries({ queryKey: STATE_KEY });
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

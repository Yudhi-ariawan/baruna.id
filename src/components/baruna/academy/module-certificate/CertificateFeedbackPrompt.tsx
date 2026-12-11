// Saran dan masukan saat peserta menunggu persetujuan sertifikat (uji internal kantor,
// sementara; CATATAN 2dw, migrasi 20261211010000). Kiriman tersimpan di lms_feedback
// atas akun yang login dan dibaca di Konsol Kurasi → "Saran Uji Coba" (nama, email,
// ekspor CSV). Popup hanya ada selama "Tampilkan popup" di menu itu menyala; setelah
// uji selesai, Approver/Admin mematikannya tanpa mengubah kode.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquareHeart, UserRound } from "lucide-react";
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
        <DialogContent
          // No automatic focus ring on the first face: it looked like "Sangat kurang" was already picked.
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="flex max-h-[92vh] max-w-xl flex-col gap-0 overflow-hidden p-0 sm:rounded-2xl [&>button:last-child]:text-white [&>button:last-child]:opacity-90"
        >
          {/* Header (redesign 11 Des): why we ask, and who sends it. */}
          <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-navy via-marine to-sky-600 px-5 pb-5 pt-6 text-white sm:px-6">
            <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10" aria-hidden />
            <div className="pointer-events-none absolute -bottom-12 right-16 h-28 w-28 rounded-full bg-white/5" aria-hidden />
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-navy">
              Tahap pengembangan
            </span>
            <DialogHeader className="mt-2.5 space-y-1.5 text-left">
              <DialogTitle className="flex items-center gap-2 font-display text-xl font-extrabold text-white">
                <MessageSquareHeart className="h-6 w-6 shrink-0" /> Bantu kami menyempurnakan BARUNA
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed text-white/85">
                Sertifikat Anda sedang diperiksa Approver/Admin. Sambil menunggu, ceritakan pengalaman Anda: apa yang masih kurang,
                bagian yang membingungkan, atau kendala selama mengikuti pelatihan di LMS ini.
              </DialogDescription>
            </DialogHeader>
            <p className="mt-3 inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-white/15 px-3 py-1 text-xs ring-1 ring-white/20">
              <UserRound className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Dikirim sebagai <b>{state.name || "akun Anda"}</b>{state.email ? ` · ${state.email}` : ""}</span>
            </p>
          </div>
          <LmsFeedbackForm
            moduleId={moduleId}
            onClose={() => onOpenChange(false)}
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

// One profile without an account: state, claim link (drafts), reissue and archive.
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/experts";
import {
  archiveCandidateExpert,
  reissueClaimCode,
  type UnlinkedExpertProfile,
} from "@/lib/admin/expert-profiles.functions";
import { ClaimLinkBox } from "./ClaimLinkBox";

const STATE_BADGE: Record<string, [string, string]> = {
  draft: ["Draf, menunggu klaim", "bg-amber-100 text-amber-800"],
  published: ["Tayang, belum punya akun", "bg-sky-100 text-sky-800"],
  archived: ["Diarsipkan", "bg-slate-100 text-slate-600"],
  linked: ["Sudah diklaim", "bg-emerald-100 text-emerald-800"],
};

export function UnlinkedProfileRow({ item, canManage, onChanged }: { item: UnlinkedExpertProfile; canManage: boolean; onChanged: () => Promise<void> }) {
  const reissue = useServerFn(reissueClaimCode);
  const archive = useServerFn(archiveCandidateExpert);
  const [archiving, setArchiving] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [label, cls] = STATE_BADGE[item.state] ?? [item.state, "bg-slate-100 text-slate-700"];

  const run = async (fn: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await fn();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal menyimpan.");
    } finally {
      inFlight.current = false;
      setBusy(false);
      await onChanged();
    }
  };

  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-navy">{item.displayName}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[item.headline, item.institution, item.country].filter(Boolean).join(" · ") || "—"}
          </p>
          {item.expertiseAreas.length > 0 && <p className="truncate text-xs text-marine">{item.expertiseAreas.slice(0, 4).join(", ")}</p>}
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Dibuat {formatDate(item.createdAt)}{item.createdByName ? ` oleh ${item.createdByName}` : ""}
            {item.request ? <> · dari permintaan <b className="text-navy">{item.request.requestNumber}</b></> : null}
            {item.hasEmail ? " · email kontak tercatat" : " · tanpa email kontak"}
          </p>
          {item.note && <p className="mt-0.5 text-[11px] italic text-muted-foreground">“{item.note}”</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {item.openClaims > 0 && <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{item.openClaims} klaim menunggu verifikasi</span>}
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>
          {item.state === "published" && <a href={`/experts/${item.slug}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-marine underline">Lihat profil</a>}
        </div>
      </div>

      {item.state === "draft" && item.claimCode && (
        <div className="space-y-1.5">
          <ClaimLinkBox code={item.claimCode} compact />
          {canManage && !archiving && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await reissue({ data: { expertId: item.id, expectedUpdatedAt: item.updatedAt } });
                    toast.success("Tautan klaim baru dibuat", { description: "Tautan lama tidak berlaku lagi." });
                  })
                }
              >
                Buat tautan baru
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" disabled={busy} onClick={() => setArchiving(true)}>Arsipkan</Button>
            </div>
          )}
        </div>
      )}

      {archiving && (
        <div className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2 sm:flex-row sm:items-end">
          <label className="block flex-1 text-xs font-semibold text-navy">
            Alasan diarsipkan *
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="mis. salah input / orangnya tidak bersedia" className="mt-1 w-full rounded-lg border border-border px-2.5 py-1.5 text-xs font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
          </label>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy} onClick={() => setArchiving(false)}>Batal</Button>
            <Button
              size="sm"
              className="h-8 bg-destructive text-xs text-white hover:bg-destructive/90"
              disabled={busy}
              onClick={() => {
                if (reason.trim().length < 5) return void toast.error("Tuliskan alasan (minimal 5 karakter).");
                void run(async () => {
                  await archive({ data: { expertId: item.id, reason: reason.trim(), expectedUpdatedAt: item.updatedAt } });
                  toast.success("Profil draf diarsipkan", { description: "Tautan klaimnya tidak berlaku lagi." });
                  setArchiving(false);
                });
              }}
            >
              Arsipkan
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

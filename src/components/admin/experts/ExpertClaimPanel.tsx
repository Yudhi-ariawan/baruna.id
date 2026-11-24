// Profile Claim in Verifikasi Expert (Slide 37, migration 20261124020000): the claim
// statement, the Match Check, and the "Perlu profil baru?" choice: link this
// application to an existing profile without an account, or create a new profile.
// The decision itself stays the existing Approve / Revise / Reject.
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, CheckCircle2, CircleHelp, Link2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  getExpertClaimInfo,
  setExpertLinkTarget,
  type ClaimMatch,
} from "@/lib/admin/expert-profiles.functions";

function Signal({ ok, label }: { ok: boolean | null; label: string }) {
  const Icon = ok === null ? CircleHelp : ok ? CheckCircle2 : XCircle;
  const cls = ok === null ? "text-slate-500" : ok ? "text-emerald-700" : "text-red-700";
  return <li className={`flex items-center gap-1.5 ${cls}`}><Icon className="h-3.5 w-3.5 shrink-0" /> {label}</li>;
}

function MatchList({ m }: { m: ClaimMatch }) {
  return (
    <ul className="mt-1 space-y-0.5 text-xs">
      <Signal ok={m.accountEmailMatches} label={m.accountEmailMatches === null ? "Profil tidak punya email kontak untuk dibandingkan" : m.accountEmailMatches ? "Email akun sama dengan email kontak profil" : "Email akun berbeda dari email kontak profil"} />
      {m.formEmailMatches !== null && <Signal ok={m.formEmailMatches} label={m.formEmailMatches ? "Email di formulir sama dengan email kontak profil" : "Email di formulir berbeda dari email kontak profil"} />}
      <Signal ok={m.nameMatch === "different" ? false : m.nameMatch === "same" ? true : null} label={m.nameMatch === "same" ? "Nama sama" : m.nameMatch === "similar" ? `Nama mirip (${Math.round(m.nameSimilarity * 100)}%)` : "Nama berbeda"} />
      <Signal ok={m.otherOpenClaims === 0} label={m.otherOpenClaims === 0 ? "Tidak ada klaim lain atas profil ini" : `${m.otherOpenClaims} pengajuan lain juga menunjuk profil ini`} />
    </ul>
  );
}

export function ExpertClaimPanel({ subjectId, viewerCanDecide }: { subjectId: string; viewerCanDecide: boolean }) {
  const client = useQueryClient();
  const infoFn = useServerFn(getExpertClaimInfo);
  const setLink = useServerFn(setExpertLinkTarget);
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const query = useQuery({ queryKey: ["admin", "expert-claim", subjectId], queryFn: () => infoFn({ data: { subjectId } }), staleTime: 10_000 });
  const info = query.data;
  if (!info) return null;
  const { claim, link } = info;
  if (!claim && !link && info.unlinkedMatches.length === 0) return null;

  const current = link?.expertId ?? "new";
  const options = [
    ...(claim ? [{ id: claim.expertId, label: `${claim.displayName} (profil yang diklaim)` }] : []),
    ...(link && link.expertId !== claim?.expertId ? [{ id: link.expertId, label: link.displayName ?? "Profil terpilih" }] : []),
    ...info.unlinkedMatches
      .filter((m) => m.id !== claim?.expertId && m.id !== link?.expertId)
      .map((m) => ({ id: m.id, label: `${m.displayName} (${m.matchReason === "email" ? "email sama" : m.matchReason === "name" ? "nama sama" : "nama mirip"}, ${m.state === "draft" ? "draf" : "tayang"})` })),
    { id: "new", label: "Buat profil baru (bukan profil yang sudah ada)" },
  ];
  const selected = choice ?? current;

  const save = async () => {
    if (inFlight.current || selected === current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await setLink({ data: { subjectId, expertId: selected === "new" ? null : selected, expectedUpdatedAt: info.updatedAt } });
      toast.success(selected === "new" ? "Disetujui nanti = profil baru" : "Disetujui nanti = ditautkan ke profil itu");
      setChoice(null);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal menyimpan pilihan.");
    } finally {
      inFlight.current = false;
      setBusy(false);
      // The subject changed (optimistic lock): reload the detail before deciding.
      await client.invalidateQueries({ queryKey: ["admin", "expert-claim", subjectId] });
      await client.invalidateQueries({ queryKey: ["admin", "expert-detail", subjectId] });
    }
  };

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-violet-300 bg-violet-50/60 p-4 text-xs text-violet-950">
      {claim && (
        <div>
          <p className="flex items-center gap-1.5 font-display text-sm font-bold text-navy"><BadgeCheck className="h-4 w-4 text-violet-700" /> Klaim profil: {claim.displayName}</p>
          <p className="mt-0.5 text-[11px] text-violet-900">
            {claim.state === "draft" ? "Profil draf buatan tim (lewat tautan klaim)." : "Profil tayang tanpa akun."}{" "}
            {claim.state === "published" && <a href={`/experts/${claim.slug}`} target="_blank" rel="noreferrer" className="underline">Lihat profil</a>}
          </p>
          <div className="mt-2 rounded-lg border border-violet-200 bg-white p-2.5 text-slate-800">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-violet-800">Pernyataan pengklaim</span>
            <p className="mt-0.5 whitespace-pre-line italic">“{claim.statement}”</p>
          </div>
          <p className="mt-2 text-[10px] font-bold uppercase tracking-wide text-violet-800">Match Check (saat ini)</p>
          <MatchList m={link?.matchNow ?? claim.match} />
          <p className="mt-1 text-[11px] text-violet-900">Periksa dokumen <b>Bukti identitas</b> di tab Lampiran Dokumen sebelum menyetujui.</p>
        </div>
      )}

      {!claim && link && link.matchNow && (
        <div>
          <p className="flex items-center gap-1.5 font-semibold text-navy"><Link2 className="h-4 w-4 text-violet-700" /> Ditautkan ke profil: {link.displayName}</p>
          <MatchList m={link.matchNow} />
        </div>
      )}

      <div className="border-t border-violet-200 pt-3">
        <p className="font-semibold text-navy">Bila disetujui (Slide 37 “Perlu profil baru?”):</p>
        {info.linkable && viewerCanDecide ? (
          <div className="mt-1.5 space-y-1">
            {options.map((o) => (
              <label key={o.id} className="flex items-start gap-2">
                <input type="radio" name={`link-${subjectId}`} checked={selected === o.id} onChange={() => setChoice(o.id)} className="mt-0.5" />
                <span>{o.id === "new" ? o.label : <>Tautkan ke <b>{o.label}</b>: akun pemohon menjadi pemilik profil itu (alamat, riwayat, dan status trainernya tetap)</>}</span>
              </label>
            ))}
            {selected !== current && (
              <Button size="sm" className="mt-1 h-7 bg-violet-700 text-xs text-white hover:bg-violet-800" disabled={busy} onClick={() => void save()}>
                {busy ? "Menyimpan…" : "Simpan pilihan"}
              </Button>
            )}
          </div>
        ) : (
          <p className="mt-1">
            {link ? <>Akun pemohon ditautkan ke profil <b>{link.displayName}</b>.</> : "Profil baru dibuat."}
            {!viewerCanDecide && " (Pilihan ini ditentukan Approver/Admin.)"}
          </p>
        )}
        {link?.setByName && link.source === "verifier" && <p className="mt-1 text-[11px] text-violet-800">Dipilih oleh {link.setByName}.</p>}
      </div>
    </div>
  );
}

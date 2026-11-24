// "Konversi ke Expert Draft" (Slide 38) / Candidate Expert Draft (Slide 37): a
// profile for someone without a BARUNA account. It is not shown in the directory and
// cannot be proposed for an assignment until the person claims it and is verified.
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useDebounced } from "@/hooks/use-debounced";
import { getExpertiseOptions } from "@/lib/experts/expertise-options.functions";
import { checkSimilarExperts, createCandidateExpert } from "@/lib/admin/expert-profiles.functions";
import { ClaimLinkBox } from "./ClaimLinkBox";
import { SimilarProfilesNote } from "./SimilarProfilesNote";

type Created = { expertId: string; displayName: string; claimCode: string };
type Props = {
  request?: { id: string; requestNumber: string };
  initialName?: string;
  onCreated: (created: Created) => Promise<void> | void;
  onCancel: () => void;
};

const field = "mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30";

export function CandidateExpertForm({ request, initialName = "", onCreated, onCancel }: Props) {
  const create = useServerFn(createCandidateExpert);
  const similar = useServerFn(checkSimilarExperts);
  const options = useServerFn(getExpertiseOptions);
  const [name, setName] = useState(initialName);
  const [headline, setHeadline] = useState("");
  const [institution, setInstitution] = useState("");
  const [country, setCountry] = useState("Indonesia");
  const [email, setEmail] = useState("");
  const [expertise, setExpertise] = useState<string[]>([]);
  const [note, setNote] = useState(request ? `Dibutuhkan untuk permintaan ${request.requestNumber}; belum terdaftar di BARUNA.` : "");
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const inFlight = useRef(false);

  const nameTerm = useDebounced(name.trim(), 400);
  const emailTerm = useDebounced(email.trim(), 400);
  const dupQuery = useQuery({
    queryKey: ["admin", "expert-similar", nameTerm, emailTerm],
    queryFn: () => similar({ data: { name: nameTerm, email: emailTerm } }),
    enabled: nameTerm.length >= 3 || emailTerm.includes("@"),
    staleTime: 30_000,
  });
  const optionQuery = useQuery({ queryKey: ["experts", "expertise-options"], queryFn: () => options(), staleTime: 10 * 60_000, gcTime: 30 * 60_000 });
  const duplicates = dupQuery.data ?? [];
  const exact = duplicates.some((d) => d.matchReason !== "similar_name");

  const submit = async () => {
    if (inFlight.current) return;
    if (name.trim().length < 3) return toast.error("Nama lengkap wajib diisi (minimal 3 karakter).");
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return toast.error("Format email tidak valid.");
    if (note.trim().length < 10) return toast.error("Tuliskan alasan profil ini dibuat (minimal 10 karakter).");
    if (exact && !allowDuplicate) return toast.error("Ada profil dengan nama/email yang sama. Periksa dulu, lalu centang konfirmasi bila memang orang yang berbeda.");
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await create({
        data: {
          name: name.trim(),
          headline: headline.trim() || undefined,
          institution: institution.trim() || undefined,
          country: country.trim() || undefined,
          email: email.trim() || undefined,
          expertise,
          note: note.trim(),
          requestId: request?.id,
          allowDuplicate,
        },
      });
      const done = { expertId: result.expertId, displayName: name.trim(), claimCode: result.claimCode };
      setCreated(done);
      toast.success(result.replayed ? "Profil ini sudah dibuat sebelumnya" : "Profil tanpa akun dibuat", {
        description: "Salin tautan klaim dan kirim ke orangnya. Profil belum tampil di direktori.",
        duration: 8000,
      });
      await onCreated(done);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal membuat profil.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (created) {
    return (
      <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50/60 p-3 text-xs text-emerald-950">
        <p className="font-semibold">Profil draf <b>{created.displayName}</b> dibuat.</p>
        <p>Kirim tautan ini ke orangnya. Setelah login dan melengkapi data, klaimnya masuk ke Verifikasi Expert.</p>
        <ClaimLinkBox code={created.claimCode} />
        <div className="flex justify-end"><Button size="sm" variant="outline" onClick={onCancel}>Tutup</Button></div>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-navy/20 bg-navy/[0.02] p-3">
      <p className="text-xs text-muted-foreground">
        Untuk orang yang <b>belum punya akun BARUNA</b>. Profil disimpan sebagai draf: tidak tampil di direktori dan belum bisa diusulkan untuk penugasan.
        Orangnya mengklaim lewat tautan, lalu diverifikasi seperti pendaftaran expert biasa.
        {request && <> Dikaitkan dengan permintaan <b>{request.requestNumber}</b>.</>}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-navy">Nama lengkap *<input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} className={field} /></label>
        <label className="block text-xs font-semibold text-navy">Email kontak (tidak tampil publik)<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} className={field} /></label>
        <label className="block text-xs font-semibold text-navy">Jabatan / gelar<input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={160} className={field} /></label>
        <label className="block text-xs font-semibold text-navy">Institusi<input value={institution} onChange={(e) => setInstitution(e.target.value)} maxLength={200} className={field} /></label>
        <label className="block text-xs font-semibold text-navy">Negara<input value={country} onChange={(e) => setCountry(e.target.value)} maxLength={80} className={field} /></label>
        <label className="block text-xs font-semibold text-navy">
          Bidang keahlian (Data Master)
          <select
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              setExpertise((cur) => (cur.includes(v) ? cur : cur.length >= 20 ? cur : [...cur, v]));
            }}
            className={field}
          >
            <option value="">{optionQuery.isLoading ? "Memuat…" : "Pilih untuk menambah…"}</option>
            {(optionQuery.data ?? []).filter((o) => o.active && !expertise.includes(o.name)).map((o) => <option key={o.name} value={o.name}>{o.name}</option>)}
          </select>
        </label>
      </div>
      {expertise.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {expertise.map((x) => (
            <span key={x} className="inline-flex items-center gap-1 rounded-full bg-marine/10 px-2 py-0.5 text-[11px] font-semibold text-marine">
              {x}
              <button type="button" aria-label={`Hapus ${x}`} onClick={() => setExpertise((cur) => cur.filter((y) => y !== x))}><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      )}
      <SimilarProfilesNote items={duplicates} />
      {exact && (
        <label className="flex items-start gap-2 text-xs text-navy">
          <input type="checkbox" checked={allowDuplicate} onChange={(e) => setAllowDuplicate(e.target.checked)} className="mt-0.5" />
          Saya sudah memeriksa, ini orang yang berbeda (tercatat di jejak audit).
        </label>
      )}
      <label className="block text-xs font-semibold text-navy">
        Alasan dibuat *
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} className={field} />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>Batal</Button>
        <Button size="sm" disabled={busy} onClick={() => void submit()} className="bg-navy text-white hover:bg-navy/90">{busy ? "Menyimpan…" : "Buat profil draf"}</Button>
      </div>
    </div>
  );
}

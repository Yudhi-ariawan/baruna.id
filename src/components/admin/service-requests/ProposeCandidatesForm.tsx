// Slide 38 "Rekomendasi Expert": the Operator/Admin proposes 1-3 candidates, each
// with a reason, for the activity dates. Another Approver/Admin approves one of
// them before the expert sees the request (migration 20261123040000).
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, UserCheck, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ListSkeleton } from "@/components/baruna/loading/Skeletons";
import { useDebounced } from "@/hooks/use-debounced";
import {
  checkExpertAvailability,
  listAssignableExperts,
  proposeAssignmentCandidates,
  type AdminServiceRequest,
} from "@/lib/admin/service-requests.functions";
import { dateProblem, isIsoDate } from "@/lib/experts/portal-services.types";
import { CandidateExpertForm } from "../expert-profiles/CandidateExpertForm";
import { AvailabilityNotes } from "./AvailabilityNotes";
import { DateInput } from "./ActivityDatesSection";

const MAX = 3;
type Pick = { expertId: string; name: string; reason: string };
const today = () => new Date().toISOString().slice(0, 10);

export function ProposeCandidatesForm({ request: r, onDone, onCancel }: { request: AdminServiceRequest; onDone: () => Promise<void>; onCancel: () => void }) {
  const propose = useServerFn(proposeAssignmentCandidates);
  const check = useServerFn(checkExpertAvailability);
  const [startsOn, setStartsOn] = useState(r.activityStartsOn ?? "");
  const [endsOn, setEndsOn] = useState(r.activityEndsOn ?? r.activityStartsOn ?? "");
  // The requester's preferred expert is a suggestion; the team still decides (Slide 38).
  const [picks, setPicks] = useState<Pick[]>(
    !r.assignedAt && r.targetExpertId && r.preferredExpert ? [{ expertId: r.targetExpertId, name: r.preferredExpert, reason: "" }] : [],
  );
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [newExpert, setNewExpert] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const end = endsOn || startsOn;
  const datesOk = isIsoDate(startsOn) && isIsoDate(end) && end >= startsOn;

  const ids = picks.map((p) => p.expertId);
  const availability = useQuery({
    queryKey: ["admin", "expert-availability", r.id, ids.join(","), startsOn, end],
    queryFn: () => check({ data: { requestId: r.id, expertIds: ids, startsOn, endsOn: end } }),
    enabled: datesOk && ids.length > 0,
    staleTime: 30_000,
  });
  const blocked = picks.filter((p) => availability.data?.[p.expertId]?.blocked);

  const toggle = (id: string, name: string) =>
    setPicks((cur) => {
      if (cur.some((p) => p.expertId === id)) return cur.filter((p) => p.expertId !== id);
      if (cur.length >= MAX) {
        toast.error(`Maksimal ${MAX} kandidat.`);
        return cur;
      }
      return [...cur, { expertId: id, name, reason: "" }];
    });

  const submit = async () => {
    if (inFlight.current) return;
    const problem = dateProblem(startsOn, "tanggal mulai kegiatan") ?? dateProblem(end, "tanggal selesai kegiatan");
    if (problem) return toast.error(problem);
    if (!datesOk) return toast.error("Tanggal selesai tidak boleh sebelum tanggal mulai.");
    if (startsOn < today()) return toast.error("Tanggal kegiatan tidak boleh sebelum hari ini.");
    if (picks.length === 0) return toast.error("Pilih minimal satu kandidat.");
    if (picks.some((p) => p.reason.trim().length < 10)) return toast.error("Tuliskan alasan untuk setiap kandidat (minimal 10 karakter).");
    if (blocked.length) return toast.error(`${blocked[0].name} tidak tersedia pada tanggal kegiatan. Ganti kandidat atau ubah tanggal.`);
    inFlight.current = true;
    setBusy(true);
    try {
      await propose({
        data: {
          requestId: r.id,
          expectedUpdatedAt: r.updatedAt,
          dates: { startsOn, endsOn: end },
          candidates: picks.map((p) => ({ expertId: p.expertId, reason: p.reason.trim() })),
          note: note.trim() || undefined,
        },
      });
      toast.success("Usulan kandidat dikirim", {
        description: "Status: Menunggu Persetujuan. Approver/Admin lain mendapat notifikasi; expert belum melihat permintaan sampai usulan disetujui.",
        duration: 8000,
      });
      await onDone();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal mengirim usulan.");
      await onDone();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-navy/20 bg-navy/[0.02] p-3">
      <p className="text-xs text-muted-foreground">
        Usulkan 1–3 kandidat beserta alasannya. Penugasan aktif setelah <b>Approver/Admin lain</b> menyetujui salah satu kandidat.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <DateInput label="Tanggal mulai kegiatan *" value={startsOn} min={today()} onChange={(v) => { setStartsOn(v); if (!endsOn || endsOn < v) setEndsOn(v); }} />
        <DateInput label="Tanggal selesai *" value={endsOn} min={startsOn} onChange={setEndsOn} />
      </div>

      {picks.length > 0 && (
        <ol className="space-y-2">
          {picks.map((p, i) => (
            <li key={p.expertId} className="rounded-lg border border-border bg-white p-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-navy">Kandidat {i + 1}: {p.name}</p>
                  {datesOk && <AvailabilityNotes availability={availability.data?.[p.expertId]} compact />}
                </div>
                <button type="button" onClick={() => toggle(p.expertId, p.name)} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label={`Hapus ${p.name}`}><X className="h-3.5 w-3.5" /></button>
              </div>
              <textarea
                value={p.reason}
                onChange={(e) => setPicks((cur) => cur.map((x) => (x.expertId === p.expertId ? { ...x, reason: e.target.value } : x)))}
                maxLength={1000}
                rows={2}
                placeholder="Alasan: kesesuaian keahlian, pengalaman, bahasa, lokasi… (minimal 10 karakter)"
                className="mt-1.5 w-full rounded-lg border border-border px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-marine/30"
              />
            </li>
          ))}
        </ol>
      )}

      <ExpertPicker requestId={r.id} selected={ids} onToggle={toggle} search={search} onSearch={setSearch} />

      {/* Slide 38 "Perlu expert baru? -> Konversi ke Expert Draft" (#3a). */}
      {newExpert ? (
        <CandidateExpertForm
          request={{ id: r.id, requestNumber: r.requestNumber }}
          initialName={search.trim()}
          onCreated={() => undefined}
          onCancel={() => setNewExpert(false)}
        />
      ) : (
        <button type="button" onClick={() => setNewExpert(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-marine hover:underline">
          <UserPlus className="h-3.5 w-3.5" /> Expert yang dibutuhkan belum terdaftar? Buat profil draf tanpa akun
        </button>
      )}

      <label className="block text-xs font-semibold text-navy">
        Catatan untuk penyetuju (opsional)
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30" />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>Batal</Button>
        <Button size="sm" disabled={busy} onClick={() => void submit()} className="bg-navy text-white hover:bg-navy/90">
          {busy ? "Mengirim…" : `Kirim Usulan (${picks.length} kandidat)`}
        </Button>
      </div>
    </div>
  );
}

function ExpertPicker({ requestId, selected, onToggle, search, onSearch }: { requestId: string; selected: string[]; onToggle: (id: string, name: string) => void; search: string; onSearch: (v: string) => void }) {
  const list = useServerFn(listAssignableExperts);
  const term = useDebounced(search.trim().toLowerCase(), 350);
  const query = useQuery({
    queryKey: ["admin", "assignable-experts", requestId, term],
    queryFn: () => list({ data: { search: term, requestId } }),
    staleTime: 60_000,
  });
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Cari nama atau keahlian expert…" className="w-full rounded-lg border border-border bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-marine/30" />
      </div>
      <p className="text-[11px] text-muted-foreground">
        Hanya trainer aktif yang tampil (hanya mereka yang punya kotak masuk). Ketersediaan dicek terhadap tanggal kegiatan yang tersimpan; expert yang mencatat cuti pada tanggal itu ditaruh paling bawah dan tidak dapat diusulkan.
      </p>
      <div className="max-h-56 space-y-1 overflow-y-auto">
        {query.isLoading ? (
          <ListSkeleton rows={3} label="Memuat expert…" />
        ) : query.isError ? (
          <p className="p-3 text-xs text-destructive">{query.error instanceof Error ? query.error.message : "Gagal memuat expert."}</p>
        ) : query.data?.length ? (
          query.data.map((e) => {
            const on = selected.includes(e.id);
            return (
              <button key={e.id} type="button" onClick={() => onToggle(e.id, e.name)} className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${on ? "border-navy bg-navy/5" : "border-border bg-white hover:bg-muted"} ${e.availability?.blocked ? "opacity-70" : ""}`}>
                <UserCheck className={`mt-0.5 h-4 w-4 shrink-0 ${on ? "text-navy" : "text-muted-foreground"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-navy">{e.name}</span>
                  <span className="block truncate text-muted-foreground">{e.headline || "—"}{e.country ? ` · ${e.country}` : ""}</span>
                  {e.expertiseAreas.length > 0 && <span className="block truncate text-marine">{e.expertiseAreas.slice(0, 3).join(", ")}</span>}
                  <AvailabilityNotes availability={e.availability} compact />
                </span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700" title="Penugasan aktif">{e.openAssignments} aktif</span>
              </button>
            );
          })
        ) : (
          <p className="p-3 text-xs text-muted-foreground">Tidak ada expert yang cocok.</p>
        )}
      </div>
    </div>
  );
}

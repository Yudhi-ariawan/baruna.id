// Profil Expert Tanpa Akun (Slide 37 Candidate Expert Draft, Slide 38 "Konversi ke
// Expert Draft"; migration 20261124010000). Operators/Admins create a draft profile
// for someone without an account and send the claim link; Approvers may look.
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Info, Plus, RefreshCw, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { useDebounced } from "@/hooks/use-debounced";
import { UNLINKED_SCOPES, listUnlinkedExperts } from "@/lib/admin/expert-profiles.functions";
import { CandidateExpertForm } from "./CandidateExpertForm";
import { UnlinkedProfileRow } from "./UnlinkedProfileRow";

type Scope = (typeof UNLINKED_SCOPES)[number];
const SCOPE_LABEL: Record<Scope, string> = { open: "Belum diklaim", draft: "Draf", published: "Tayang tanpa akun", archived: "Diarsipkan" };

export function ExpertProfilesConsole() {
  const client = useQueryClient();
  const list = useServerFn(listUnlinkedExperts);
  const [scope, setScope] = useState<Scope>("open");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const term = useDebounced(search.trim(), 350);

  const query = useQuery({
    queryKey: ["admin", "unlinked-experts", scope, term],
    queryFn: () => list({ data: { scope, search: term || undefined } }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const items = query.data?.items ?? [];
  const counts = query.data?.counts;
  const canManage = query.data?.canManage ?? false;
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["admin", "unlinked-experts"] });
    await client.invalidateQueries({ queryKey: ["admin", "expert-similar"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-marine/10 text-marine"><UserPlus className="h-5 w-5" /></span>
            <h1 className="font-display text-lg font-bold text-navy sm:text-2xl">Profil Expert Tanpa Akun</h1>
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">PB-EXP-02: profil yang dibuat tim untuk orang yang belum punya akun, sampai orangnya mengklaim.</p>
        </div>
        <div className="flex gap-2 self-start">
          {canManage && !creating && (
            <Button size="sm" onClick={() => setCreating(true)} className="bg-navy text-xs font-semibold text-white hover:bg-navy/90"><Plus className="mr-1 h-3.5 w-3.5" /> Buat profil tanpa akun</Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching} className="text-xs font-semibold">
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} /> Segarkan
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 text-xs text-sky-950 shadow-2xs sm:text-sm">
        <p className="flex items-center gap-1.5 font-bold"><Info className="h-4 w-4 text-sky-700" /> Alur Profile Claim (Slide 37)</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 leading-relaxed text-sky-900">
          <li><b>Operator/Admin</b> membuat profil draf untuk orang yang belum punya akun (sistem mengecek nama/email ganda), lalu mengirim <b>tautan klaim</b>.</li>
          <li>Orangnya login, melengkapi data, menulis pernyataan, dan mengunggah bukti identitas/afiliasi.</li>
          <li><b>Approver/Admin</b> memverifikasi klaim di <b>Verifikasi Expert</b>. Bila disetujui, akun ditautkan ke profil ini dan profil tayang.</li>
        </ol>
        <p className="mt-1.5 text-sky-900">Profil yang sudah tayang tetapi belum punya akun (mis. data lama) bisa diklaim dari halaman profilnya.</p>
      </div>

      {creating && <CandidateExpertForm onCreated={refresh} onCancel={() => setCreating(false)} />}

      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div className="-mx-1 flex items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl bg-slate-100 p-1 px-1">
          {UNLINKED_SCOPES.map((s) => {
            const n = !counts ? null : s === "open" ? counts.draft + counts.published : counts[s];
            return (
              <button key={s} type="button" onClick={() => setScope(s)} className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${scope === s ? "bg-white text-navy shadow-xs" : "text-muted-foreground hover:text-navy"}`}>
                {SCOPE_LABEL[s]}{n != null ? ` (${n})` : ""}
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau jabatan…" maxLength={120} className="w-full rounded-xl border border-border bg-white py-2 pl-9 pr-4 text-xs focus:outline-none focus:ring-2 focus:ring-marine/30" />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-2xs">
        {query.isLoading ? (
          <LoadingSkeleton rows={4} label="Memuat profil…" />
        ) : query.isError ? (
          <p className="p-6 text-center text-sm text-destructive">{query.error instanceof Error ? query.error.message : "Gagal memuat profil."}</p>
        ) : items.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">Tidak ada profil pada filter ini.</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => <UnlinkedProfileRow key={`${item.id}:${item.updatedAt}`} item={item} canManage={canManage} onChanged={refresh} />)}
          </ul>
        )}
      </div>
    </div>
  );
}

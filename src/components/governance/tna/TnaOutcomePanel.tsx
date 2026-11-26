// Follow-up of an approved TNA (Slide 25 #2b): the referral to an existing Course
// Offering, or the Candidate Master Course Draft and what became of it.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink } from "lucide-react";
import { getTnaOutcome, toFriendlyTnaError } from "@/lib/governance/tna.functions";
import { PROGRAM_STAGE_LABEL } from "./labels";

export function TnaOutcomePanel({ tnaId }: { tnaId: string }) {
  const fetchOutcome = useServerFn(getTnaOutcome);
  const q = useQuery({ queryKey: ["governance", "tna", "outcome", tnaId], queryFn: () => fetchOutcome({ data: { id: tnaId } }), staleTime: 15_000 });
  if (q.isLoading) return <p className="text-xs text-muted-foreground">Memuat tindak lanjut…</p>;
  if (q.isError) return <p className="text-xs text-destructive">{toFriendlyTnaError((q.error as Error).message)}</p>;
  const o = q.data;
  if (!o) return null;

  if (o.recommendation === "close") {
    return <p className="text-sm">Permintaan di TNA ini ditutup dengan alasan rekomendasi. Pemohon sudah diberi tahu.</p>;
  }
  if (o.recommendation === "existing_offering") {
    return (
      <div className="space-y-1 text-sm">
        <p>Pemohon diarahkan ke Course Offering berikut dan melihat tautannya di halaman permintaannya:</p>
        {o.offering ? (
          <p className="font-semibold text-navy">
            {o.offering.title} ({o.offering.code}){" "}
            {o.offering.path ? (
              <a href={o.offering.path} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-normal text-marine hover:underline">
                buka <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
            {!o.offering.available ? <span className="ml-2 text-xs font-normal text-amber-700">(sekarang tidak tayang)</span> : null}
          </p>
        ) : null}
      </div>
    );
  }
  if (!o.program) {
    return <p className="text-sm text-amber-800">Draf Master Course belum tercatat. Jalankan migrasi 20261126020000, lalu hubungi admin.</p>;
  }
  const p = o.program;
  return (
    <div className="space-y-2 text-sm">
      <p>
        Draf Master Course <b>{p.title}</b> dibuat atas nama <b>{p.owner ?? "penyusun"}</b>. Tahap sekarang: <b>{PROGRAM_STAGE_LABEL[p.stage]}</b>.
      </p>
      {p.stage === "preparing" ? (
        <p className="text-xs text-muted-foreground">
          Pemilik draf melengkapi kode course dan modulnya di Program Academy, lalu mengajukannya. Persetujuan Master Course oleh Approver/Admin lain.
        </p>
      ) : null}
      {p.course ? <p className="text-xs">Master Course aktif: {p.course.title} ({p.course.code}).</p> : null}
      {p.offerings.length > 0 ? (
        <p className="text-xs">Offering tayang dari course ini: {p.offerings.map((x) => x.title).join(", ")}. Pemohon melihat tautannya.</p>
      ) : p.course ? (
        <p className="text-xs text-muted-foreground">Belum ada Course Offering tayang dari course ini. Buat offering di Program Academy agar pemohon bisa mendaftar.</p>
      ) : null}
      {o.canOpenProgram ? (
        <Link to="/governance/programs/$draftId" params={{ draftId: p.draftId }} className="inline-flex rounded-lg border border-marine px-3 py-1.5 text-xs font-semibold text-marine hover:bg-marine hover:text-white">
          Buka draf di Program Academy
        </Link>
      ) : null}
    </div>
  );
}

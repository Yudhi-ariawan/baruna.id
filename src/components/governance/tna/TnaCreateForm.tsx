// "Siapkan Review TNA" (Slide 25): an Operator/Admin groups one or more similar
// requests into a new TNA, then fills in the analysis on the TNA page.
import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createTna } from "@/lib/governance/tna.functions";
import { TnaRequestPicker } from "./TnaRequestPicker";
import { tnaField } from "./labels";

type Props = { initialRequest?: { id: string; title: string }; onCancel: () => void };

export function TnaCreateForm({ initialRequest, onCancel }: Props) {
  const create = useServerFn(createTna);
  const navigate = useNavigate();
  const [title, setTitle] = useState(initialRequest?.title ?? "");
  const [selected, setSelected] = useState<string[]>(initialRequest ? [initialRequest.id] : []);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const submit = async () => {
    if (inFlight.current) return;
    if (title.trim().length < 3) return toast.error("Judul TNA wajib diisi (minimal 3 karakter).");
    if (selected.length === 0) return toast.error("Pilih minimal satu permintaan pelatihan.");
    inFlight.current = true;
    setBusy(true);
    try {
      const id = await create({ data: { title: title.trim(), subjectIds: selected } });
      toast.success("TNA dibuat", { description: "Lengkapi analisis dan rekomendasinya, lalu ajukan untuk disetujui." });
      await navigate({ to: "/governance/tna/$id", params: { id } });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Gagal membuat TNA.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-navy/20 bg-navy/[0.02] p-4">
      <p className="text-xs text-muted-foreground">
        Satu TNA boleh berisi beberapa permintaan dengan kebutuhan yang sama (misalnya tiga dinas meminta pelatihan budidaya rumput laut).
        Semua permintaan di dalamnya diputuskan bersama saat rekomendasi TNA disetujui.
      </p>
      <label className="block text-xs font-semibold text-navy">
        Judul TNA (kebutuhan pelatihan) *
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={tnaField} placeholder="Misal: Budidaya rumput laut untuk penyuluh" />
      </label>
      <div>
        <p className="mb-1 text-xs font-semibold text-navy">Permintaan yang dikelompokkan * ({selected.length} dipilih)</p>
        <TnaRequestPicker analysisId={null} initialSearch={initialRequest?.title ?? ""} selected={selected} onChange={setSelected} />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={onCancel}>Batal</Button>
        <Button size="sm" disabled={busy} onClick={() => void submit()} className="bg-navy text-white hover:bg-navy/90">
          {busy ? "Membuat…" : "Buat TNA"}
        </Button>
      </div>
    </div>
  );
}

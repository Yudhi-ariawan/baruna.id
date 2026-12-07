// Send a proof of payment for one bill (3.3 hari 3). English on the course page,
// Indonesian in the console (lang prop).
import { useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { usePaymentProofUpload } from "@/lib/academy/use-payment-proof-upload";

const TEXT = {
  en: { file: "Proof of payment (PDF up to 10 MB, JPG/PNG up to 2 MB)", ref: "Transaction number (optional)", send: "Send proof", sending: "Sending…" },
  id: { file: "Bukti bayar (PDF maks 10 MB, JPG/PNG maks 2 MB)", ref: "Nomor transaksi (opsional)", send: "Kirim bukti", sending: "Mengirim…" },
};

export function PaymentProofForm({
  bill,
  lang = "en",
  onDone,
  onError,
}: {
  bill: { id: string; updatedAt: string };
  lang?: "en" | "id";
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const t = TEXT[lang];
  const upload = usePaymentProofUpload(lang);
  const [file, setFile] = useState<File | null>(null);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!file || busy) return;
    setBusy(true);
    try {
      await upload(bill, file, reference);
      setFile(null);
      setReference("");
      onDone();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-2 space-y-1.5" data-testid="payment-proof-form">
      <label className="block text-[11px] font-semibold text-navy">
        {t.file}
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={busy}
          className="mt-1 block w-full text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-marine/10 file:px-2 file:py-1 file:text-[11px] file:font-semibold file:text-marine"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <input className="w-full rounded-lg border border-border px-2 py-1 text-[11px]" placeholder={t.ref} maxLength={120} disabled={busy}
        value={reference} onChange={(e) => setReference(e.target.value)} />
      <button type="button" onClick={send} disabled={!file || busy}
        className="inline-flex items-center gap-1 rounded-lg bg-marine px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50">
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />} {busy ? t.sending : t.send}
      </button>
    </div>
  );
}

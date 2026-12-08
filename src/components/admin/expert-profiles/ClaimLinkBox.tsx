// The claim link the BARUNA team sends to the person (there is no e-mail service yet).
import { copyText } from "@/lib/browser-safe";
import { useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { claimLink } from "@/lib/admin/expert-profiles.functions";

export function ClaimLinkBox({ code, compact = false }: { code: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const link = claimLink(typeof window === "undefined" ? "" : window.location.origin, code);
  const copy = async () => {
    try {
      await copyText(link);
      setCopied(true);
      toast.success("Tautan klaim disalin", { description: "Kirim ke orangnya lewat email/WhatsApp resmi tim." });
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Gagal menyalin. Pilih teks tautan lalu salin manual.");
    }
  };
  return (
    <div className={`flex items-center gap-2 rounded-lg border border-marine/30 bg-marine/5 ${compact ? "px-2 py-1" : "p-2"}`}>
      <Link2 className="h-3.5 w-3.5 shrink-0 text-marine" />
      <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 bg-transparent text-[11px] text-navy focus:outline-none" aria-label="Tautan klaim" />
      <button type="button" onClick={() => void copy()} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-marine px-2 py-1 text-[11px] font-semibold text-white hover:bg-navy">
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? "Disalin" : "Salin"}
      </button>
    </div>
  );
}

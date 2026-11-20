// "Unggah PDF" field of a CMS form (migration 20261120020000): the file goes straight to
// the visitor's own folder of the private bucket through a signed upload URL, and the
// form keeps only {path, name}. The database checks the file again when it is sent.
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Loader2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createCmsFormUpload } from "@/lib/cms/cms-public.functions";
import { cmsFileProblem } from "@/lib/cms/cms-validation";
import { CMS_FORM_FILE_BUCKET, isCmsFile, type CmsValue } from "@/lib/cms/cms-types";
import { fieldErrorCls } from "@/components/baruna/forms/field-errors";

type Props = {
  slug: string; fieldKey: string; value: CmsValue | undefined; onChange: (v: CmsValue) => void;
  /** Preview in the editor, or signed out: the picker is shown but cannot upload. */
  disabled: boolean; error?: string;
};

export function CmsFileInput({ slug, fieldKey, value, onChange, disabled, error }: Props) {
  const createUpload = useServerFn(createCmsFormUpload);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    const bad = cmsFileProblem(file);
    if (bad) { setProblem(bad); return; }
    setBusy(true);
    try {
      const { path, token } = await createUpload({ data: { slug, fieldKey, fileName: file.name, size: file.size, contentType: "application/pdf" } });
      const { error: upErr } = await supabase.storage.from(CMS_FORM_FILE_BUCKET).uploadToSignedUrl(path, token, file, { contentType: "application/pdf" });
      if (upErr) throw new Error(`Unggah gagal: ${upErr.message}`);
      onChange({ path, name: file.name.slice(0, 200) });
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const file = isCmsFile(value) ? value : null;
  return (
    <div className={"mt-1 rounded-lg border border-dashed border-border bg-white px-3 py-2 text-sm font-normal" + fieldErrorCls(error ?? problem ?? undefined)}>
      {file ? (
        <p className="flex items-center gap-2 text-navy"><FileText className="h-4 w-4 shrink-0 text-marine" /><span className="truncate">{file.name}</span></p>
      ) : null}
      <label className={`mt-1 inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold ${disabled || busy ? "cursor-not-allowed opacity-50" : "cursor-pointer text-marine hover:bg-marine/5"}`}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        {busy ? "Mengunggah…" : file ? "Ganti berkas" : "Pilih berkas PDF"}
        <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={disabled || busy}
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <span className="ml-2 text-xs text-muted-foreground">PDF, maksimal 10 MB.</span>
      {problem ? <p className="mt-1 text-xs font-semibold text-red-700">{problem}</p> : null}
    </div>
  );
}

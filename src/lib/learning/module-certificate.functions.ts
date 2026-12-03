// ============================================================================
// Sertifikat modul mandiri lewat persetujuan (PB-ACA-05, Slide 24; FB-20).
// ----------------------------------------------------------------------------
// Peserta: lihat status, periksa identitas (perbaikan disimpan ke biodata resmi),
// ajukan. Konsol: antrean, Setujui / Minta perbaikan data, setujui banyak.
// Aturan (sudah lulus, identitas dari biodata, peran pemutus, nomor unik, audit)
// ada di fungsi database migrasi 20261203020000.
// ============================================================================
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BiodataInputSchema } from "@/lib/academy/participant-biodata.functions";
import { PANGKAT_GOLONGAN_OPTIONS } from "@/lib/academy/participant-biodata.types";
import {
  CERTIFICATE_IDENTITY_FIELDS,
  certificateErrorText,
  identityDiffers,
  type CertificateIdentity,
  type ModuleCertificateStatus,
  type ModuleCompletionItem,
  type ModuleCompletionOverview,
  type MyModuleCertificate,
} from "./module-certificate";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function admin(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Status sertifikat modul untuk peserta yang sedang masuk. */
export const getMyModuleCertificate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ moduleId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<MyModuleCertificate> => {
    const db = await admin();
    const [pass, row, identity] = await Promise.all([
      db.from("self_paced_enrollments").select("score, completed_at")
        .eq("user_id", context.userId).eq("code", data.moduleId).eq("completed", true).eq("completion_source", "server_quiz")
        .maybeSingle(),
      db.from("module_completions")
        .select("status, identity, identity_changed, submitted_at, decided_at, decision_note, certificate_number, issued_at, score, module_title, learning_hours")
        .eq("user_id", context.userId).eq("module_id", data.moduleId).maybeSingle(),
      db.rpc("_module_identity_snapshot", { _uid: context.userId }),
    ]);
    if (row.error) throw new Error(certificateErrorText(row.error.message));
    const r = row.data as Record<string, unknown> | null;
    return {
      passed: Boolean(pass.data),
      score: pass.data ? Number(pass.data.score) : null,
      passedAt: (pass.data?.completed_at as string | undefined) ?? null,
      status: (r?.status as ModuleCertificateStatus | undefined) ?? "none",
      submittedIdentity: (r?.identity as CertificateIdentity | undefined) ?? null,
      currentIdentity: (identity.data as CertificateIdentity | null) ?? null,
      submittedAt: (r?.submitted_at as string | undefined) ?? null,
      decidedAt: (r?.decided_at as string | undefined) ?? null,
      decisionNote: (r?.decision_note as string | undefined) ?? null,
      certificateNumber: (r?.certificate_number as string | undefined) ?? null,
      issuedAt: (r?.issued_at as string | undefined) ?? null,
      issuedModuleTitle: (r?.module_title as string | undefined) ?? null,
      issuedHours: r?.learning_hours == null ? null : Number(r.learning_hours),
    };
  });

const IdentityEdits = z
  .object(Object.fromEntries(CERTIFICATE_IDENTITY_FIELDS.map((k) => [k, z.string().max(600).optional()])))
  .partial();

/**
 * Ajukan sertifikat. Bila ada perbaikan identitas, biodata resmi diperbarui lebih
 * dulu (participant_biodata_save, dengan aturan biodata yang sama), lalu server
 * mengambil identitas dari biodata itu untuk pengajuan.
 */
export const submitModuleCertificate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ moduleId: z.string().uuid(), edits: IdentityEdits.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    let changed = false;
    const edits = (data.edits ?? {}) as Partial<Record<keyof CertificateIdentity, string>>;
    // Same list as the profile/biodata dropdown, so the certificate cannot carry a different value.
    if (edits.pangkatGolongan !== undefined && !(PANGKAT_GOLONGAN_OPTIONS as readonly string[]).includes(edits.pangkatGolongan.trim())) {
      throw new Error("Pangkat/golongan harus dipilih dari daftar yang sama dengan profil akun.");
    }
    if (Object.keys(edits).length) {
      const { data: bio, error } = await db.from("participant_biodata").select("*").eq("user_id", context.userId).maybeSingle();
      if (error) throw new Error(`Gagal membaca biodata: ${error.message}`);
      if (!bio) throw new Error(certificateErrorText("biodata_required"));
      const current = {
        nama: bio.nama, nip: bio.nip, tempatLahir: bio.tempat_lahir, tanggalLahir: bio.tanggal_lahir,
        jenisKelamin: bio.jenis_kelamin, agama: bio.agama, jabatan: bio.jabatan, pangkatGolongan: bio.pangkat_golongan,
        pendidikanTerakhir: bio.pendidikan_terakhir, noHp: bio.no_hp, unitEselon1: bio.unit_eselon_1,
        instansiUnitKerja: bio.instansi_unit_kerja, alamatKantor: bio.alamat_kantor, provinsi: bio.provinsi,
        kabupatenKota: bio.kabupaten_kota, fotoUrl: bio.foto_url ?? "",
      };
      const merged = { ...current, ...Object.fromEntries(Object.entries(edits).map(([k, v]) => [k, String(v ?? "").trim()])) };
      changed = identityDiffers(current as unknown as CertificateIdentity, merged as unknown as CertificateIdentity);
      if (changed) {
        const parsed = BiodataInputSchema.safeParse(merged);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          throw new Error(`${String(issue?.path?.[0] ?? "Biodata")}: ${issue?.message ?? "tidak valid"}. Bila kolom lain biodata belum lengkap, lengkapi dulu di halaman Biodata Peserta.`);
        }
        const { saveParticipantBiodataRpc } = await import("@/lib/academy/participant-biodata.functions");
        await saveParticipantBiodataRpc(
          context.supabase as unknown as Parameters<typeof saveParticipantBiodataRpc>[0],
          parsed.data,
          "academy_biodata_peserta",
        );
      }
    }
    const { data: res, error } = await db.rpc("module_certificate_submit", {
      _uid: context.userId,
      _module_id: data.moduleId,
      _identity_changed: changed,
    });
    if (error) throw new Error(certificateErrorText(error.message));
    return { ...(res as { id: string; status: string }), identityChanged: changed };
  });

// ------------------------------------------------------------- konsol
async function rpcAsUser<T>(context: { supabase: unknown }, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await (context.supabase as Db).rpc(fn, args);
  if (error) throw new Error(certificateErrorText(error.message));
  return data as T;
}

export const getModuleCompletionOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ status: z.enum(["pending_review", "data_fix", "approved"]) }).parse(d))
  .handler(async ({ data, context }) =>
    rpcAsUser<ModuleCompletionOverview>(context, "module_completion_overview", { _status: data.status }),
  );

export const decideModuleCompletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        id: z.string().uuid(),
        decision: z.enum(["approve", "data_fix"]),
        note: z.string().trim().max(2000).nullable(),
        expectedUpdatedAt: z.string().min(10),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    rpcAsUser<{ id: string; status: string; certificate_number?: string }>(context, "module_completion_decide", {
      _id: data.id,
      _decision: data.decision,
      _note: data.note,
      _expected_updated_at: data.expectedUpdatedAt,
    }),
  );

export const approveModuleCompletionsMany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        // Each row carries the version the approver reviewed; changed rows are skipped.
        items: z.array(z.object({ id: z.string().uuid(), expectedUpdatedAt: z.string().min(10) })).min(1).max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const res = await rpcAsUser<{ approved: number; skipped: Array<{ id: string; reason: string }> }>(
      context,
      "module_completion_decide_many",
      { _items: data.items },
    );
    return { approved: res.approved, skipped: res.skipped.map((s) => ({ id: s.id, reason: certificateErrorText(s.reason) })) };
  });

export type { ModuleCompletionItem };

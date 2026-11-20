// Public side of the Dynamic CMS (migration 20261118010000): published pages, the
// active navigation menu, open forms, and sending a form. Visitors read the public
// views only; before the migration (or with no content) the readers return null and
// every page keeps its built-in content.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cmsErrorText } from "./cms-errors";
import {
  CMS_DOMAINS, CMS_FORM_FILE_BUCKET, CMS_FORM_FILE_MAX_BYTES,
  type CmsBlock, type CmsPageListItem, type CmsPublicForm, type CmsPublicMenuItem, type CmsPublicPage,
} from "./cms-types";
import { cmsBlocksText } from "./cms-search";
import { cmsFileProblem } from "./cms-validation";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const slug = z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

async function publicDb(): Promise<Db> {
  const { supabase } = await import("@/integrations/supabase/client");
  return supabase;
}

/** A published page by its address, or null (none, or the migration has not run). */
export const getPublicCmsPage = createServerFn({ method: "GET" })
  .validator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data }): Promise<CmsPublicPage | null> => {
    try {
      const { data: row, error } = await (await publicDb()).from("cms_pages_public_v").select("*").eq("slug", data.slug).maybeSingle();
      return error ? null : ((row as CmsPublicPage | null) ?? null);
    } catch {
      return null;
    }
  });

/** Published pages without their blocks: for the menu sidebars ("Halaman lain") and,
 *  with `withText`, for the site search (block text flattened, capped per page). */
export const listPublicCmsPages = createServerFn({ method: "GET" })
  .validator((d) => z.object({ domain: z.enum(CMS_DOMAINS).nullable(), withText: z.boolean() }).parse(d))
  .handler(async ({ data }): Promise<CmsPageListItem[]> => {
    try {
      let q = (await publicDb()).from("cms_pages_public_v")
        .select(data.withText ? "id, domain, slug, title_id, title_en, summary_id, summary_en, blocks" : "id, domain, slug, title_id, title_en, summary_id, summary_en")
        .order("title_id").limit(200);
      if (data.domain) q = q.eq("domain", data.domain);
      const { data: rows, error } = await q;
      if (error) return [];
      return ((rows ?? []) as Array<CmsPageListItem & { blocks?: CmsBlock[] }>).map(({ blocks, ...p }) => ({
        ...p,
        ...(data.withText ? cmsBlocksText(blocks ?? []) : {}),
      }));
    } catch {
      return [];
    }
  });

/** Active menu items (flat, ordered); empty when no CMS menu is published yet. */
export const getPublicCmsMenu = createServerFn({ method: "GET" }).handler(async (): Promise<CmsPublicMenuItem[]> => {
  try {
    const { data, error } = await (await publicDb()).from("cms_menu_public_v").select("*").order("sort_order");
    return error ? [] : ((data as CmsPublicMenuItem[]) ?? []);
  } catch {
    return [];
  }
});

/** Open forms by address (several for a page's form blocks). */
export const getPublicCmsForms = createServerFn({ method: "GET" })
  .validator((d) => z.object({ slugs: z.array(slug).min(1).max(30) }).parse(d))
  .handler(async ({ data }): Promise<CmsPublicForm[]> => {
    try {
      const { data: rows, error } = await (await publicDb()).from("cms_forms_public_v").select("*").in("slug", data.slugs);
      return error ? [] : ((rows as CmsPublicForm[]) ?? []);
    } catch {
      return [];
    }
  });

export const submitCmsForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ slug, data: z.record(z.unknown()) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: idRow, error } = await (context.supabase as Db).rpc("cms_form_submit", { _slug: data.slug, _data: data.data });
    if (error) throw new Error(cmsErrorText(error.message));
    return { id: idRow as string };
  });

/** Signed upload URL for one PDF of an open form's "file" field (migration
 *  20261120020000). The file lands in the signed-in visitor's own folder of the private
 *  bucket; cms_form_submit checks owner, type, size and storage again when it is sent. */
export const createCmsFormUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z.object({
      slug,
      fieldKey: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/),
      fileName: z.string().trim().min(1).max(200),
      size: z.number().int().min(1).max(CMS_FORM_FILE_MAX_BYTES),
      contentType: z.string().max(100),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const problem = cmsFileProblem({ name: data.fileName, type: data.contentType, size: data.size });
    if (problem) throw new Error(problem);
    const { data: form } = await (await publicDb()).from("cms_forms_public_v").select("fields").eq("slug", data.slug).maybeSingle();
    const field = ((form?.fields ?? []) as CmsPublicForm["fields"]).find((f) => f.key === data.fieldKey);
    if (!form) throw new Error(cmsErrorText("cms_form_not_open"));
    if (!field || field.type !== "file") throw new Error(cmsErrorText("cms_submission_unknown_field"));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { randomUUID } = await import("node:crypto");
    const path = `cms-forms/${context.userId}/${randomUUID().replace(/-/g, "")}.pdf`;
    const { data: signed, error } = await (supabaseAdmin as Db).storage.from(CMS_FORM_FILE_BUCKET).createSignedUploadUrl(path);
    if (error || !signed?.token) {
      throw new Error(
        /not.?found|does not exist/i.test(error?.message ?? "")
          ? "Penyimpanan berkas formulir belum aktif (migrasi 20261120020000 belum dijalankan)."
          : `Gagal menyiapkan unggahan: ${error?.message ?? "tidak diketahui"}`,
      );
    }
    return { path, token: signed.token as string };
  });

export const getMyCmsFormStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ slug }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s, error } = await (context.supabase as Db).rpc("cms_form_my_status", { _slug: data.slug });
    if (error) throw new Error(cmsErrorText(error.message));
    return s as { limit: number; sentToday: number; lastSentAt: string | null };
  });

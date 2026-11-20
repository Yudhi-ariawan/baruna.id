/**
 * Live test: Dynamic CMS (migration 20261118010000; CATATAN_PERBAIKAN 2br) against the
 * database in .env, with the real role/permission matrix (Slide 16).
 *
 * It WRITES test data (accounts @example.test, one page "tdd-cms-<stamp>", one form
 * "tdd-form-<stamp>" and its submissions, drafts, audit rows) and removes it at the end
 * (audit rows stay), and one test image cms/<stamp>.png in knowledge-module-covers. The site menu is NOT changed: menu approval is covered by the local
 * PGlite test; here only its permissions and validation are checked.
 * Run: npm run test:cms
 */
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!URL_ || !SERVICE || !ANON) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_PUBLISHABLE_KEY");
  process.exit(1);
}
const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
const stamp = Date.now();
const PASSWORD = "TddCms!2026#";
const PAGE_SLUG = `tdd-cms-${stamp}`, FORM_SLUG = `tdd-form-${stamp}`;
const TEST_IMAGE = `cms/${"0".repeat(19)}${String(stamp).padStart(13, "0")}.png`;
const created = [];
let passed = 0;
const failures = [];
const check = (c, l) => { if (c) { passed++; console.log("  ok", l); } else { failures.push(l); console.log("  FAIL", l); } };
const errOf = (r) => r.error?.message ?? "";

const { data: roleRows } = await svc.from("rbac_roles").select("id, code");
const roleId = Object.fromEntries((roleRows ?? []).map((r) => [r.code, r.id]));
async function persona(label, role) {
  const email = `tdd-cms-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD CMS ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  created.push(u.user.id);
  if (role !== "registered_user") {
    const { error: e } = await svc.from("rbac_user_roles").insert({ user_id: u.user.id, role_id: roleId[role], is_primary: false, status: "active", reason: "tdd_cms_test" });
    if (e) throw new Error(e.message);
  }
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: le } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (le) throw new Error(le.message);
  return { id: u.user.id, c };
}
async function updatedAt(id) {
  return (await svc.from("cms_drafts").select("updated_at").eq("id", id).single()).data.updated_at;
}
const save = async (p, id, payload) => p.c.rpc("cms_draft_save", { _draft_id: id, _payload: payload, _expected_updated_at: await updatedAt(id) });
const decide = async (p, id, decision, note = null) => p.c.rpc("cms_draft_decide", { _draft_id: id, _decision: decision, _note: note, _expected_updated_at: await updatedAt(id) });

const filePaths = [];
async function cleanup() {
  await svc.storage.from("knowledge-module-covers").remove([TEST_IMAGE]);
  if (filePaths.length) await svc.storage.from("cms-form-files").remove(filePaths);
  const { data: forms } = await svc.from("cms_forms").select("id").like("slug", `tdd-form-${stamp}%`);
  for (const f of forms ?? []) await svc.from("cms_form_submissions").delete().eq("form_id", f.id);
  await svc.from("cms_forms").delete().like("slug", `tdd-form-${stamp}%`);
  await svc.from("cms_pages").delete().like("slug", `tdd-cms-${stamp}%`);
  for (const id of created) {
    await svc.from("cms_drafts").delete().eq("created_by", id);
    await svc.from("rbac_user_roles").delete().eq("user_id", id);
    await svc.auth.admin.deleteUser(id);
  }
}

try {
  console.log("\n[1] Migrasi ada");
  const probe = await anon.from("cms_pages_public_v").select("id").limit(1);
  check(!probe.error, `view publik cms_pages_public_v ada${probe.error ? " — " + probe.error.message + " (jalankan migrasi 20261118010000)" : ""}`);
  if (probe.error) throw new Error("migration_missing");

  const reg = await persona("reg", "registered_user");
  const op = await persona("op", "operator");
  const appr = await persona("appr", "approver");
  const pub = await persona("pub", "publisher");
  const adm = await persona("adm", "admin");
  const rev = await persona("rev", "reviewer");

  console.log("\n[2] Izin menyunting (matriks peran asli)");
  let r = await reg.c.rpc("cms_draft_open", { _kind: "page", _target_id: null, _domain: "about" });
  check(/forbidden/.test(errOf(r)), "Registered User (punya about.update) tidak bisa membuka draf halaman");
  r = await anon.rpc("cms_draft_open", { _kind: "page", _target_id: null, _domain: "about" });
  check(!!r.error, "pengunjung tanpa login ditolak");
  r = await reg.c.rpc("cms_overview");
  check(/forbidden/.test(errOf(r)), "Registered User tidak bisa membuka ringkasan CMS");
  r = await op.c.rpc("cms_overview");
  check(!r.error && r.data?.can?.editDomains?.includes("about"), "Operator: ringkasan CMS terbuka, boleh menyunting About");

  console.log("\n[3] Halaman: draf → kirim → setujui orang lain → tayang");
  r = await op.c.rpc("cms_draft_open", { _kind: "page", _target_id: null, _domain: "about" });
  const d1 = r.data;
  check(!!d1, "Operator membuka draf halaman");
  const base = { domain: "about", slug: PAGE_SLUG, title_id: "Halaman Uji CMS", title_en: "", summary_id: "", summary_en: "" };
  await save(op, d1, { ...base, blocks: [{ type: "cta", title_id: "Ayo", button_id: "Klik", url: "javascript:alert(1)" }] });
  r = await op.c.rpc("cms_draft_submit", { _draft_id: d1 });
  check(/cms_block_url_invalid:1/.test(errOf(r)), "tautan javascript: ditolak database");
  const blocks = [
    { type: "text", heading_id: "Tentang", body_id: "Halaman uji otomatis CMS." },
    { type: "cards", items: [{ title_id: "Academy", url: "/academy" }, { title_id: "KKP", url: "https://kkp.go.id" }] },
  ];
  r = await save(op, d1, { ...base, blocks });
  check(!r.error, "draf valid tersimpan");
  r = await op.c.rpc("cms_draft_submit", { _draft_id: d1 });
  check(!r.error, "draf terkirim");
  r = await decide(op, d1, "approve");
  check(!!r.error, "penyunting tidak bisa menyetujui draf sendiri");
  r = await decide(pub, d1, "approve");
  check(/forbidden/.test(errOf(r)), "Publisher tidak bisa menyetujui");
  r = await decide(appr, d1, "approve");
  check(!r.error, "Approver menyetujui");
  r = await anon.from("cms_pages_public_v").select("slug, version, blocks").eq("slug", PAGE_SLUG);
  check(r.data?.length === 1 && r.data[0].version === 1 && r.data[0].blocks.length === 2, "pengunjung melihat halaman tayang versi 1");
  r = await anon.from("cms_pages").select("id").limit(1);
  check(!!r.error, "pengunjung tidak bisa membaca tabel cms_pages langsung");
  r = await reg.c.from("cms_drafts").select("id").limit(1);
  check(!!r.error, "pengguna tidak bisa membaca tabel draf langsung");

  console.log("\n[4] Penayangan");
  const pageId = (await svc.from("cms_pages").select("id").eq("slug", PAGE_SLUG).single()).data.id;
  r = await op.c.rpc("cms_set_status", { _kind: "page", _id: pageId, _status: "on_hold", _reason: "Uji turunkan" });
  check(/forbidden/.test(errOf(r)), "Operator tidak bisa menurunkan halaman");
  r = await pub.c.rpc("cms_set_status", { _kind: "page", _id: pageId, _status: "on_hold", _reason: "Uji turunkan" });
  const hidden = await anon.from("cms_pages_public_v").select("id").eq("slug", PAGE_SLUG);
  check(!r.error && hidden.data?.length === 0, "Publisher menurunkan; halaman hilang dari pengunjung");
  r = await pub.c.rpc("cms_set_status", { _kind: "page", _id: pageId, _status: "published", _reason: "Uji tayang lagi" });
  check(!r.error, "Publisher menayangkan lagi");

  console.log("\n[5] Formulir");
  r = await op.c.rpc("cms_draft_open", { _kind: "form", _target_id: null, _domain: "about" });
  const f1 = r.data;
  await save(op, f1, { domain: "about", slug: FORM_SLUG, title_id: "Formulir Uji", title_en: "", description_id: "", description_en: "",
    notify_on_submit: true, max_per_user_per_day: 1,
    fields: [{ key: "nama", label_id: "Nama", type: "text", required: true }, { key: "email", label_id: "Email", type: "email", required: true }] });
  await op.c.rpc("cms_draft_submit", { _draft_id: f1 });
  r = await decide(appr, f1, "approve");
  check(!r.error, "formulir disetujui");
  const formId = (await svc.from("cms_forms").select("id").eq("slug", FORM_SLUG).single()).data?.id;
  r = await anon.rpc("cms_form_submit", { _slug: FORM_SLUG, _data: { nama: "A", email: "a@example.test" } });
  check(!!r.error, "kiriman tanpa login ditolak");
  r = await reg.c.rpc("cms_form_submit", { _slug: FORM_SLUG, _data: { nama: "", email: "a@example.test" } });
  check(/cms_submission_required:nama/.test(errOf(r)), "kolom wajib kosong ditolak");
  r = await reg.c.rpc("cms_form_submit", { _slug: FORM_SLUG, _data: { nama: "Budi", email: "budi@example.test" } });
  check(!r.error, "kiriman valid diterima");
  r = await reg.c.rpc("cms_form_submit", { _slug: FORM_SLUG, _data: { nama: "Budi", email: "budi@example.test" } });
  check(/cms_submission_limit/.test(errOf(r)), "kiriman melebihi batas per hari ditolak");
  r = await reg.c.rpc("cms_form_submission_list", { _form_id: formId, _status: null, _limit: 50 });
  check(/forbidden/.test(errOf(r)), "pengirim tidak bisa membaca daftar kiriman");
  r = await rev.c.rpc("cms_form_submission_list", { _form_id: formId, _status: null, _limit: 50 });
  check(!r.error && r.data?.rows?.length === 1, "Reviewer membaca kiriman formulir About");
  r = await reg.c.from("cms_form_submissions").select("id").limit(1);
  check(!!r.error, "tabel kiriman tidak bisa dibaca langsung");

  console.log("\n[6] Menu navigasi (tanpa mengubah menu situs)");
  r = await op.c.rpc("cms_draft_open", { _kind: "menu", _target_id: null, _domain: null });
  check(/forbidden/.test(errOf(r)), "Operator tidak bisa menyunting menu navigasi");
  r = await adm.c.rpc("cms_draft_open", { _kind: "menu", _target_id: null, _domain: null });
  const m1 = r.data;
  check(!!m1 || /cms_draft_exists/.test(errOf(r)), "Admin membuka draf menu");
  if (m1) {
    await save(adm, m1, { items: [{ label_id: "KKP", label_en: "", href: "https://kkp.go.id", is_external: false, is_active: true, icon: null }] });
    r = await adm.c.rpc("cms_draft_submit", { _draft_id: m1 });
    check(/cms_menu_external_mismatch/.test(errOf(r)), "tautan https:// wajib ditandai eksternal");
    r = await adm.c.rpc("cms_draft_withdraw", { _draft_id: m1 });
    check(!r.error, "draf menu uji ditarik (menu situs tidak berubah)");
  }

  console.log("\n[7] Blok Teks + gambar dan Galeri (migrasi 20261119010000)");
  // A real 1x1 PNG in the CMS folder of the bucket, as the upload function would store it.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const up = await svc.storage.from("knowledge-module-covers").upload(TEST_IMAGE, png, { contentType: "image/png", upsert: true });
  check(!up.error, `gambar uji terunggah${up.error ? " — " + up.error.message : ""}`);
  r = await op.c.rpc("cms_draft_open", { _kind: "page", _target_id: null, _domain: "about" });
  const d7 = r.data;
  const mediaPage = (blocks) => ({ domain: "about", slug: `${PAGE_SLUG}-media`, title_id: "Uji Blok Gambar", title_en: "", summary_id: "", summary_en: "", blocks });
  await save(op, d7, mediaPage([{ type: "media", heading_id: "Inspirasi", body_id: "Teks di samping gambar." }]));
  r = await op.c.rpc("cms_draft_submit", { _draft_id: d7 });
  if (/cms_block_type_invalid/.test(errOf(r))) {
    check(false, "blok baru dikenali database — jalankan migrasi 20261119010000_cms_media_gallery_blocks.sql");
  } else {
    check(/cms_block_image_required:1/.test(errOf(r)), "teks+gambar tanpa gambar ditolak");
    await save(op, d7, mediaPage([{ type: "gallery", items: Array.from({ length: 9 }, () => ({ image: TEST_IMAGE })) }]));
    r = await op.c.rpc("cms_draft_submit", { _draft_id: d7 });
    check(/cms_block_items_invalid:1/.test(errOf(r)), "galeri lebih dari 8 foto ditolak");
    await save(op, d7, mediaPage([
      { type: "media", heading_id: "Inspirasi", body_id: "Teks di samping gambar.", image: TEST_IMAGE, image_side: "left" },
      { type: "gallery", heading_id: "Galeri", items: [{ image: TEST_IMAGE, caption_id: "Laut" }, { image: TEST_IMAGE }] },
    ]));
    r = await op.c.rpc("cms_draft_submit", { _draft_id: d7 });
    check(!r.error, `teks+gambar dan galeri dengan gambar asli diterima${r.error ? " — " + r.error.message : ""}`);
    r = await decide(appr, d7, "approve");
    check(!r.error, "Approver menyetujui halaman bergambar");
    r = await anon.from("cms_pages_public_v").select("blocks").eq("slug", `${PAGE_SLUG}-media`);
    check(r.data?.[0]?.blocks?.map((b) => b.type).join(",") === "media,gallery", "pengunjung melihat blok teks+gambar dan galeri");
  }

  console.log("\n[8] Kolom Unggah PDF (migrasi 20261120020000)");
  r = await op.c.rpc("cms_draft_open", { _kind: "form", _target_id: null, _domain: "fellowship" });
  const f8 = r.data;
  await save(op, f8, { domain: "fellowship", slug: `${FORM_SLUG}-cv`, title_id: "Kirim CV Uji", title_en: "", description_id: "", description_en: "",
    notify_on_submit: false, max_per_user_per_day: 5,
    fields: [{ key: "nama", label_id: "Nama", type: "text", required: true }, { key: "cv", label_id: "CV", type: "file", required: true }] });
  r = await op.c.rpc("cms_draft_submit", { _draft_id: f8 });
  if (/cms_field_type_invalid/.test(errOf(r))) {
    check(false, "kolom Unggah PDF dikenali database — jalankan migrasi 20261120020000_cms_form_file_field.sql");
  } else {
    check(!r.error, `formulir dengan kolom PDF terkirim${r.error ? " — " + r.error.message : ""}`);
    r = await decide(appr, f8, "approve");
    check(!r.error, "formulir dengan kolom PDF disetujui");
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
    const hex = (n) => String(stamp).padStart(13, "0") + String(n).padStart(19, "0");
    const mine = `cms-forms/${reg.id}/${hex(1)}.pdf`, mine2 = `cms-forms/${reg.id}/${hex(2)}.pdf`, theirs = `cms-forms/${op.id}/${hex(3)}.pdf`;
    filePaths.push(mine, mine2, theirs);
    for (const p of [mine, mine2, theirs]) {
      const u = await svc.storage.from("cms-form-files").upload(p, pdf, { contentType: "application/pdf", upsert: true });
      if (u.error) check(false, `PDF uji terunggah ke bucket cms-form-files — ${u.error.message}`);
    }
    const bad = await svc.storage.from("cms-form-files").upload(`cms-forms/${reg.id}/${hex(4)}.pdf`, Buffer.from("bukan pdf"), { contentType: "text/plain" });
    check(!!bad.error, "bucket menolak berkas selain PDF");
    if (!bad.error) filePaths.push(`cms-forms/${reg.id}/${hex(4)}.pdf`);
    const send = (cv) => reg.c.rpc("cms_form_submit", { _slug: `${FORM_SLUG}-cv`, _data: { nama: "Budi", cv } });
    r = await send(null);
    check(/cms_submission_required:cv/.test(errOf(r)), "PDF wajib kosong ditolak");
    r = await send("cv.pdf");
    check(/cms_submission_file_invalid:cv/.test(errOf(r)), "teks biasa di kolom PDF ditolak");
    r = await send({ path: theirs, name: "cv.pdf" });
    check(/cms_submission_file_invalid:cv/.test(errOf(r)), "berkas milik akun lain ditolak");
    r = await send({ path: `cms-forms/${reg.id}/${hex(9)}.pdf`, name: "cv.pdf" });
    check(/cms_submission_file_invalid:cv/.test(errOf(r)), "berkas yang tidak pernah diunggah ditolak");
    r = await send({ path: mine, name: "  cv-budi.pdf " });
    check(!r.error, `kiriman dengan PDF sendiri diterima${r.error ? " — " + r.error.message : ""}`);
    const subId = r.data;
    r = await send({ path: mine, name: "cv-budi.pdf" });
    check(/cms_submission_file_invalid:cv/.test(errOf(r)), "berkas yang sama tidak bisa dikirim dua kali");
    r = await send({ path: mine2, name: "cv-2.pdf" });
    check(!r.error, "kiriman kedua dengan berkas baru diterima");
    const stored = (await svc.from("cms_form_submissions").select("data").eq("id", subId).single()).data?.data?.cv;
    check(stored?.path === mine && stored?.name === "cv-budi.pdf", "yang tersimpan hanya alamat dan nama berkas (nama dirapikan)");
    r = await reg.c.rpc("cms_form_submission_file", { _submission_id: subId, _key: "cv" });
    check(r.data === mine, "pengirim bisa membuka berkasnya sendiri");
    r = await rev.c.rpc("cms_form_submission_file", { _submission_id: subId, _key: "cv" });
    check(r.data === mine, "Reviewer (punya fellowship.review) bisa membuka berkas");
    r = await pub.c.rpc("cms_form_submission_file", { _submission_id: subId, _key: "cv" });
    check(/forbidden/.test(errOf(r)), "Publisher (bukan pengirim, bukan peninjau) tidak bisa membuka berkas");
    r = await appr.c.rpc("cms_form_submission_file", { _submission_id: subId, _key: "cv" });
    check(r.data === mine, "Approver (peninjau semua menu) bisa membuka berkas");
    r = await op.c.rpc("cms_form_submission_file", { _submission_id: subId, _key: "cv" });
    check(/forbidden/.test(errOf(r)), "Operator tidak bisa membuka berkas kiriman");
    r = await appr.c.rpc("cms_form_submission_file", { _submission_id: subId, _key: "nama" });
    check(/cms_file_not_found/.test(errOf(r)), "kolom bukan berkas tidak mengembalikan alamat");
    r = await anon.storage.from("cms-form-files").download(mine);
    check(!!r.error, "pengunjung tidak bisa mengunduh berkas langsung dari bucket");
  }
} catch (e) {
  if (e.message !== "migration_missing") { failures.push(`exception: ${e.message}`); console.log("  FAIL exception:", e.message); }
} finally {
  await cleanup();
  console.log("\n  pembersihan: akun, halaman, formulir, dan kiriman uji dihapus");
}

console.log(`\n${passed}/${passed + failures.length} lulus`);
if (failures.length) { console.log("Gagal:\n- " + failures.join("\n- ")); process.exit(1); }

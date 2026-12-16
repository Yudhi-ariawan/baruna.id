// Unit test (no database): "Konten terkait" on detail pages (src/lib/search/related.ts,
// kurikulum 4.2 hari 3, CATATAN_PERBAIKAN 2ep). Run: npm run test:related
import { buildGuideHits, buildLiveHits, isLanguageName } from "../src/lib/search/search-index.ts";
import { fallbackHit, findHitFor, MIN_RELATED_SCORE, relatedHits } from "../src/lib/search/related.ts";
import { GUIDE_ID } from "../src/data/helpGuide.id.ts";
import { GUIDE_EN } from "../src/data/helpGuide.en.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };
const labels = { selfPaced: "Self-Paced Course", course: "Program Pelatihan", expert: "Expert", knowledgeHub: "Knowledge Hub", batches: (n) => `${n} angkatan` };

// Shaped like the intern-update data (audit 2en), plus a few items for cross-language checks.
const filler = Array.from({ length: 8 }, (_, i) => ({
  id: `f-${i}`, type: "publication", typeLabel: "Publication", title: `Laporan Statistik Perikanan Tahunan Wilayah ${"ABCDEFGH"[i]}`,
  summary: "Ringkasan data perikanan nasional.", category: "Statistik Perikanan", country: "Indonesia", keywords: ["Perikanan"],
}));
const live = buildLiveHits({
  offerings: ["Uji Manual Angkatan 1", "Uji Dokumen", "Uji Gratis Belajar"].map((t, i) => ({
    offeringCode: `BRL-${i}`, offeringTitle: t, courseTitle: "Budidaya Rumput Laut untuk Penyuluh",
    description: "Pelatihan budidaya rumput laut metode long line.", languageName: "Bahasa Indonesia", year: 2026,
    enrolmentState: i === 1 ? "open" : "closed",
  })).concat([{ offeringCode: "AFR-1", offeringTitle: "Batch 1", courseTitle: "International Training on Fisheries for African Countries",
    description: "Training on fisheries policy and fish health inspection for African officials.", languageName: "English", year: 2026, enrolmentState: "upcoming" }]),
  modules: [
    { id: "m-coral", title: "Coral Reef Restoration Techniques", summary: "Transplantation and monitoring of coral reefs.", topic: "Coral Reef", authorName: "Dr. Sari", language: "en" },
    { id: "m-en", title: "Ministry Professional English Program", summary: "English for policy and diplomacy.", topic: "Maritime English", authorName: "trainerok", language: "en" },
  ],
  knowledge: [
    { id: "k-reef", type: "journal", typeLabel: "Journal Article", title: "Pedoman Teknis Pemantauan Kesehatan Terumbu Karang",
      summary: "Panduan survei terumbu karang berbasis Underwater Visual Census.", category: "Konservasi Ekosistem Pesisir", country: "Indonesia", keywords: ["Terumbu Karang", "Coral Bleaching"] },
    { id: "k-rumpon", type: "video", typeLabel: "Video", title: "Teknologi Pemantauan Rumpon Berbasis Satelit",
      summary: "Penerapan VMS untuk rumpon.", category: "Penangkapan Ikan", country: "Indonesia", keywords: ["VMS", "Rumpon"] },
    { id: "k-sasi", type: "best-practice", typeLabel: "Best Practice", title: "Sasi Laut dan Restorasi Ekosistem Mangrove",
      summary: "Praktik pengelolaan kolaboratif mangrove.", category: "Konservasi Ekosistem Pesisir", country: "Indonesia", keywords: ["Restorasi Mangrove"] },
    { id: "k-asap", type: "publication", typeLabel: "Publication", title: "Standar Mutu Ikan Asap", summary: "Cara pengolahan ikan asap yang aman.",
      category: "Pengolahan Hasil Perikanan", country: "Indonesia", keywords: ["Pengolahan Ikan"] },
    { id: "k-org", type: "publication", typeLabel: "Publication", title: "Laporan Kegiatan Tahunan", summary: "Ringkasan kegiatan lembaga.",
      category: "Kelembagaan", author: "Budi Santoso", organization: "Pusat Riset Kelautan", country: "Indonesia", keywords: [] },
    ...filler,
  ],
  experts: [
    { id: "e-tok", slug: "trainerok", displayName: "trainerok", country: "Indonesia", expertiseAreas: ["Fish Processing", "Monitoring, Control and Surveillance (MCS)"], languages: ["English", "Bahasa Indonesia"] },
    { id: "e-ammar", slug: "ammar", displayName: "Ammar Barry", country: "Indonesia", expertiseAreas: ["Aquaculture", "Fish Health"], languages: ["English"] },
    { id: "e-sari", slug: "dr-sari", displayName: "Dr. Sari", country: "Indonesia", expertiseAreas: ["Mangrove Restoration", "Coastal Conservation"], languages: ["English"] },
    { id: "e-lone", slug: "lone", displayName: "Budi Santoso", institution: "Pusat Riset Kelautan", country: "Indonesia", expertiseAreas: ["Port Logistics"], languages: ["English", "French"] },
  ],
}, labels);
const sample = { id: "demo-reef", category: "knowledge-hub", kind: "Publication", label: "Coral Reef Atlas (contoh)", to: "/x", source: "sample",
  keywords: ["Coral Reef", "Terumbu Karang"], facets: { type: "Publication", topics: ["Coral Reef"], language: null, year: null, country: null } };
const all = [...live, ...buildGuideHits(GUIDE_ID, GUIDE_EN, "Panduan Layanan"), sample];
const ids = (target, opts) => relatedHits(all, target, opts).map((r) => r.hit.id);
const get = (kind, key) => findHitFor(all, { kind, key });

console.log("== halaman ditemukan di katalog");
check(get("knowledge", "k-reef")?.id === "kh-k-reef", "publikasi Knowledge Hub dari id");
check(get("module", "m-coral")?.id === "mod-m-coral", "modul mandiri dari id");
check(get("offering", "BRL-0")?.id === "off-BRL-1", "angkatan mana pun menunjuk ke satu program (BRL-0 -> program yang dibuka BRL-1)");
check(get("expert", "trainerok")?.id === "exp-e-tok" && get("expert", "e-tok")?.id === "exp-e-tok", "expert dari slug atau id");
check(get("knowledge", "tidak-ada") === undefined, "halaman yang tidak ada di katalog: tidak ditemukan");

console.log("\n== yang terkait");
const reef = ids(get("knowledge", "k-reef"));
check(reef.includes("mod-m-coral"), `terumbu karang -> modul Coral Reef (padanan Indonesia-Inggris) (${reef})`);
check(reef.includes("kh-k-sasi"), `terumbu karang -> publikasi bertopik sama, Konservasi Ekosistem Pesisir (${reef})`);
const coralShared = relatedHits(all, get("knowledge", "k-reef")).find((r) => r.hit.id === "mod-m-coral")?.shared ?? [];
check(coralShared.some((w) => ["terumbu", "karang"].includes(w)) && coralShared.length <= 3, `kesamaan ditulis dengan kata halaman itu sendiri, maks. 3 (${coralShared})`);
const brl = ids(get("offering", "BRL-1"));
check(brl.includes("exp-e-ammar"), `program budidaya -> expert Aquaculture (${brl})`);
const tok = ids(get("expert", "trainerok"));
check(tok.includes("kh-k-asap"), `expert Fish Processing -> publikasi pengolahan ikan (${tok})`);
const sari = ids(get("expert", "dr-sari"));
check(sari[0] === "kh-k-sasi" && sari.includes("kh-k-reef"), `Dr. Sari (Mangrove Restoration, Coastal Conservation) -> publikasi mangrove lalu konservasi pesisir (${sari})`);

console.log("\n== yang tidak boleh muncul");
check(!reef.includes("kh-k-reef"), "halaman itu sendiri tidak muncul");
check(!reef.includes("demo-reef"), "data contoh tidak pernah disarankan walau sangat mirip");
check(![...reef, ...brl, ...tok, ...sari].some((id) => id.startsWith("guide-")), "panduan dan halaman situs tidak disarankan");
check(ids(get("expert", "lone")).length === 0, `expert yang hanya sama bahasa, negara, dan instansi: tidak ada yang terkait (${ids(get("expert", "lone"))})`);
check(!ids(get("knowledge", "k-org")).includes("exp-e-lone"), "nama penulis dan penerbit bukan kesamaan topik");
const afr = relatedHits(all, get("offering", "AFR-1"));
check(afr.some((r) => r.hit.id === "exp-e-ammar" && r.shared.includes("health")), `program tanpa topik: deskripsinya dipakai sebagai subjek (fish health -> expert Fish Health) (${afr.map((r) => r.hit.id + ":" + r.shared)})`);
const f0 = ids(get("knowledge", "f-0"));
check(!f0.includes("kh-k-asap") && !f0.includes("kh-k-rumpon"), `kata yang ada di lebih dari seperempat katalog ("perikanan") tidak dianggap kesamaan (${f0.slice(0, 6)})`);
const reefAll = relatedHits(all, get("knowledge", "k-reef"));
check(!reef.includes("exp-e-tok") && reefAll.every((r) => r.score >= reefAll[0].score * 0.3), `saran yang jauh lebih lemah dari yang terkuat dibuang ("pemantauan" saja) (${reef})`);
check(!reefAll.some((r) => r.shared.includes("berbasis")), "kata bentuk (berbasis, teknis, pedoman, pelatihan) bukan kesamaan topik");
check(isLanguageName("English") && isLanguageName("bahasa indonesia") && isLanguageName("fr") && !isLanguageName("constructor") && !isLanguageName("Coral Reef"), "nama bahasa dikenali (dan bukan nama bawaan objek)");

console.log("\n== batas dan pilihan");
const full = relatedHits(all, get("knowledge", "k-reef"));
const many = relatedHits(all, get("knowledge", "k-reef"), { limit: 2, perCategory: 1 });
check(full.length >= 3 && many.length === 2 && new Set(many.map((r) => r.hit.category)).size === 2, `batas jumlah dan per jenis (${full.length} -> ${many.map((r) => r.hit.id)})`);
check(!ids(get("knowledge", "k-reef"), { exclude: ["mod-m-coral"] }).includes("mod-m-coral"), "yang sudah tampil di halaman bisa dikecualikan");
check(ids(get("knowledge", "k-reef"), { categories: ["courses", "experts"] }).every((id) => !id.startsWith("kh-")), "bisa dibatasi ke jenis tertentu");
const scores = relatedHits(all, get("knowledge", "k-reef")).map((r) => r.score);
check(scores.every((s, i) => s >= MIN_RELATED_SCORE && (i === 0 || scores[i - 1] >= s)), `urut dari yang paling mirip, semuanya di atas ambang (${scores.map((s) => s.toFixed(1))})`);
check(JSON.stringify(ids(get("knowledge", "k-reef"))) === JSON.stringify(ids(get("knowledge", "k-reef"))), "hasil tetap sama tiap kali");

console.log("\n== halaman di luar katalog (modul induk dari kode)");
const master = fallbackHit({ kind: "module", key: "SC-07" }, { label: "Rehabilitasi Mangrove Pesisir", summary: "Teknik penanaman mangrove.", topics: ["Konservasi Ekosistem Pesisir"] });
const m = relatedHits(all, master).map((r) => r.hit.id);
check(m.includes("kh-k-sasi") && m.includes("exp-e-sari"), `judul dan topik halaman cukup untuk mencari yang terkait (${m})`);
check(relatedHits(all, fallbackHit({ kind: "module", key: "X" }, { label: "Zzz Qqq" })).length === 0, "tidak ada kesamaan: daftar kosong, bukan isian acak");
const summaryOnly = fallbackHit({ kind: "module", key: "Y" }, { label: "Zzz Qqq", summary: "Survei terumbu karang dan rumpon untuk mangrove.", topics: ["Zzz"] });
check(relatedHits(all, summaryOnly).length === 0, "kesamaan yang hanya ada di ringkasan tidak cukup (harus ada di judul, kata kunci, atau topik kedua pihak)");
const formOnly = fallbackHit({ kind: "module", key: "Z" }, { label: "Video Pembelajaran Teknologi Angkatan 2", topics: ["Pengembangan"] });
check(relatedHits(all, formOnly).length === 0, "kata bentuk (video, pembelajaran, teknologi, angkatan, pengembangan) bukan kesamaan");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

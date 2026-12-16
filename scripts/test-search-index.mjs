// Unit test (no database): site search ranking and advanced filters
// (src/lib/search/search-index.ts, CATATAN_PERBAIKAN 2cs). Run: npm run test:search
import { buildGuideHits, buildLiveHits, filtersFromSearch, languageName, normalize, parseQuery, scoreHit, searchHits } from "../src/lib/search/search-index.ts";
import { GUIDE_ID } from "../src/data/helpGuide.id.ts";
import { GUIDE_EN } from "../src/data/helpGuide.en.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };
const labels = { selfPaced: "Self-Paced Course", course: "Program Pelatihan", expert: "Expert", knowledgeHub: "Knowledge Hub" };

const live = buildLiveHits({
  offerings: [{ offeringCode: "RM-1", offeringTitle: "Angkatan 1", courseTitle: "Rehabilitasi Mangrove", description: "Restorasi pesisir berbasis masyarakat", languageName: "English", year: 2026 }],
  modules: [
    { id: "m1", title: "Budidaya Rumput Laut", summary: "Teknik budidaya", topic: "Aquaculture", language: "id", created_at: "2026-10-01T00:00:00Z" },
    { id: "m2", title: "Rehabilitasi Mangrove", summary: "duplikat judul course", topic: "Coastal", language: "en" },
  ],
  knowledge: [
    { id: "k1", type: "policy-briefs", typeLabel: "Policy Brief", title: "Pêche Côtière Durable", summary: "Kebijakan perikanan pantai", category: "Fisheries", year: 2025, language: "fr", country: "Senegal", keywords: ["coastal", "small-scale"] },
    { id: "k2", type: "publications", typeLabel: "Publication", title: "Mangrove Carbon Stock", summary: "Blue carbon", category: "Coastal", year: 2024, language: "English", country: "Indonesia", keywords: ["mangrove"] },
    { id: "k3", type: "learning-modules", typeLabel: "Learning Module", title: "Budidaya Rumput Laut", moduleCode: "m1", category: "Aquaculture", year: 2026 },
  ],
  experts: [{ id: "e1", slug: "dr-sari", displayName: "Dr. Sari Mangrove", headline: "Ahli ekosistem pesisir", institution: "BRIN", country: "Indonesia", expertiseAreas: ["Coastal", "Mangrove"] }],
}, labels);
const samples = [{ id: "demo-1", category: "events", kind: "Event", label: "Mangrove Week", source: "sample", to: "/events", facets: { type: "Event", topics: [], language: null, year: null, country: null } }];
const all = [...live, ...samples];

console.log("\n== sumber");
check(live.some((h) => h.id === "off-RM-1" && h.label === "Rehabilitasi Mangrove — Angkatan 1" && h.category === "courses"), "Program Academy (Course Offering) ikut dicari");
check(live.some((h) => h.id === "mod-m2"), "modul dengan judul sama dengan course tetap ada (sumber berbeda)");
check(!live.some((h) => h.id === "kh-k3"), "modul KH yang sama dengan modul katalog tidak muncul dua kali");
check(live.find((h) => h.id === "kh-k1").facets.language === "French" && live.find((h) => h.id === "mod-m1").facets.language === "Bahasa Indonesia", "kode bahasa diseragamkan (fr -> French, id -> Bahasa Indonesia)");
check(languageName("EN") === "English" && languageName("english") === "English" && languageName("") === null, "bahasa: EN, english, English sama");

console.log("\n== pencocokan kata");
check(normalize("  Pêche   Côtière ") === "peche cotiere", "huruf beraksen dan spasi dinormalkan");
check(searchHits(all, "peche", "all", {}).hits[0]?.id === "kh-k1", "'peche' menemukan 'Pêche' (tanpa aksen)");
check(searchHits(all, "mangrove restorasi", "all", {}).hits.map((h) => h.id).join() === "off-RM-1", "semua kata harus ada (tidak harus berurutan)");
check(searchHits(all, "mangrove xyz", "all", {}).hits.some((h) => h.id === "kh-k2"), "kata yang tidak ada di konten mana pun diabaikan (2eo)");
check(searchHits(all, "xyzq qwrtz", "all", {}).hits.length === 0, "semua kata tidak dikenal: tidak ada hasil");
const ranked = searchHits(all, "mangrove", "all", {}).hits.map((h) => h.id);
check(ranked[0] === "kh-k2" && ranked.indexOf("off-RM-1") < ranked.indexOf("exp-e1"),
  `judul yang diawali kata itu di depan, nama/keahlian di belakang (${ranked.join(",")})`);
check(scoreHit(live.find((h) => h.id === "kh-k2"), "mangrove carbon stock") > scoreHit(live.find((h) => h.id === "kh-k2"), "carbon"), "judul persis mendapat nilai tertinggi");
check(searchHits(all, "small-scale", "all", {}).hits[0]?.id === "kh-k1", "kata kunci publikasi ikut dicari");

console.log("\n== filter lanjutan");
let r = searchHits(all, "", "all", { country: "Indonesia" });
check(r.hits.map((h) => h.id).sort().join() === "exp-e1,kh-k2", `negara Indonesia: publikasi dan expert (${r.hits.map((h) => h.id)})`);
r = searchHits(all, "", "all", { topic: "Coastal" });
check(r.hits.map((h) => h.id).sort().join() === "exp-e1,kh-k2,mod-m2", "topik Coastal dari kategori KH, topik modul, dan keahlian expert");
r = searchHits(all, "", "all", { year: 2026, language: "Bahasa Indonesia" });
check(r.hits.map((h) => h.id).join() === "mod-m1", "tahun dan bahasa digabung (DAN)");
r = searchHits(all, "mangrove", "all", { verified: true });
check(!r.hits.some((h) => h.source === "sample") && searchHits(all, "mangrove", "all", {}).hits.some((h) => h.id === "demo-1"), "hanya terverifikasi: data contoh disembunyikan");
r = searchHits(all, "", "knowledge-hub", { type: "Policy Brief" });
check(r.hits.length === 1 && r.categoryCounts.all === 1 && r.categoryCounts["knowledge-hub"] === 1, "jenis + kategori, hitungan per kategori ikut filter");

console.log("\n== pilihan filter (facet)");
r = searchHits(all, "", "all", { country: "Indonesia" });
const countries = r.facets.country.map((o) => `${o.value}:${o.count}`).join();
check(countries.includes("Indonesia:2") && countries.includes("Senegal:1"), `pilihan negara tetap menampilkan negara lain (filter negara diabaikan untuk pilihannya sendiri): ${countries}`);
check(r.facets.type.every((o) => ["Publication", "Expert"].includes(o.value)), "pilihan jenis mengikuti filter lain yang aktif");
check(searchHits(all, "", "all", {}).facets.year.map((o) => o.value).join() === "2026,2025,2024", "tahun diurutkan terbaru dulu");

console.log("\n== pencarian pintar (kurikulum 4.2 hari 2, temuan audit 2en)");
// Mirrors the intern-update data seen in the audit of 16 Des.
const real = [
  ...buildLiveHits({
    offerings: ["Uji Manual Angkatan 1", "Uji Dokumen", "Uji Gratis Belajar"].map((t, i) => ({
      offeringCode: `BRL-${i}`, offeringTitle: t, courseTitle: "Uji Manual Budidaya Rumput Laut",
      description: "Pelatihan budidaya rumput laut metode long line.", languageName: "Bahasa Indonesia", year: 2026,
      enrolmentState: i === 1 ? "open" : "closed",
    })).concat([{ offeringCode: "AFR-1", offeringTitle: "Batch 1 — Bali 2026", courseTitle: "International Training on Fisheries for African Countries",
      description: "Training on fisheries management for African officials.", languageName: "English", year: 2026, enrolmentState: "upcoming" }]),
    modules: [{ id: "m-en", title: "Ministry Professional English Program - Marine & Fisheries Sector", summary: "English for policy, diplomacy and IUU reporting.", topic: "Maritime English", authorName: "trainerok", language: "en" }],
    knowledge: [
      { id: "k-reef", type: "journal", typeLabel: "Journal Article", title: "Pedoman Teknis Pemantauan Kesehatan Terumbu Karang dan Ekosistem Pesisir Berkelanjutan",
        summary: "Panduan survei terumbu karang berbasis Underwater Visual Census.", category: "Fisheries Management", author: "Dr. Hendra Wijaya", keywords: ["Terumbu Karang", "Coral Bleaching"] },
      { id: "k-rumpon", type: "video", typeLabel: "Video", title: "Teknologi Pemantauan Rumpon & Penangkapan Ikan Terukur Berbasis Satelit di WPP-NRI",
        summary: "Penerapan VMS dan manajemen rumpon berkelanjutan.", category: "Fisheries Management", keywords: ["VMS", "Rumpon"] },
      { id: "k-sasi", type: "best-practice", typeLabel: "Best Practice", title: "Integrasi Kearifan Lokal Sasi Laut dan Restorasi Ekosistem Mangrove Berbasis Masyarakat",
        summary: "Praktik terbaik pengelolaan kolaboratif ekosistem mangrove.", category: "Konservasi Ekosistem Pesisir", keywords: ["Sasi Laut", "Restorasi Mangrove"] },
    ],
    experts: [
      { id: "e-tok", slug: "trainerok", displayName: "trainerok", expertiseAreas: ["Feed Development", "Fish Processing", "Monitoring, Control and Surveillance (MCS)"] },
      { id: "e-ammar", displayName: "Ammar Barry Huwaidy A R", expertiseAreas: ["Aquaculture", "Fish Health", "Feed Development"] },
    ],
  }, { ...labels, batches: (n) => `${n} angkatan` }),
  ...buildGuideHits(GUIDE_ID, GUIDE_EN, "Panduan Layanan"),
  { id: "demo-aqua", category: "courses", kind: "Self-Paced Course", label: "Sustainable Biofloc Aquaculture for Beginners", to: "/x", source: "sample",
    keywords: ["Aquaculture"], facets: { type: "Self-Paced Course", topics: ["Aquaculture"], language: null, year: null, country: null } },
];
const ids = (q, cat = "all") => searchHits(real, q, cat, {}).hits.map((h) => h.id);
const top = (q) => ids(q)[0];

// S7: batches of one programme
const brl = real.filter((h) => h.label.startsWith("Uji Manual Budidaya Rumput Laut"));
check(brl.length === 1 && brl[0].id === "off-BRL-1" && brl[0].hint?.startsWith("3 angkatan"), `angkatan digabung jadi satu hasil, tautan ke angkatan yang dibuka (${brl.map((h) => h.id + " " + h.hint)})`);
check(top("uji dokumen") === "off-BRL-1", "judul angkatan tetap bisa dicari");
// S1: typos
check(top("budidya") === "off-BRL-1", `"budidya" -> program budidaya (${ids("budidya")})`);
check(searchHits(real, "budidya", "all", {}).correctedQuery === "budidaya", "kata yang dibetulkan dilaporkan");
check(top("terumbu karng") === "kh-k-reef", `"terumbu karng" -> pedoman terumbu karang (${ids("terumbu karng")})`);
check(ids("pengolahn ikan").includes("exp-e-tok"), `"pengolahn ikan" -> expert Fish Processing (${ids("pengolahn ikan")})`);
// S2: Indonesian <-> English
check(ids("pengolahan ikan").includes("exp-e-tok"), `"pengolahan ikan" -> trainerok (Fish Processing) (${ids("pengolahan ikan")})`);
check(ids("seaweed").includes("off-BRL-1"), `"seaweed" -> program rumput laut (${ids("seaweed")})`);
check(top("coral reef") === "kh-k-reef", `"coral reef" -> terumbu karang (${ids("coral reef")})`);
check(ids("aquaculture").includes("off-BRL-1") && ids("aquaculture").includes("exp-e-ammar"), `"aquaculture" -> budidaya dan expert Aquaculture (${ids("aquaculture")})`);
check(ids("jurnal").includes("kh-k-reef"), `"jurnal" -> Journal Article (${ids("jurnal")})`);
// S5: database records before samples
const aq = ids("aquaculture");
check(aq.indexOf("demo-aqua") === aq.length - 1, `data contoh di bawah semua data asli (${aq})`);
// S3: natural sentences, stopwords
check(top("pelatihan budidaya untuk penyuluh") === "off-BRL-1", `kalimat alami: "pelatihan budidaya untuk penyuluh" (${ids("pelatihan budidaya untuk penyuluh")})`);
// S8: Panduan Layanan
check(ids("cara daftar pelatihan").includes("guide-pendaftaran"), `"cara daftar pelatihan" -> panduan pendaftaran (${ids("cara daftar pelatihan").slice(0, 4)})`);
check(top("persyaratan") === "guide-pendaftaran", `"persyaratan" -> panduan pendaftaran (${ids("persyaratan").slice(0, 3)})`);
check(ids("sertifikat").some((id) => id.startsWith("guide-")), `"sertifikat" -> panduan (${ids("sertifikat").slice(0, 3)})`);
check(ids("certificate").some((id) => id.startsWith("guide-")), "kata kunci Inggris panduan ikut dicari");
// S4: short words are words, not pieces of words
check(ids("ai").join() === "guide-asisten", `"ai" hanya menemukan kata AI (panduan Asisten), bukan potongan kata (${ids("ai")})`);
for (const q of ["es", "di"]) check(ids(q).length === 0, `"${q}" tidak cocok di tengah kata (${ids(q).length} hasil)`);
// names and acronyms
check(top("trainerok") === "exp-e-tok" && !ids("trainerok").some((id) => id.startsWith("guide-")), `"trainerok" -> expert, bukan panduan trainer (${ids("trainerok")})`);
check(top("vms") === "kh-k-rumpon" && ids("mcs").includes("exp-e-tok") && ids("iuu").includes("mod-m-en"), "singkatan VMS, MCS, IUU");
// typing: last word still being typed
check(top("terum") === "kh-k-reef" && ids("mangr").includes("kh-k-sasi"), "kata terakhir yang belum selesai diketik cocok sebagai awalan");
check(parseQuery(real, "terum ").prefix === null, "setelah spasi kata dianggap selesai");
check(ids("pemantauan terumbu")[0] === "kh-k-reef", "dua kata: yang cocok keduanya di atas");
const fm = ids("fisheries management");
check(fm.indexOf("off-AFR-1") < fm.indexOf("kh-k-sasi") || !fm.includes("kh-k-sasi"), `"fisheries management": cocok dua kata di atas yang satu kata (${fm})`);
// Glossary words are typo targets even when the data only holds the translation
const pengolahn = searchHits(real, "pengolahn", "all", {});
check(pengolahn.correctedQuery === "pengolahan" && pengolahn.hits.some((h) => h.id === "exp-e-tok"), `"pengolahn" dibetulkan ke "pengolahan" walau data hanya berisi "Fish Processing" (${pengolahn.correctedQuery})`);
// Few full matches: the rarest word also counts, below the full matches
const sp = ids("sertifkat pelatihan");
check(sp.includes("guide-kelulusan"), `"sertifkat pelatihan" -> panduan Kelulusan dan sertifikat (${sp.slice(0, 4)})`);
const allWords = searchHits(real, "sertifkat pelatihan", "all", {}).hits.filter((h) => scoreHit(h, "sertifikat pelatihan", real) >= 100).map((h) => h.id);
check(allWords.every((id) => sp.indexOf(id) < sp.indexOf("guide-kelulusan")), "yang cocok semua kata tetap di atas yang cocok sebagian");
check(ids("pengolahan ikan").every((id) => scoreHit(real.find((h) => h.id === id), "pengolahan ikan", real) >= 100), "cukup banyak yang cocok semua kata: tidak ditambah yang cocok sebagian");

console.log("\n== parameter URL");
const f = filtersFromSearch({ type: "Policy Brief", lang: "French", year: "2025", country: " Senegal ", verified: "1", topic: "" });
check(f.type === "Policy Brief" && f.language === "French" && f.year === 2025 && f.country === "Senegal" && f.verified === true && f.topic === undefined, "dibaca dari URL");
const junk = filtersFromSearch({ year: "abc", type: "x".repeat(500), verified: "yes" });
check(junk.year === undefined && junk.type === undefined && junk.verified === false, "nilai rusak atau terlalu panjang diabaikan");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

// Unit test (no database): site search ranking and advanced filters
// (src/lib/search/search-index.ts, CATATAN_PERBAIKAN 2cs). Run: npm run test:search
import { buildLiveHits, filtersFromSearch, languageName, normalize, scoreHit, searchHits } from "../src/lib/search/search-index.ts";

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
check(searchHits(all, "mangrove xyz", "all", {}).hits.length === 0, "kata yang tidak ada di mana pun: tidak ada hasil");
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

console.log("\n== parameter URL");
const f = filtersFromSearch({ type: "Policy Brief", lang: "French", year: "2025", country: " Senegal ", verified: "1", topic: "" });
check(f.type === "Policy Brief" && f.language === "French" && f.year === 2025 && f.country === "Senegal" && f.verified === true && f.topic === undefined, "dibaca dari URL");
const junk = filtersFromSearch({ year: "abc", type: "x".repeat(500), verified: "yes" });
check(junk.year === undefined && junk.type === undefined && junk.verified === false, "nilai rusak atau terlalu panjang diabaikan");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

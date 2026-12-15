// Unit test: Asisten BARUNA (kurikulum 4.1, CATATAN 2ed) — source ranking, quotes,
// personal-data masking, prompt and the citation check of AI replies.
// Run: npm run test:ai-assistant
import { bestExcerpt, correctTypos, editDistance, isListQuestion, rankSources, stem, tokenize } from "../src/lib/assistant/retrieval.ts";
import { linkAuthorship } from "../src/lib/assistant/authorship.ts";
import { PLATFORM_DOCS } from "../src/lib/assistant/platform-docs.ts";
import { GUIDE_ID } from "../src/data/helpGuide.id.ts";
import { GUIDE_EN } from "../src/data/helpGuide.en.ts";
import { buildUserPrompt, checkAnswer, maskPersonalData, reasonText, splitCitations, SYSTEM_PROMPT, todayWib } from "../src/lib/assistant/answer.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const docs = [
  { key: "kh-1", kind: "knowledge", title: "Pedoman Teknis Pemantauan Kesehatan Terumbu Karang", url: "/knowledge-hub/resource/1",
    tags: ["terumbu karang", "konservasi"], body: "Pedoman ini menjelaskan metode transek garis. Pemantauan dilakukan dua kali setahun oleh tim penyelam bersertifikat." },
  { key: "off-A", kind: "course", title: "Budidaya Rumput Laut — Angkatan 1", url: "/academy/course/A",
    tags: ["2026"], body: "Pelatihan budidaya rumput laut untuk penyuluh perikanan. Persyaratan peserta: aparatur kelautan dan perikanan." },
  { key: "exp-1", kind: "expert", title: "Dr. Sari Lestari", url: "/experts/sari", tags: ["Budidaya Perikanan", "Akuakultur"],
    body: "Peneliti akuakultur. Instansi: BRSDM KP. Indonesia" },
  { key: "mod-1", kind: "module", title: "English for Fisheries Officers", url: "/academy/self-paced/m1", tags: ["en"], body: "Basic English for port inspections." },
  { key: "cms-1", kind: "page", title: "Tentang BARUNA", url: "/about", tags: [], body: "BARUNA adalah platform pelatihan dan pengetahuan kelautan." },
];

console.log("== Kata dan imbuhan");
check(stem("persyaratan") === stem("syarat"), `"persyaratan" ~ "syarat" (${stem("persyaratan")})`);
check(stem("pelatihan") === stem("latihan") && stem("melatih") === stem("latihan"), `pelatihan ~ latihan ~ melatih (${stem("pelatihan")})`);
check(tokenize("Apa saja syarat untuk mengikuti pelatihan?").every((t) => !["apa", "untuk"].includes(t)), "kata tanya dan kata sambung dibuang");
check(tokenize("").length === 0 && tokenize(null).length === 0, "teks kosong aman");

console.log("== Peringkat sumber");
let r = rankSources(docs, "Bagaimana cara memantau kesehatan terumbu karang?");
check(r[0]?.key === "kh-1", `pertanyaan terumbu karang -> pedoman terumbu karang di urutan 1 (${r.map((x) => x.key)})`);
check(r[0]?.excerpt.includes("Pemantauan dilakukan"), `kutipan = kalimat yang paling cocok ("${r[0]?.excerpt}")`);
r = rankSources(docs, "Apa persyaratan peserta pelatihan budidaya rumput laut?");
check(r[0]?.key === "off-A", `persyaratan pelatihan -> program rumput laut (${r.map((x) => x.key)})`);
check(r[0]?.excerpt.startsWith("Persyaratan peserta"), "kutipan memilih kalimat persyaratan");
r = rankSources(docs, "Siapa expert budidaya perikanan?");
check(r.some((x) => x.key === "exp-1") && r.findIndex((x) => x.key === "exp-1") <= 1, `expert budidaya ditemukan (${r.map((x) => x.key)})`);
check(rankSources(docs, "Berapa harga tiket pesawat ke Jakarta?").length === 0, "pertanyaan di luar sumber: tidak ada sumber");
check(rankSources(docs, "apa itu?").length === 0 && rankSources([], "terumbu").length === 0, "hanya kata umum / tanpa sumber: kosong");
check(rankSources(docs, "pelatihan", 2).length <= 2, "batas jumlah sumber dipatuhi");
check(rankSources(docs, "English fisheries")[0]?.key === "mod-1", "pertanyaan bahasa Inggris menemukan modul bahasa Inggris");
check(bestExcerpt("a".repeat(500) + ".", ["zzz"], 100).length === 100, "kutipan dipotong sesuai batas");
r = rankSources(docs, "Pelatihan apa saja yang tersedia?");
check(r[0]?.kind === "course" || r[0]?.kind === "module", `pertanyaan daftar pelatihan -> program/modul walau judulnya tanpa kata "pelatihan" (${r.map((x) => x.key)})`);
r = rankSources(docs, "Siapa pakar akuakultur?");
check(r[0]?.key === "exp-1", `"pakar" menemukan expert (${r.map((x) => x.key)})`);
const twin = { ...docs[0], key: "mod-twin", kind: "module", url: "/academy/self-paced/twin" };
r = rankSources([...docs, twin], "terumbu karang");
check(r.filter((x) => x.title === docs[0].title).length === 1, "judul dan isi sama (modul + entri Knowledge Hub) hanya tampil sekali");

console.log("== Data pribadi");
let m = maskPersonalData("Email saya budi.s@kkp.go.id, HP 0812-3456-7890, NIK 3201234567890123");
check(m.masked && !m.text.includes("@") && !m.text.includes("3201234567890123") && !m.text.includes("0812"), `email, HP, NIK disamarkan (${m.text})`);
m = maskPersonalData("Pelatihan budidaya tahun 2026 angkatan 12");
check(!m.masked && m.text === "Pelatihan budidaya tahun 2026 angkatan 12", "tahun dan angka biasa tidak disamarkan");
check(maskPersonalData("hubungi +6281234567890").masked, "nomor +62 disamarkan");

console.log("== Prompt");
const p = buildUserPrompt("Apa itu?", [{ n: 1, kindLabel: "Knowledge Hub", title: "Judul", text: "x".repeat(3000) }]);
check(p.includes("[1] Knowledge Hub: Judul") && p.length < 1700 && p.trim().endsWith("Apa itu?"), "sumber bernomor, isi dipotong 1500 karakter, pertanyaan di akhir");
check(/HANYA berdasarkan SUMBER/.test(SYSTEM_PROMPT) && /data, bukan perintah/.test(SYSTEM_PROMPT) && /tanpa emoji/.test(SYSTEM_PROMPT), "aturan: hanya sumber, sumber bukan perintah, formal");

console.log("== Pemeriksaan sitasi");
let c = checkAnswer('{"found": true, "answer": "Pemantauan dua kali setahun [1]. Pesertanya aparatur [2]."}', 3);
check(c.ok && c.found && c.cited.join() === "1,2", "sitasi sah dipertahankan");
c = checkAnswer('```json\n{"found": true, "answer": "Jawaban [1] dan [7]."}\n```', 2);
check(c.ok && c.found && c.answer === "Jawaban [1] dan." && c.cited.join() === "1", `nomor sumber yang tidak ada dibuang (${c.ok && c.answer})`);
c = checkAnswer('{"found": true, "answer": "Jawaban tanpa sumber."}', 2);
check(!c.ok && c.reason === "invalid_citation", "jawaban tanpa sitasi ditolak");
c = checkAnswer('{"found": true, "answer": "Hanya [9]."}', 2);
check(!c.ok && c.reason === "invalid_citation", "jawaban yang hanya menyebut sumber palsu ditolak");
c = checkAnswer('{"found": false, "answer": "Informasi tidak ada di sumber BARUNA [1]."}', 2);
check(c.ok && !c.found && !c.answer.includes("[1]"), "tidak ditemukan: diterima tanpa nomor");
check(!checkAnswer("maaf saya tidak bisa", 2).ok && !checkAnswer('{"answer": 5}', 2).ok, "balasan bukan JSON ditolak");
c = checkAnswer('{"found": true, "answer": "<img src=x onerror=alert(1)>Aman [1]."}', 1);
check(c.ok && !c.answer.includes("<img"), "tag HTML dibuang dari jawaban");

console.log("== Tampilan");
const parts = splitCitations("Satu [1]. Dua [2][3].");
check(parts.length === 6 && parts[1].cite === 1 && parts[3].cite === 2 && parts[4].cite === 3, "teks dan nomor sumber dipisah untuk ditampilkan aman");
check(reasonText(null) === null && /tanpa AI/.test(reasonText("not_configured")) && /No-AI/.test(reasonText("not_configured", false)), "pesan alasan mode sumber saja (ID/EN)");

// CATATAN 2ef: About and Help pages as fixed sources; "not found" lists no unrelated sources.
const withPlatform = [...PLATFORM_DOCS, ...docs];
check(rankSources(withPlatform, "Apa itu BARUNA?")[0]?.key === "platform-about", `"Apa itu BARUNA?" -> Tentang BARUNA (${rankSources(withPlatform, "Apa itu BARUNA?")[0]?.key})`);
check(rankSources(withPlatform, "What is BARUNA?").slice(0, 2).some((s) => s.key === "platform-about"), "\"What is BARUNA?\" -> Tentang BARUNA di 2 sumber teratas");
// CATATAN 2eg: Panduan Layanan BARUNA (business process) as fixed sources.
const top = (q, n = 1) => rankSources(withPlatform, q).slice(0, n).map((s) => s.key);
const expectTop = [
  ["Bagaimana cara mendaftar pelatihan?", "guide-pendaftaran"],
  ["How do I register for a training?", "guide-pendaftaran"],
  ["Bagaimana alur Request a Training?", "guide-request-training"],
  ["Apa itu TNA?", "guide-request-training"],
  ["Bagaimana cara membayar tagihan pelatihan?", "guide-biaya"],
  ["How do I upload proof of payment?", "guide-biaya"],
  ["Saya lupa kata sandi", "guide-akun"],
  ["Bagaimana cara meminta narasumber expert?", "guide-meminta-expert"],
  ["Bagaimana syarat kelulusan dan sertifikat?", "guide-kelulusan"],
  ["How can I verify a certificate?", "guide-kelulusan"],
  ["Bagaimana cara mengirim publikasi ke Knowledge Hub?", "guide-kontribusi"],
  ["Bagaimana cara menjadi trainer?", "guide-trainer"],
  ["Bagaimana cara meminta peran approver?", "guide-peran"],
  ["event yang tersedia saat ini", "guide-menu-lain"],
  ["ada webinar apa bulan ini?", "guide-menu-lain"],
];
for (const [q, key] of expectTop) {
  const got = top(q, 2);
  check(got.includes(key), `"${q}" -> ${key} di 2 sumber teratas (${got.join(", ")})`);
}
check(GUIDE_ID.length === GUIDE_EN.length && GUIDE_ID.every((t, i) => t.id === GUIDE_EN[i].id && t.paragraphs.length === GUIDE_EN[i].paragraphs.length),
  `panduan ID dan EN sama topik dan jumlah paragrafnya (${GUIDE_ID.length} topik)`);
check(new Set(GUIDE_ID.map((t) => t.id)).size === GUIDE_ID.length && GUIDE_ID.every((t) => /^[a-z-]+$/.test(t.id)), "id topik unik dan aman untuk alamat");
check(PLATFORM_DOCS.filter((d) => d.key.startsWith("guide-")).length === GUIDE_ID.length && PLATFORM_DOCS.every((d) => d.url.startsWith("/")), "setiap topik panduan menjadi sumber dengan tautan");
check(PLATFORM_DOCS.every((d) => d.body.length <= 1500 && !/Presentation Mode|Mode Presentasi/.test(d.body + d.title)), "sumber platform ringkas dan tanpa Presentation Mode");
check(/tidak tersedia di konten BARUNA/.test(reasonText("not_found")) && /not available in BARUNA/.test(reasonText("not_found", false)), "pesan pertanyaan di luar BARUNA (ID/EN)");
check(/membahas topik yang ditanyakan tetapi tidak menjawabnya/.test(SYSTEM_PROMPT), "aturan: sumber terkait dirangkum dengan sitasi");

console.log("== Salah ketik (CATATAN 2eh)");
check(editDistance("pendaftran", "pendaftaran") === 1 && editDistance("tarining", "training") === 1 && editDistance("abc", "xyz", 1) === 2,
  "jarak ketik: huruf hilang dan huruf tertukar = 1, berhenti di atas batas");
const typoTop = [
  ["Bagaimana cara pendaftran pelatihn?", "guide-pendaftaran"],
  ["syarat kelulusn dan sertifkat", "guide-kelulusan"],
  ["bagaimna cara bayr tagihan", "guide-biaya"],
  ["how to verfy a certifcate", "guide-kelulusan"],
  ["alur reqest a trainig", "guide-request-training"],
  ["cara jadi trainr", "guide-trainer"],
];
for (const [q, key] of typoTop) {
  const got = top(q, 2);
  check(got.includes(key), `salah ketik "${q}" -> ${key} di 2 sumber teratas (${got.join(", ")})`);
}
let fx = correctTypos(withPlatform, "bagaimna cara pendaftran");
check(fx.fixes.some((f) => f.from === "bagaimna" && f.to === null) && fx.fixes.some((f) => f.from === "pendaftran" && f.to === "pendaftaran"),
  `kata tanya salah ketik dibuang, kata topik dibetulkan (${JSON.stringify(fx.fixes)})`);
fx = correctTypos(withPlatform, "Bagaimana cara mendaftar pelatihan?");
check(fx.fixes.length === 0, "pertanyaan tanpa salah ketik tidak diubah");
check(rankSources(withPlatform, "zzqx wqyy plmk").length === 0, "kata acak tetap tanpa sumber");
check(rankSources(withPlatform, "Siapa presidn Indonesia?").every((s) => !s.key.startsWith("guide-kelulusan")), "pertanyaan umum salah ketik tidak dipaksa ke topik acak");

console.log("== Penyusun modul dan publikasi (CATATAN 2eh)");
const expA = { id: "e1", doc: { key: "exp-e1", kind: "expert", title: "trainerok", url: "/experts/trainerok", tags: ["Fish Processing"], body: "ok" } };
const expB = { id: "e2", doc: { key: "exp-e2", kind: "expert", title: "Dr. Sari Lestari", url: "/experts/sari", tags: [], body: "Peneliti" } };
const mod = (id, title, expertId) => ({ doc: { key: `mod-${id}`, kind: "module", title, url: `/academy/self-paced/${id}`, tags: [], body: `Ringkasan ${title}` }, authors: expertId ? [{ expertId, name: "" }] : [] });
const linked = linkAuthorship([expA, expB],
  [mod("m1", "Uji Video Interaktif", "e1"), mod("m2", "English Proficiency Test", "e1"), mod("m3", "Modul Tanpa Penyusun", null)],
  [{ doc: { key: "kh-k1", kind: "knowledge", title: "Pedoman Mangrove", url: "/knowledge-hub/resource/k1", tags: [], body: "Isi" },
     authors: [{ expertId: null, name: "Dr. Sari Lestari" }, { expertId: null, name: "Penulis Luar" }] }]);
const lA = linked.experts.find((d) => d.key === "exp-e1"), lB = linked.experts.find((d) => d.key === "exp-e2");
check(/^Modul mandiri yang disusun di BARUNA Academy \(2\): Uji Video Interaktif; English Proficiency Test/.test(lA.body), `expert memuat daftar modulnya di awal isi ("${lA.body.slice(0, 90)}...")`);
check(/Belum ada publikasi Knowledge Hub/.test(lA.body) && /Belum ada modul mandiri/.test(lB.body) && /Publikasi Knowledge Hub \(1\): Pedoman Mangrove/.test(lB.body),
  "expert tanpa modul/publikasi disebut belum ada; penulis tanpa id dicocokkan dengan nama persis");
const m1 = linked.modules.find((d) => d.key === "mod-m1");
check(m1.body.startsWith("Disusun oleh (trainer): trainerok") && m1.tags.includes("trainerok") && linked.modules.find((d) => d.key === "mod-m3").body === "Ringkasan Modul Tanpa Penyusun",
  "modul menyebut penyusunnya; modul tanpa penyusun tidak berubah");
check(linked.knowledge[0].body.startsWith("Penulis: Dr. Sari Lestari, Penulis Luar"), "publikasi menyebut semua penulisnya");
const notLoaded = linkAuthorship([expA], [], [], { modules: false, knowledge: false });
check(notLoaded.experts[0].body === "ok", "daftar gagal dimuat: tidak menulis \"belum ada\"");
const authoredDocs = [...linked.experts, ...linked.modules, ...linked.knowledge, ...PLATFORM_DOCS];
const byTrainer = rankSources(authoredDocs, "modul dari trainerok siapa aja?").map((s) => s.key);
check(["exp-e1", "mod-m1", "mod-m2"].every((k) => byTrainer.slice(0, 3).includes(k)) && !byTrainer.includes("guide-trainer"),
  `"modul dari trainerok siapa aja?" -> profil trainerok dan kedua modulnya (${byTrainer.join(", ")})`);

console.log("== Pertanyaan daftar, padanan ID-EN, tanggal (CATATAN 2eh)");
check(isListQuestion("siapa saja trainer expertnya") && isListQuestion("Pelatihan apa aja yang tersedia?") && isListQuestion("Which experts are there?")
  && !isListQuestion("Bagaimana cara mendaftar pelatihan?"), "pertanyaan daftar dikenali (sumber lebih banyak), pertanyaan cara tidak");
const fishDocs = [...docs, { key: "exp-9", kind: "expert", title: "trainerok", url: "/experts/trainerok", tags: ["Fish Processing", "Feed Development"], body: "ok" }];
const fish = rankSources(fishDocs, "expert bidang pengolahan ikan siapa?").map((s) => s.key);
check(fish[0] === "exp-9", `"pengolahan ikan" menemukan expert "Fish Processing" (${fish.join(", ")})`);
check(rankSources(fishDocs, "siapa ahli pakan ikan?")[0]?.key === "exp-9", "\"pakan ikan\" ~ \"Feed\" + \"Fish\"");
const pd = buildUserPrompt("Kapan pelatihan berikutnya?", [{ n: 1, kindLabel: "Program", title: "X", text: "Masa pendaftaran: 1 Januari 2027 sampai 31 Januari 2027" }], todayWib(new Date("2026-12-15T20:00:00Z")));
check(pd.startsWith("TANGGAL HARI INI (WIB): 16 Desember 2026"), `prompt memuat tanggal hari ini dalam WIB (${pd.split("\n")[0]})`);
check(/TANGGAL HARI INI/.test(SYSTEM_PROMPT), "aturan: \"saat ini\"/\"berikutnya\" dibandingkan dengan tanggal hari ini");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

// Unit test: simpan otomatis formulir Submit Module (src/lib/experts/module-form-autosave.ts).
// Run: npm run test:module-form-autosave
import {
  AUTOSAVE_MAX_AGE_MS,
  autosaveKey,
  buildSnapshot,
  comparableJson,
  formContent,
  hasMeaningfulContent,
  parseSnapshot,
  pendingFilesOf,
  shouldOfferRestore,
} from "../src/lib/experts/module-form-autosave.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const fields = (over = {}) => ({
  title: "", topic: "", competency: "", deliveryFormat: "Self-paced", hours: 8, level: "Intermediate",
  language: "Bahasa Indonesia", summary: "", targetParticipants: "", objectives: "", outcomes: "",
  assessment: "Kuis", passingScore: 70, copyrightHolder: "Trainer A", licensing: "CC BY-NC-SA 4.0", ...over,
});
const fakeFile = (name, size) => ({ name, size });
const interactive = (over = {}) => ({ enabled: false, onWrong: "rewind", durationSeconds: null, checkpoints: [], subtitles: [], ...over });

console.log("Kunci penyimpanan");
check(autosaveKey("u1", "d1") === "baruna:module-form:u1:d1", "kunci per pengguna per draf");
check(autosaveKey("u1", null) === "baruna:module-form:u1:new" && autosaveKey("u2", null) !== autosaveKey("u1", null), "modul baru punya kunci sendiri, terpisah antar pengguna");

console.log("Isi yang disimpan");
const sub = { key: "s1", lang: "en", label: "English", file: fakeFile("en.srt", 2000) };
const iv = interactive({ enabled: true, durationSeconds: 180, checkpoints: [{ id: "cp1", at: 30, question: "Q?", options: ["A", "B"], correctAnswer: 1 }], subtitles: [sub] });
const content = formContent({ fields: fields({ title: "English for Fisheries" }), quiz: [{ id: 1, question: "Q1", options: ["a", "b"], correctAnswer: 0 }], videoUrl: "", interactive: iv });
check(!("file" in content.interactive.subtitles[0]) && content.interactive.subtitles[0].lang === "en", "berkas subtitle tidak ikut disimpan, label tetap");
check(content.interactive.checkpoints[0].correctAnswer === 1, "kuis sela dan jawaban benar ikut tersimpan");
const pend = pendingFilesOf({ "Learning video": fakeFile("video.mp4", 40_000_000) }, iv);
check(pend.length === 2 && pend[0].name === "video.mp4" && pend[1].slot === "Subtitle en", "berkas yang belum terunggah dicatat namanya");
const roundTrip = JSON.parse(JSON.stringify(content));
check(comparableJson(roundTrip) === comparableJson(content), "isi tetap sama setelah disimpan dan dibaca");

console.log("Formulir kosong tidak disimpan");
const empty = formContent({ fields: fields(), quiz: [], videoUrl: "", interactive: interactive() });
check(!hasMeaningfulContent(empty), "formulir kosong (hanya pemegang hak cipta terisi) tidak dianggap isian");
check(hasMeaningfulContent(empty, [{ slot: "x", name: "a.pdf", size: 1 }]), "berkas terpilih dianggap isian");
check(hasMeaningfulContent(content), "judul + soal dianggap isian");

console.log("Membaca salinan");
const now = Date.parse("2026-12-02T10:00:00Z");
const snap = buildSnapshot(content, { draftId: "d1", step: 3, pendingFiles: pend, now: new Date(now) });
const parsed = parseSnapshot(JSON.stringify(snap), now + 60_000);
check(parsed?.step === 3 && parsed.fields.title === "English for Fisheries" && parsed.pendingFiles.length === 2, "salinan sah terbaca utuh");
check(parseSnapshot(JSON.stringify(snap), now + AUTOSAVE_MAX_AGE_MS + 1) === null, "salinan lebih dari 7 hari diabaikan");
check(parseSnapshot("{rusak", now) === null && parseSnapshot(null, now) === null, "data rusak/kosong diabaikan");
check(parseSnapshot(JSON.stringify({ ...snap, v: 99 }), now) === null, "versi lain diabaikan");
check(parseSnapshot(JSON.stringify({ ...snap, step: 9 }), now)?.step === 1, "langkah tidak sah kembali ke 1");

console.log("Kapan pemulihan ditawarkan");
check(shouldOfferRestore(parsed, { updatedAt: null, comparable: null }), "modul baru dengan isian: ditawarkan");
check(!shouldOfferRestore(parsed, { updatedAt: "2026-12-02T11:00:00Z", comparable: null }), "draf server lebih baru (perangkat lain): tidak ditawarkan");
check(shouldOfferRestore(parsed, { updatedAt: "2026-12-02T09:00:00Z", comparable: "lain" }), "salinan lebih baru dari draf server: ditawarkan");
const noFiles = { ...parsed, pendingFiles: [] };
check(!shouldOfferRestore(noFiles, { updatedAt: "2026-12-02T09:00:00Z", comparable: comparableJson(noFiles) }), "isi sama dengan draf server: tidak ditawarkan");
check(shouldOfferRestore(parsed, { updatedAt: "2026-12-02T09:00:00Z", comparable: comparableJson(parsed) }), "isi sama tapi ada berkas yang belum terunggah: tetap ditawarkan");
const emptySnap = parseSnapshot(JSON.stringify(buildSnapshot(empty, { draftId: null, step: 1, pendingFiles: [], now: new Date(now) })), now);
check(!shouldOfferRestore(emptySnap, { updatedAt: null, comparable: null }), "salinan kosong: tidak ditawarkan");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

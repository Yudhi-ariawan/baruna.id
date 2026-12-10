// Unit test: aturan video interaktif (src/lib/learning/interactive-video.ts) tanpa
// server. Run: npm run test:interactive-video
import {
  CHECKPOINT_MIN_GAP_SECONDS,
  VIDEO_ERROR_TEXT,
  clampSeek,
  formatClock,
  isReloadVideoError,
  nextGate,
  normalizeCheckpoints,
  toCheckpointDraft,
  parseClock,
  reachedGate,
  seekLimit,
  srtToVtt,
  subtitleToVtt,
  toFriendlyVideoError,
  videoCheckpointErrors,
  videoInteractivePayloadError,
  watchedPercent,
  youtubeIdFromKey,
  youtubeVideoKey,
} from "../src/lib/learning/interactive-video.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

console.log("Format waktu");
check(formatClock(75) === "1:15", "75 detik = 1:15");
check(formatClock(3725) === "1:02:05", "3725 detik = 1:02:05");
check(formatClock(-3) === "0:00" && formatClock(NaN) === "0:00", "nilai tidak sah = 0:00");
check(parseClock("2:30") === 150, "2:30 = 150");
check(parseClock("01:02:05") === 3725, "01:02:05 = 3725");
check(parseClock("90") === 90, "90 = 90 detik");
check(parseClock("1:75") === null && parseClock("abc") === null && parseClock("") === null, "isian salah = null");

console.log("Validasi titik kuis");
// cp(id, at, ubahan-soal-pertama, soal-tambahan[]) dalam bentuk baru (beberapa soal per titik).
const q = (id, extra = {}) => ({ id, question: "Apa arti 'vessel'?", options: ["Kapal", "Pelabuhan", "Jaring"], correctAnswer: 0, ...extra });
const cp = (id, at, extra = {}, more = []) => ({ id, at, questions: [q("q1", extra), ...more] });
check(Object.keys(videoCheckpointErrors([cp("a", 30), cp("b", 90)], 120)).length === 0, "dua titik sah tanpa kesalahan");
check(Boolean(videoCheckpointErrors([cp("a", 30), cp("b", 30 + CHECKPOINT_MIN_GAP_SECONDS - 1)], 120)["vcp-b-at"]), "jarak < 15 detik ditolak");
check(Boolean(videoCheckpointErrors([cp("a", 119.5)], 120)["vcp-a-at"]), "titik di akhir video ditolak");
check(Boolean(videoCheckpointErrors([cp("a", 0)], 120)["vcp-a-at"]), "menit kosong ditolak");
check(Boolean(videoCheckpointErrors([cp("a", 30, { options: ["Kapal", "kapal"] })], 120)["vcp-a-q0-options"]), "pilihan kembar ditolak");
check(Boolean(videoCheckpointErrors([cp("a", 30, { options: ["Kapal"] })], 120)["vcp-a-q0-options"]), "pilihan < 2 ditolak");
check(Boolean(videoCheckpointErrors([cp("a", 30, { correctAnswer: -1 })], 120)["vcp-a-q0-correct"]), "tanpa jawaban benar ditolak");
check(Boolean(videoCheckpointErrors([cp("a", 30, { question: "x" })], 120)["vcp-a-q0-question"]), "pertanyaan terlalu pendek ditolak");
check(Boolean(videoCheckpointErrors([cp("a", 30)], null)["vcp-general"]), "durasi belum terbaca ditolak");

console.log("Beberapa soal per titik");
const five = cp("a", 30, {}, [2, 3, 4, 5].map((n) => q(`q${n}`, { question: `Soal nomor ${n}?`, correctAnswer: n % 3 })));
check(five.questions.length === 5 && Object.keys(videoCheckpointErrors([five], 120)).length === 0, "titik dengan 5 soal sah");
const bad = cp("a", 30, {}, [q("q2", { correctAnswer: -1 })]);
check(Boolean(videoCheckpointErrors([bad], 120)["vcp-a-q1-correct"]) && !videoCheckpointErrors([bad], 120)["vcp-a-q0-correct"], "kesalahan ditunjuk per soal (soal ke-2 tanpa jawaban benar)");
check(Boolean(videoCheckpointErrors([{ id: "a", at: 30, questions: [] }], 120)["vcp-a-questions"]), "titik tanpa soal ditolak");
const eleven = cp("a", 30, {}, Array.from({ length: 10 }, (_, i) => q(`x${i}`, { question: `Soal tambahan ${i}?` })));
check(Boolean(videoCheckpointErrors([eleven], 120)["vcp-a-questions"]), "lebih dari 10 soal di satu titik ditolak");
const legacy = toCheckpointDraft({ id: "old", at: 45, question: "Lama?", options: ["Ya", "Tidak"], correctAnswer: 1 });
check(legacy.questions.length === 1 && legacy.questions[0].question === "Lama?" && legacy.questions[0].correctAnswer === 1 && legacy.at === 45, "bentuk lama (1 soal langsung di titik, 2 Des) dibaca sebagai 1 soal");
const norm = normalizeCheckpoints([cp("b", 90.04, { question: "  Q2  ", options: [" A ", "B"] }), cp("a", 30)]);
check(norm[0].id === "a" && norm[1].questions[0].question === "Q2" && norm[1].questions[0].options[0] === "A" && norm[1].at === 90, "normalisasi: urut, rapi, dibulatkan");

console.log("Subtitle");
const srt = String.fromCharCode(0xfeff) + "1\r\n00:00:01,000 --> 00:00:04,500\r\nHello sailors\r\n\r\n2\r\n00:00:05,000 --> 00:00:07,000\r\nWelcome";
const vtt = srtToVtt(srt);
check(vtt.startsWith("WEBVTT\n\n") && vtt.includes("00:00:01.000 --> 00:00:04.500") && !vtt.includes("\r"), ".srt diubah ke WebVTT");
check("vtt" in subtitleToVtt("en.srt", srt), "subtitleToVtt menerima .srt sah");
check("error" in subtitleToVtt("en.srt", "bukan subtitle"), ".srt tanpa baris waktu ditolak");
check("vtt" in subtitleToVtt("en.vtt", "WEBVTT\n\n00:01.000 --> 00:02.000\nHi"), ".vtt sah diterima");
check("error" in subtitleToVtt("en.vtt", "00:01.000 --> 00:02.000"), ".vtt tanpa WEBVTT ditolak");
check("error" in subtitleToVtt("en.txt", "WEBVTT"), "format lain ditolak");

console.log("Perilaku pemutar");
const state = { enabled: true, checkpoints: [{ id: "b", at: 90, passed: false }, { id: "a", at: 30, passed: true }] };
check(nextGate(state)?.id === "b", "titik berikutnya = yang belum lulus paling awal");
check(nextGate({ enabled: true, checkpoints: [{ id: "a", at: 30, passed: true }] }) === null, "semua lulus = tanpa gerbang");
check(reachedGate(89.8, { at: 90 }) && !reachedGate(89, { at: 90 }), "berhenti 0,25 detik sebelum titik");
check(seekLimit(40, 55, { at: 90 }) === 55 && seekLimit(40, 120, { at: 90 }) === 90, "batas geser = terjauh, tidak melewati titik kuis");
check(clampSeek(200, 55) === 55 && clampSeek(10, 55) === 10 && clampSeek(-5, 55) === 0, "geser maju dibatasi, mundur bebas");
check(watchedPercent(60, 120) === 50 && watchedPercent(5, 0) === 0, "persentase tontonan");

console.log("Pemeriksaan payload di server");
const base = (vi, cps, extra = {}) => ({ metadata: { attached_resources: [{ type: "Learning video", path: "users/u1/modules/d/v.mp4" }], video_interactive: vi, video_checkpoints: cps, ...extra } });
const vi = { video_path: "users/u1/modules/d/v.mp4", duration_seconds: 120, on_wrong: "rewind", subtitles: [] };
check(videoInteractivePayloadError(base(vi, [cp("a", 30)]), true) === null, "payload sah diterima");
check(videoInteractivePayloadError({ metadata: {} }, true) === null, "modul tanpa video interaktif tidak diperiksa");
check(/berkas yang diunggah/.test(videoInteractivePayloadError(base({ ...vi, video_path: "https://youtu.be/x" }, []), true) ?? ""), "tautan web mentah ditolak (YouTube harus berbentuk youtube:<id>)");

console.log("Video interaktif YouTube (CATATAN 2dt)");
const yt = { ...vi, video_path: youtubeVideoKey("dQw4w9WgXcQ") };
check(youtubeIdFromKey("youtube:dQw4w9WgXcQ") === "dQw4w9WgXcQ" && youtubeIdFromKey("users/u1/v.mp4") === null && youtubeIdFromKey("youtube:pendek") === null, "kunci youtube:<id 11 karakter> dikenali, bentuk lain tidak");
check(videoInteractivePayloadError({ metadata: { video_interactive: yt, video_checkpoints: [cp("a", 30)] } }, true) === null, "YouTube tanpa lampiran berkas diterima");
check(/subtitle bawaan YouTube/.test(videoInteractivePayloadError({ metadata: { video_interactive: { ...yt, subtitles: [{ lang: "en", label: "English", path: "users/u1/s.vtt" }] } } }, true) ?? ""), "YouTube dengan subtitle unggahan ditolak");
check(/berkas yang diunggah/.test(videoInteractivePayloadError({ metadata: { video_interactive: { ...yt, video_path: "youtube:../../etc" } } }, true) ?? ""), "kunci youtube: yang tidak sah ditolak");
check(/Durasi/.test(videoInteractivePayloadError({ metadata: { video_interactive: { ...yt, duration_seconds: null } } }, true) ?? ""), "YouTube tanpa durasi ditolak saat dikirim");
check(/daftar lampiran/.test(videoInteractivePayloadError(base({ ...vi, video_path: "users/u1/lain.mp4" }, []), true) ?? ""), "video di luar lampiran ditolak");
check(videoInteractivePayloadError(base({ ...vi, duration_seconds: null }, [cp("a", 30, { question: "" })]), false) === null, "draf boleh belum lengkap");
check(/Durasi/.test(videoInteractivePayloadError(base({ ...vi, duration_seconds: null }, []), true) ?? ""), "kiriman tanpa durasi ditolak");
check(/Kuis sela video/.test(videoInteractivePayloadError(base(vi, [cp("a", 30, { correctAnswer: 7 })]), true) ?? ""), "kiriman dengan titik tidak sah ditolak");
check(/Kode bahasa/.test(videoInteractivePayloadError(base({ ...vi, subtitles: [{ lang: "English", label: "English", path: "users/u1/s.vtt" }] }, []), true) ?? ""), "kode bahasa subtitle diperiksa");
check(/Kuis sela video membutuhkan/.test(videoInteractivePayloadError({ metadata: { video_checkpoints: [cp("a", 30)] } }, true) ?? ""), "kuis sela tanpa video ditolak");

console.log("Pesan kesalahan");
check(toFriendlyVideoError("ERROR: video_changed") === VIDEO_ERROR_TEXT.changed && isReloadVideoError(VIDEO_ERROR_TEXT.changed), "video diganti = muat ulang");
check(toFriendlyVideoError("Could not find the function public.module_video_session") === VIDEO_ERROR_TEXT.migration, "migrasi belum dijalankan dikenali");
check(toFriendlyVideoError("stale_question") === VIDEO_ERROR_TEXT.stale && !isReloadVideoError(VIDEO_ERROR_TEXT.stale), "soal kedaluwarsa tidak memaksa muat ulang");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

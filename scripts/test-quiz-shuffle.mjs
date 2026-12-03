// Unit test: kuis akhir modul diacak per peserta (src/lib/learning/quiz-shuffle.ts) dan
// parser Tempel Cepat (src/lib/experts/quiz-bulk-parse.ts). Run: npm run test:quiz-shuffle
import {
  QUIZ_ORDER_VERSION,
  applyQuizOrder,
  identityOrder,
  quizOrderFor,
  toDisplayChoice,
  toOriginalChoice,
} from "../src/lib/learning/quiz-shuffle.ts";
import { parseBulkQuiz } from "../src/lib/experts/quiz-bulk-parse.ts";
import { videoCheckpointErrors } from "../src/lib/learning/interactive-video.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const isPerm = (p, n) => p.length === n && [...p].sort((a, b) => a - b).every((v, i) => v === i);

// 10 soal, 4 pilihan; kunci asli seperti contoh uji manual (1 B · 2 C · 3 A · ...).
const KEYS = [1, 2, 0, 2, 1, 0, 2, 1, 2, 3];
const quiz = KEYS.map((k, i) => ({ id: i + 1, question: `Soal ${i + 1}`, options: ["A", "B", "C", "D"].map((l) => `${i + 1}${l}`) }));
const counts = quiz.map((q) => q.options.length);
const MOD = "be4c15cd-ad3f-4383-aaad-d14a136a1cd2";
const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";

console.log("Urutan per peserta");
const o1 = quizOrderFor(U1, MOD, counts);
check(isPerm(o1.questions, 10) && o1.options.every((p) => isPerm(p, 4)), "urutan soal dan pilihan adalah permutasi lengkap (tidak ada soal/pilihan hilang atau dobel)");
check(JSON.stringify(quizOrderFor(U1, MOD, counts)) === JSON.stringify(o1), "peserta yang sama selalu mendapat urutan yang sama (muat ulang, perangkat lain, ulang kuis)");
const o2 = quizOrderFor(U2, MOD, counts);
check(JSON.stringify(o2) !== JSON.stringify(o1), "peserta lain mendapat urutan berbeda");
check(JSON.stringify(quizOrderFor(U1, "aaaaaaaa-0000-0000-0000-000000000000", counts)) !== JSON.stringify(o1), "modul lain mendapat urutan berbeda");
check(o1.questions.join() !== "0,1,2,3,4,5,6,7,8,9", "urutan soal benar-benar teracak (bukan urutan asli)");
// Sebaran: dari 200 peserta, posisi pertama ditempati soal yang berbeda-beda.
const firsts = new Set(Array.from({ length: 200 }, (_, i) => quizOrderFor(`user-${i}`, MOD, counts).questions[0]));
check(firsts.size === 10, `200 peserta: soal pertama tersebar ke ${firsts.size}/10 soal`);
const shown = applyQuizOrder(quiz, o1);
check(shown.length === 10 && shown.every((q, i) => q.id === quiz[o1.questions[i]].id && q.options.every((t, j) => t === quiz[o1.questions[i]].options[o1.options[i][j]])), "soal tampil = soal asli dengan pilihan teracak");

console.log("Penilaian di server memakai urutan yang sama");
const grade = (userId, answers, version) => {
  const order = version ? quizOrderFor(userId, MOD, counts) : identityOrder(counts);
  return order.questions.map((orig, i) => ({
    correct: toOriginalChoice(order, i, answers[i]) === KEYS[orig],
    correctAnswer: toDisplayChoice(order, i, KEYS[orig]),
  }));
};
// Peserta menjawab benar semua menurut urutan yang ia lihat.
const perfect = o1.questions.map((orig, i) => o1.options[i].indexOf(KEYS[orig]));
const r1 = grade(U1, perfect, QUIZ_ORDER_VERSION);
check(r1.every((r) => r.correct), "jawaban benar menurut tampilan peserta dinilai 10/10");
check(r1.every((r, i) => shown[i].options[r.correctAnswer] === quiz[o1.questions[i]].options[KEYS[o1.questions[i]]]), "kunci yang ditampilkan setelah lulus menunjuk pilihan yang benar di tampilan peserta");
const copied = grade(U2, perfect, QUIZ_ORDER_VERSION).filter((r) => r.correct).length;
check(copied < 7, `menyalin jawaban peserta lain tidak lulus (${copied}/10 benar)`);
const six = perfect.map((a, i) => (i < 6 ? a : (a + 1) % 4));
check(grade(U1, six, QUIZ_ORDER_VERSION).filter((r) => r.correct).length === 6, "6 benar dinilai 6 (di bawah batas 70)");
check(grade(U1, [5, ...perfect.slice(1)], QUIZ_ORDER_VERSION)[0].correct === false, "pilihan di luar jangkauan dinilai salah");
check(grade(U1, KEYS, undefined).every((r) => r.correct), "tab lama tanpa versi urutan tetap dinilai dengan urutan asli");

console.log("Tempel Cepat dari Naskah");
const text = `1. What is the front part of a ship called?
A. Stern
B. Bow
C. Hull
D. Deck
Kunci: B
Pembahasan: Kunci adalah Bow karena bagian depan kapal.

2. What does "aquaculture" mean?
A. Fish and seaweed farming
B. Deep-sea diving
Kunci jawaban: A

3) The right side of a ship is called the ...
a) Port
b) Galley
c) Starboard
d) Anchor
Answer: C. Starboard
Explanation: The answer is starboard.

Soal 4: Kunci adalah kata dalam soal, bukan kunci jawaban
A. Satu
B. Dua
C. Tiga
D. Empat
Jawaban: D`;
const parsed = parseBulkQuiz(text);
check(parsed.length === 4, `4 soal terbaca (${parsed.length})`);
check(parsed[0].correctAnswer === 1 && parsed[0].explanation.startsWith("Kunci adalah Bow"), "pembahasan berisi kata 'Kunci adalah' tidak mengubah kunci (bug lama: menjadi A)");
check(parsed[1].correctAnswer === 0 && parsed[1].options.length === 4 && parsed[1].options[2] === "-", "'Kunci jawaban: A' terbaca; soal 2 pilihan dilengkapi sampai 4");
check(parsed[2].correctAnswer === 2 && parsed[2].explanation === "The answer is starboard.", "'Answer: C. Starboard' terbaca, pembahasan berisi 'answer' tidak mengganggu");
check(parsed[3].question.startsWith("Kunci adalah kata") && parsed[3].correctAnswer === 3, "soal yang memuat kata 'Kunci' tetap soal, kuncinya D");
check(parseBulkQuiz("teks bebas tanpa nomor").length === 0, "teks tanpa penomoran tidak menghasilkan soal");

console.log("Tempel Cepat untuk titik kuis sela");
const five = [1, 2, 3, 4, 5].map((n) => `${n}. Soal kuis sela nomor ${n}?
A. Pilihan satu ${n}
B. Pilihan dua ${n}
${n === 3 ? "" : `C. Pilihan tiga ${n}
D. Pilihan empat ${n}
`}Kunci: ${"ABBAB"[n - 1]}`).join("\n\n");
const cpQs = parseBulkQuiz(five, { padOptionsTo: 0 });
check(cpQs.length === 5 && cpQs[2].options.length === 2 && !cpQs.some((q) => q.options.includes("-")), "5 soal terbaca; soal 2 pilihan tidak ditambah \"-\"");
check(parseBulkQuiz(five)[2].options.length === 4 && parseBulkQuiz(five)[2].options[3] === "-", "kuis akhir (langkah 2) tetap melengkapi sampai 4 pilihan");
const asCheckpoint = { id: "cp", at: 30, questions: cpQs.map((q, i) => ({ id: `q${i}`, question: q.question, options: q.options, correctAnswer: q.correctAnswer })) };
check(Object.keys(videoCheckpointErrors([asCheckpoint], 180)).length === 0, "hasil tempel langsung lolos validasi kuis sela (5 soal di satu titik)");
check(asCheckpoint.questions.map((q) => q.correctAnswer).join("") === "01101", "kunci tiap soal sesuai baris Kunci");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

// Tempel Cepat dari Naskah (ModuleQuizBuilder): teks soal bernomor -> soal kuis modul.
//   1. Pertanyaan            (atau "1) ..." / "Soal 1: ...")
//   A. Pilihan  ... D. Pilihan (atau "a) ..." / "(a) ...")
//   Kunci: B                 (Kunci / Kunci jawaban / Jawaban / Answer / Key, di awal baris)
//   Pembahasan: ...          (opsional)
// Baris pembahasan dibaca lebih dulu, dan huruf kunci harus berdiri sendiri, agar
// "Pembahasan: Kunci adalah ..." atau "Kunci adalah ..." tidak mengubah kunci jawaban
// (bug lama, ditemukan 3 Des 2026). Tanpa impor (diuji langsung dengan Node).

export type ParsedBulkQuestion = {
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
};

const QUESTION = /^(?:(?:\d+[.)])|soal\s*\d+[:.]?)\s*(.+)/i;
const OPTION = /^(?:([A-Da-d])[.)]|\(([A-Da-d])\))\s*(.+)/;
const EXPLANATION = /^(?:pembahasan|penjelasan|explanation)\s*[:\-=]?\s*(.+)/i;
const KEY = /^(?:kunci(?:\s+jawaban)?|jawaban(?:\s+benar)?|answer(?:\s+key)?|key)\s*[:\-=]?\s*\(?([A-Da-d])\)?(?![A-Za-z])/i;

/**
 * padOptionsTo: kuis akhir (langkah 2) melengkapi pilihan sampai 4 dengan "-";
 * kuis sela video memakai 0 (tanpa pengisian), karena pilihannya tidak boleh kosong/kembar.
 */
export function parseBulkQuiz(text: string, { padOptionsTo = 4 }: { padOptionsTo?: number } = {}): ParsedBulkQuestion[] {
  const parsed: ParsedBulkQuestion[] = [];
  let current: ParsedBulkQuestion | null = null;
  const flush = () => {
    if (current && current.question && current.options.length >= 2) {
      while (current.options.length < padOptionsTo) current.options.push("-");
      parsed.push(current);
    }
  };
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const q = QUESTION.exec(line);
    if (q) {
      flush();
      current = { question: q[1].trim(), options: [], correctAnswer: 0, explanation: "" };
      continue;
    }
    if (!current) continue;
    const opt = OPTION.exec(line);
    if (opt) {
      current.options.push(opt[3].trim());
      continue;
    }
    const exp = EXPLANATION.exec(line);
    if (exp) {
      current.explanation = exp[1].trim();
      continue;
    }
    const key = KEY.exec(line);
    if (key) {
      const idx = key[1].toUpperCase().charCodeAt(0) - 65;
      if (idx >= 0 && idx <= 3) current.correctAnswer = idx;
      continue;
    }
    // A line before the options continues the question text.
    if (current.options.length === 0) current.question += ` ${line}`;
  }
  flush();
  return parsed;
}

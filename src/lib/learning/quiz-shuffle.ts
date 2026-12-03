// ============================================================================
// Pengacakan kuis akhir modul per peserta (permintaan pemilik proyek, 3 Des 2026).
// ----------------------------------------------------------------------------
// Urutan soal dan urutan pilihan dihitung dari id peserta + id modul, jadi:
//   * peserta berbeda melihat urutan berbeda (jawaban tidak bisa dibagikan sebagai
//     "soal 3 = C");
//   * satu peserta selalu melihat urutan yang sama (muat ulang, perangkat lain,
//     mengulang kuis), sehingga server bisa menilai tanpa menyimpan apa pun.
// Server menghitung urutan yang sama saat menilai; browser tidak pernah memberi tahu
// urutannya. Tanpa impor (diuji langsung dengan Node).
// ============================================================================

/** Versi urutan; klien lama (tanpa versi) dinilai dengan urutan asli. */
export const QUIZ_ORDER_VERSION = "u1" as const;

export type QuizOrder = {
  /** Posisi tampil i -> indeks soal asli. */
  questions: number[];
  /** options[i][j]: pilihan tampil j pada soal tampil i -> indeks pilihan asli. */
  options: number[][];
};

/** Hash string 53-bit (cyrb53), lalu PRNG mulberry32: deterministik, cukup acak. */
function seedOf(text: string): number {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function permutation(n: number, next: () => number): number[] {
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return p;
}

/** Urutan untuk peserta ini; optionCounts = jumlah pilihan tiap soal (urutan asli). */
export function quizOrderFor(userId: string, moduleId: string, optionCounts: number[]): QuizOrder {
  const next = rng(seedOf(`${userId}:${moduleId}:final-quiz:${QUIZ_ORDER_VERSION}`));
  const questions = permutation(optionCounts.length, next);
  const options = questions.map((orig) => permutation(Math.max(0, optionCounts[orig] ?? 0), next));
  return { questions, options };
}

/** Urutan asli (untuk klien lama yang belum mengirim versi urutan). */
export function identityOrder(optionCounts: number[]): QuizOrder {
  return {
    questions: optionCounts.map((_, i) => i),
    options: optionCounts.map((n) => Array.from({ length: Math.max(0, n) }, (_, i) => i)),
  };
}

/** Soal dalam urutan tampil, dengan pilihan dalam urutan tampil. */
export function applyQuizOrder<T extends { options: string[] }>(questions: T[], order: QuizOrder): T[] {
  return order.questions.map((orig, i) => ({
    ...questions[orig],
    options: order.options[i].map((o) => questions[orig].options[o]),
  }));
}

/** Pilihan tampil -> indeks pilihan asli (undefined bila di luar jangkauan). */
export function toOriginalChoice(order: QuizOrder, displayIndex: number, choice: number | undefined): number | undefined {
  if (choice === undefined || choice === null) return undefined;
  return order.options[displayIndex]?.[choice];
}

/** Indeks pilihan asli -> posisi tampilnya pada soal tampil itu. */
export function toDisplayChoice(order: QuizOrder, displayIndex: number, original: number): number {
  return order.options[displayIndex]?.indexOf(original) ?? -1;
}

// Teks tampilan kuis akhir modul (ID/EN mengikuti pilihan bahasa situs).
export function quizText(isId: boolean) {
  return isId
    ? {
        title: "Kuis Akhir Modul",
        questions: (n: number) => `${n} soal pilihan ganda`,
        passing: (p: number) => `Nilai lulus ${p}%`,
        noLimit: "Tanpa batas waktu",
        minutes: (m: number) => `${m} menit`,
        rulesTitle: "Sebelum mulai",
        ruleOne: "Soal tampil satu per satu. Anda bisa kembali ke soal sebelumnya lewat nomor soal.",
        ruleSaved: "Setiap jawaban langsung tersimpan di server. Bila halaman dimuat ulang atau koneksi terputus, Anda melanjutkan dari soal terakhir.",
        ruleTimer: (m: number) =>
          `Waktu ${m} menit mulai berjalan saat Anda menekan Mulai, dan tidak berhenti bila halaman ditutup. Saat waktu habis, jawaban terkirim otomatis.`,
        ruleNoTimer: "Kuis ini tanpa batas waktu.",
        start: "Mulai Kuis",
        resume: "Lanjutkan Kuis",
        resumeNote: (answered: number, total: number) => `Anda sudah menjawab ${answered} dari ${total} soal.`,
        starting: "Menyiapkan soal…",
        questionOf: (i: number, n: number) => `Soal ${i} dari ${n}`,
        answered: (a: number, n: number) => `${a}/${n} terjawab`,
        timeLeft: "Sisa waktu",
        prev: "Sebelumnya",
        next: "Berikutnya",
        review: "Periksa & Kirim",
        navigator: "Nomor soal",
        legendAnswered: "Terjawab",
        legendEmpty: "Belum",
        submit: "Kirim Jawaban",
        submitting: "Menilai jawaban…",
        confirmTitle: "Kirim jawaban sekarang?",
        confirmBody: (empty: number) =>
          empty > 0
            ? `Masih ada ${empty} soal belum dijawab. Jawab semua soal sebelum mengirim.`
            : "Setelah dikirim, jawaban tidak bisa diubah.",
        cancel: "Kembali",
        saving: "Menyimpan…",
        saved: "Tersimpan",
        saveError: "Belum tersimpan — akan dicoba lagi",
        timeUp: "Waktu habis. Jawaban Anda sedang dikirim…",
        lockedVideo: "Kuis akhir terbuka setelah video pembelajaran (Tab 1) selesai ditonton, termasuk kuis selanya.",
        noQuizTitle: "Kuis resmi belum tersedia",
        noQuizBody:
          "Trainer modul ini belum menambahkan kuis penilaian. Materi tetap bisa Anda pelajari, tetapi kelulusan dan sertifikat baru bisa dicatat setelah kuis resmi tersedia.",
        yourScore: "Nilai Anda",
        passed: "LULUS",
        notPassed: "BELUM LULUS",
        correctCount: (c: number, n: number) => `${c} dari ${n} jawaban benar`,
        passedNote: "Kelulusan tercatat di server BARUNA. Lanjutkan ke Tab 5 untuk sertifikat.",
        failedNote: (p: number) => `Batas lulus ${p}%. Pelajari kembali materi lalu kerjakan ulang kuis.`,
        retake: "Kerjakan Ulang",
        openCertificate: "Buka Sertifikat",
        reviewTitle: "Pembahasan",
        yourAnswer: "Jawaban Anda",
        correctAnswer: "Jawaban benar",
        unanswered: "Tidak dijawab",
        loadError: "Gagal memuat sesi kuis.",
        retry: "Coba lagi",
        back: "Kembali ke Slide Presentasi",
        attemptOf: (n: number, max: number) => `Percobaan ke-${n} dari ${max}`,
        attemptsUnlimited: "Percobaan tidak dibatasi",
        ruleAttempts: (max: number) =>
          max === 1
            ? "Kuis ini hanya bisa dikerjakan satu kali. Periksa jawaban sebelum mengirim."
            : `Kuis ini bisa dikerjakan paling banyak ${max} kali.`,
        exhaustedTitle: "Kesempatan mengerjakan kuis sudah habis",
        exhaustedBody: (max: number) =>
          `Anda sudah memakai ${max} dari ${max} percobaan. Hubungi admin atau trainer bila perlu kesempatan tambahan.`,
        attemptsLeftNote: (n: number) => (n > 0 ? `Sisa kesempatan: ${n} kali.` : "Kesempatan Anda sudah habis."),
        reviewHidden: "Pembahasan jawaban tidak ditampilkan untuk kuis ini.",
      }
    : {
        title: "Module Final Quiz",
        questions: (n: number) => `${n} multiple-choice questions`,
        passing: (p: number) => `Pass mark ${p}%`,
        noLimit: "No time limit",
        minutes: (m: number) => `${m} minutes`,
        rulesTitle: "Before you start",
        ruleOne: "Questions appear one at a time. You can go back to any question from the question numbers.",
        ruleSaved: "Every answer is saved on the server right away. If the page reloads or the connection drops, you continue from your last question.",
        ruleTimer: (m: number) =>
          `The ${m}-minute timer starts when you press Start and keeps running if the page is closed. When time is up, your answers are submitted automatically.`,
        ruleNoTimer: "This quiz has no time limit.",
        start: "Start Quiz",
        resume: "Resume Quiz",
        resumeNote: (answered: number, total: number) => `You have answered ${answered} of ${total} questions.`,
        starting: "Preparing questions…",
        questionOf: (i: number, n: number) => `Question ${i} of ${n}`,
        answered: (a: number, n: number) => `${a}/${n} answered`,
        timeLeft: "Time left",
        prev: "Previous",
        next: "Next",
        review: "Review & Submit",
        navigator: "Questions",
        legendAnswered: "Answered",
        legendEmpty: "Not yet",
        submit: "Submit Answers",
        submitting: "Grading…",
        confirmTitle: "Submit your answers now?",
        confirmBody: (empty: number) =>
          empty > 0
            ? `${empty} question(s) are still unanswered. Answer every question before submitting.`
            : "Once submitted, answers cannot be changed.",
        cancel: "Go back",
        saving: "Saving…",
        saved: "Saved",
        saveError: "Not saved yet — retrying",
        timeUp: "Time is up. Submitting your answers…",
        lockedVideo: "The final quiz opens after the learning video (Tab 1), including its checkpoint questions, is finished.",
        noQuizTitle: "Official quiz not available yet",
        noQuizBody:
          "The trainer has not added an assessment quiz to this module yet. You can still study the material; a pass and a certificate can be recorded once the official quiz is available.",
        yourScore: "Your score",
        passed: "PASSED",
        notPassed: "NOT PASSED",
        correctCount: (c: number, n: number) => `${c} of ${n} answers correct`,
        passedNote: "Your pass is recorded on the BARUNA server. Continue to Tab 5 for the certificate.",
        failedNote: (p: number) => `Pass mark ${p}%. Review the material and take the quiz again.`,
        retake: "Retake Quiz",
        openCertificate: "Open Certificate",
        reviewTitle: "Answer review",
        yourAnswer: "Your answer",
        correctAnswer: "Correct answer",
        unanswered: "Not answered",
        loadError: "Could not load the quiz session.",
        retry: "Try again",
        back: "Back to Presentation Slides",
        attemptOf: (n: number, max: number) => `Attempt ${n} of ${max}`,
        attemptsUnlimited: "Unlimited attempts",
        ruleAttempts: (max: number) =>
          max === 1
            ? "This quiz can be taken only once. Check your answers before submitting."
            : `This quiz can be taken at most ${max} times.`,
        exhaustedTitle: "No attempts left",
        exhaustedBody: (max: number) =>
          `You have used ${max} of ${max} attempts. Contact the admin or trainer if you need another attempt.`,
        attemptsLeftNote: (n: number) => (n > 0 ? `Attempts left: ${n}.` : "You have no attempts left."),
        reviewHidden: "The answer review is not shown for this quiz.",
      };
}

export type QuizText = ReturnType<typeof quizText>;

export const OPTION_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

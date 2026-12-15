// FAQ of the Help page (/help). Also read by Asisten BARUNA as a source (CATATAN 2ef),
// so every answer here must describe how BARUNA actually works today.
export type Faq = { q: string; a: string; keywords?: string[] };

export const HELP_FAQS_ID: Faq[] = [
  {
    q: "Bagaimana cara mendaftar program pelatihan atau modul mandiri?",
    keywords: ["daftar", "pendaftaran", "registrasi", "register", "enroll", "enrollment", "kursus", "course", "training"],
    a: "Buka Academy, pilih program pelatihan atau modul mandiri, lalu klik Daftar Pelatihan. Akun yang belum berstatus peserta diminta melengkapi Formulir Biodata Peserta (NIP, instansi, jabatan, dan golongan) terlebih dahulu. Pendaftaran ditinjau oleh pengelola, dan keputusannya muncul di notifikasi.",
  },
  {
    q: "Bagaimana cara menjadi Trainer BARUNA?",
    keywords: ["trainer", "pengajar", "narasumber", "instruktur", "pakar", "expert"],
    a: "Lengkapi formulir pendaftaran Menjadi Trainer di menu Pakar. Persetujuan dilakukan secara manual oleh tim kurator.",
  },
  {
    q: "Bagaimana sertifikat saya diverifikasi?",
    keywords: ["sertifikat", "certificate", "verifikasi", "verify", "keaslian", "QR"],
    a: "Setiap sertifikat memiliki nomor dan kode QR. Keasliannya dapat diperiksa di halaman Academy, bagian Sertifikasi, dengan memasukkan nomor sertifikat.",
  },
  {
    q: "Apa itu Asisten BARUNA?",
    keywords: ["asisten", "assistant", "chatbot", "AI"],
    a: "Asisten BARUNA menjawab pertanyaan hanya dari konten BARUNA yang sudah terbit dan selalu menyebutkan sumbernya. Jawaban otomatis dapat keliru, jadi periksa sumbernya, dan jangan menulis data pribadi di pertanyaan.",
  },
];

export const HELP_FAQS_EN: Faq[] = [
  {
    q: "How do I enroll in a training program or self-paced module?",
    a: "Open Academy, choose a training program or self-paced module, then click Enroll in Course. Accounts that are not yet participants are asked to complete the Participant Form (employee ID, institution, position and grade) first. Enrollment is reviewed by the administrators, and the decision appears in your notifications.",
  },
  {
    q: "How do I become a BARUNA Trainer?",
    a: "Complete the Become a Trainer application under Experts. Approval is done manually by the curator team.",
  },
  {
    q: "How is my certificate verified?",
    a: "Every certificate carries a number and a QR code. Its authenticity can be checked on the Academy Certification page by entering the certificate number.",
  },
  {
    q: "What is the BARUNA Assistant?",
    a: "The BARUNA Assistant answers questions only from published BARUNA content and always lists its sources. Automatic answers may be wrong, so check the sources, and do not include personal data in your question.",
  },
];

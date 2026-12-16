// Panduan Layanan BARUNA (Indonesia), CATATAN 2eg. Ditampilkan di /help/panduan/<id> dan
// dibaca Asisten BARUNA sebagai sumber. Isinya harus sesuai alur yang BENAR-BENAR berjalan
// di aplikasi (alur bisnis Slide 13, 16, 20-25, 30-31, 36-38, 42, 46). Bila alur berubah,
// ubah juga topik ini dan versi Inggrisnya (helpGuide.en.ts, id topik sama).
import type { GuideTopic } from "./helpGuide.types";

export const GUIDE_ID: GuideTopic[] = [
  {
    id: "akun",
    group: "Akun",
    title: "Membuat akun, masuk, dan lupa kata sandi",
    keywords: ["akun", "daftar akun", "registrasi", "masuk", "login", "kata sandi", "password", "lupa", "profil"],
    paragraphs: [
      "Buat akun di halaman Masuk dengan menekan Daftar, lalu isi nama, email, nomor telepon (dengan kode negara), dan kata sandi minimal 8 karakter yang berisi huruf dan angka. Setelah terdaftar, akun berstatus Registered User.",
      "Bila lupa kata sandi, tekan \"Lupa kata sandi?\" di halaman Masuk. Tautan untuk membuat kata sandi baru dikirim ke email dan hanya bisa dipakai sekali. Setelah kata sandi diganti, perangkat lain otomatis keluar.",
      "Data akun dapat diperbarui di Profil Akun.",
    ],
    link: { to: "/auth", label: "Halaman Masuk" },
  },
  {
    id: "peran",
    group: "Akun",
    title: "Peran pengguna dan permintaan peran",
    keywords: ["peran", "role", "hak akses", "participant", "peserta", "expert", "trainer", "operator", "reviewer", "verifier", "approver", "publisher", "admin", "permintaan peran"],
    paragraphs: [
      "Setiap akun memiliki peran yang menentukan menu dan tindakan yang boleh dilakukan. Registered User didapat saat mendaftar akun. Participant (peserta) diberikan otomatis setelah Formulir Biodata Peserta disimpan. Expert didapat lewat pendaftaran expert yang disetujui, dan Trainer lewat pilihan peran Trainer saat mendaftar expert atau lewat Kualifikasi Trainer.",
      "Peran kurasi, yaitu Operator, Reviewer, Verifier, Approver, dan Publisher, dapat diminta sendiri di Profil Akun bagian Permintaan Peran, lalu diputuskan oleh Admin. Peran Admin dan Super Admin tidak dapat diminta sendiri.",
      "Operator mengelola data operasional, Reviewer meninjau isi pengajuan, Verifier memeriksa kebenaran dan bukti, Approver menyetujui atau menolak, dan Publisher mengatur penayangan konten yang sudah disetujui.",
    ],
    link: { to: "/account/profile", label: "Profil Akun" },
  },
  {
    id: "tata-kelola",
    group: "Akun",
    title: "Prinsip tata kelola: persetujuan, alasan, dan jejak audit",
    keywords: ["persetujuan", "approval", "review", "tata kelola", "audit", "versi", "alasan", "tayang", "publikasi", "aturan"],
    paragraphs: [
      "Konten dan data di BARUNA baru tayang setelah melalui tinjauan dan persetujuan. Orang yang mengajukan tidak boleh menyetujui pengajuannya sendiri.",
      "Keputusan menolak, meminta perbaikan, atau meminta remedial selalu disertai alasan yang dapat dibaca pengaju. Setiap perubahan status dan keputusan tercatat di jejak audit (siapa, kapan, dan apa).",
      "Konten yang sudah tayang tetap tayang selama revisinya ditinjau. Persetujuan revisi menambah versi baru tanpa menghapus riwayat. Publisher atau Admin dapat menurunkan sementara konten yang tayang dengan alasan, lalu menayangkannya kembali.",
    ],
  },
  {
    id: "academy",
    group: "Academy",
    title: "Program pelatihan dan modul mandiri di Academy",
    keywords: ["academy", "pelatihan", "program", "kursus", "course", "modul", "modul mandiri", "self-paced", "angkatan", "katalog", "kelas", "training"],
    paragraphs: [
      "Academy menyediakan dua bentuk pembelajaran. Program pelatihan berangkatan (Course Offering) memiliki jadwal, kapasitas, masa pendaftaran, dan dapat memiliki sesi tatap muka. Modul mandiri (self-paced) dapat dipelajari sesuai waktu peserta.",
      "Setiap program angkatan disusun dari Master Course yang sudah disetujui. Master Course dan Course Offering dibuat sebagai draf, ditinjau, lalu disetujui oleh Approver atau Admin lain sebelum tampil di katalog.",
      "Halaman program menampilkan deskripsi, jadwal, persyaratan dokumen, aturan kelulusan, dan keterangan biaya.",
    ],
    link: { to: "/academy", label: "Academy" },
  },
  {
    id: "pendaftaran",
    group: "Academy",
    title: "Mendaftar program pelatihan",
    keywords: ["daftar", "mendaftar", "pendaftaran", "registrasi", "register", "enroll", "enrollment", "apply", "biodata", "dokumen", "persyaratan", "minta perbaikan", "kirim ulang"],
    paragraphs: [
      "Buka halaman program di Academy, lalu tekan Daftar Pelatihan. Akun yang belum berstatus peserta diminta mengisi Formulir Biodata Peserta (NIP, instansi, jabatan, dan golongan) terlebih dahulu, lalu kembali ke halaman program.",
      "Bila program mensyaratkan dokumen, unggah setiap dokumen dalam format PDF (maksimal 10 MB) sebelum mengajukan. Dokumen disimpan secara privat dan hanya dapat dibuka pemiliknya serta pengelola pendaftaran.",
      "Pengajuan diputuskan pengelola di Persetujuan Peserta: disetujui (peserta langsung terdaftar), ditolak dengan alasan (peserta dapat mengajukan lagi), atau diminta perbaikan dengan catatan (peserta mengganti dokumen lalu menekan Kirim ulang). Satu akun hanya dapat memiliki satu pengajuan aktif per program, dan pengajuan hanya diterima selama masa pendaftaran.",
    ],
    link: { to: "/academy/daftar-peserta", label: "Formulir Biodata Peserta" },
  },
  {
    id: "biaya",
    group: "Academy",
    title: "Biaya, tagihan, dan bukti pembayaran",
    keywords: ["biaya", "bayar", "pembayaran", "tagihan", "billing", "tarif", "gratis", "berbayar", "sponsor", "instansi", "berbagi biaya", "bukti bayar", "lunas", "PNBP", "fee", "payment"],
    paragraphs: [
      "Setiap program menampilkan skema biayanya: gratis bagi peserta (termasuk yang didanai pemerintah), dibayar peserta, dibayar instansi peserta, ditanggung sponsor atau mitra, berbagi biaya antara peserta dan pihak lain dengan porsi persen tertentu, atau gratis belajar dengan biaya hanya untuk sertifikat. Besaran tarif mengikuti ketentuan resmi yang berlaku.",
      "Untuk program berbayar, pengelola menerbitkan tagihan dengan nomor referensi unik. Peserta melihat tagihannya sendiri di halaman program, lalu mengunggah bukti bayar (PDF maksimal 10 MB, atau JPG/PNG maksimal 2 MB). Bukti diverifikasi pengelola; bila ditolak, alasannya ditampilkan dan bukti dapat dikirim ulang.",
      "Materi program berbayar terbuka setelah semua tagihan lunas. Pembayaran tidak menentukan kelulusan: peserta tetap dapat dinyatakan lulus, dan hanya penerbitan sertifikat yang menunggu pelunasan.",
    ],
  },
  {
    id: "belajar",
    group: "Academy",
    title: "Belajar, kuis, dan kehadiran",
    keywords: ["belajar", "materi", "modul", "video", "kuis", "quiz", "ujian", "nilai", "kehadiran", "presensi", "absen", "sesi", "pengingat", "progres"],
    paragraphs: [
      "Materi hanya dapat dibuka peserta yang sudah disetujui. Modul dapat berisi video, dokumen, dan kuis. Pada video interaktif, video tidak dapat dipercepat atau dilompati, dan kuis sela harus dijawab benar sebelum melanjutkan.",
      "Kuis akhir modul dinilai di server dengan nilai batas lulus yang ditetapkan modul. Urutan soal dan pilihan dapat diacak per peserta, dan kuis dapat memiliki batas waktu, batas percobaan, serta jadwal buka dan tutup. Kemajuan belajar tersimpan di server sehingga dapat dilanjutkan dari perangkat lain.",
      "Untuk program dengan sesi, pengelola mencatat kehadiran per sesi (Hadir, Terlambat, Izin, atau Tidak hadir), dan peserta dapat melihatnya di halaman program. Lonceng notifikasi mengingatkan peserta yang belum mulai belajar, lama tidak belajar, atau kelasnya akan segera ditutup.",
    ],
  },
  {
    id: "kelulusan",
    group: "Academy",
    title: "Kelulusan dan sertifikat",
    keywords: ["lulus", "kelulusan", "sertifikat", "certificate", "remedial", "syarat", "verifikasi", "verify", "keaslian", "nomor sertifikat", "QR", "STTP"],
    paragraphs: [
      "Syarat lulus program ditampilkan di halaman program: semua modul selesai, evaluasi akhir terkirim bila diwajibkan, dan minimal kehadiran bila diatur (Hadir dan Terlambat dihitung hadir). Peserta yang memenuhi syarat otomatis masuk antrean Persetujuan Kelulusan.",
      "Approver atau Admin lain memutuskan: Setujui (peserta lulus dan sertifikat terbit) atau Minta remedial dengan alasan. Untuk modul mandiri, peserta yang lulus kuis memeriksa data identitasnya, lalu mengajukan sertifikat untuk disetujui; pengelola dapat meminta perbaikan data.",
      "Setiap sertifikat memiliki nomor unik dan kode QR. Keasliannya dapat diperiksa di halaman Academy bagian Sertifikasi dengan memasukkan nomor sertifikat.",
    ],
    link: { to: "/academy/certification", label: "Verifikasi sertifikat" },
  },
  {
    id: "request-training",
    group: "Academy",
    title: "Request a Training (permintaan pelatihan) dan TNA",
    keywords: ["request a training", "permintaan pelatihan", "usul pelatihan", "minta pelatihan", "TNA", "training needs analysis", "analisis kebutuhan", "rekomendasi", "program baru"],
    paragraphs: [
      "Instansi atau pengguna dapat mengusulkan pelatihan lewat formulir Request a Training. Saat mengetik topik, sistem menampilkan program BARUNA yang mirip dan permintaan sendiri yang masih diproses; permintaan kembar ditolak.",
      "Operator memeriksa kelengkapan (dan dapat meminta perbaikan ke pemohon), lalu menugaskan reviewer untuk review substansi. Permintaan serupa dikelompokkan ke dalam satu Training Needs Analysis (TNA) yang berisi kesenjangan kompetensi, sasaran peserta, prioritas, dan rekomendasi: program yang sudah ada, program baru, atau tidak layak, beserta alasannya.",
      "TNA disetujui atau dikembalikan oleh Approver atau Admin lain. Pemohon memantau status, tenggat layanan, dan rekomendasi BARUNA di My Training Requests. Bila direkomendasikan program baru, programnya disiapkan dan pemohon diberi tahu saat program disetujui dan kelasnya dibuka.",
    ],
    link: { to: "/academy/request-training", label: "Request a Training" },
  },
  {
    id: "knowledge-hub",
    group: "Knowledge Hub",
    title: "Knowledge Hub: jenis konten dan pencarian",
    keywords: ["knowledge hub", "publikasi", "pengetahuan", "riset", "penelitian", "best practice", "praktik baik", "video", "policy brief", "infografis", "studi kasus", "toolkit", "modul pembelajaran", "unduh"],
    paragraphs: [
      "Knowledge Hub menghimpun pengetahuan kelautan dan perikanan yang sudah dikurasi: Publications, Learning Modules, Best Practices, Videos, Policy Briefs, Infographics, Case Studies, dan Toolkits.",
      "Konten dapat dicari berdasarkan kata, jenis, topik, bahasa, tahun, dan negara lewat Pencarian. Hanya konten yang sudah disetujui dan berstatus publik yang tampil untuk pengunjung.",
    ],
    link: { to: "/knowledge-hub", label: "Knowledge Hub" },
  },
  {
    id: "kontribusi",
    group: "Knowledge Hub",
    title: "Berkontribusi ke Knowledge Hub (Contribute Knowledge)",
    keywords: ["kontribusi", "contribute", "kirim publikasi", "submit resource", "unggah", "lisensi", "hak cipta", "kurator", "my contributions", "duplikat"],
    paragraphs: [
      "Pengguna yang masuk dapat mengirim konten lewat Submit a Resource: judul, berkas atau tautan http(s), topik, bahasa, dan pernyataan hak atas konten. Best Practice wajib mengisi enam bagian strukturnya. Sistem memperingatkan bila judul mirip atau tautannya sama dengan publikasi yang sudah tayang.",
      "Kiriman ditinjau kurator, dapat dikembalikan untuk revisi, lalu diputuskan. Konten yang disetujui tayang dengan nomor versi. Status kiriman dapat dipantau di My Contributions, dan pembaruan konten yang sudah tayang juga melalui tinjauan tanpa menurunkan versi yang sedang tayang.",
    ],
    link: { to: "/knowledge-hub/submit-resource", label: "Submit a Resource" },
  },
  {
    id: "experts",
    group: "Expert & Trainer",
    title: "Direktori expert",
    keywords: ["expert", "pakar", "ahli", "direktori", "narasumber", "profil expert", "riwayat fasilitasi"],
    paragraphs: [
      "Direktori Experts menampilkan pakar kelautan dan perikanan yang sudah diverifikasi dan disetujui, lengkap dengan bidang keahlian, instansi, dan riwayat fasilitasi. Kontak pribadi tidak ditampilkan di direktori publik.",
      "Untuk melibatkan expert sebagai narasumber, fasilitator, atau peran lain, ajukan Permintaan Expert (lihat topik Meminta expert).",
    ],
    link: { to: "/experts", label: "Experts" },
  },
  {
    id: "menjadi-expert",
    group: "Expert & Trainer",
    title: "Menjadi expert dan klaim profil",
    keywords: ["menjadi expert", "become an expert", "join", "daftar expert", "pendaftaran expert", "verifikasi", "klaim profil", "profile claim", "claim this profile"],
    paragraphs: [
      "Daftar sebagai expert lewat Join as an Expert (Become an Expert): isi data diri, bidang keahlian, pengalaman, dan bukti pendukung. Pendaftaran diverifikasi dan disetujui pengelola sebelum profil tampil di direktori. Bila memilih peran Trainer saat mendaftar, akun otomatis menjadi trainer setelah disetujui.",
      "Bila pengelola sudah membuat profil atas nama Anda (profil tanpa akun), klaim profil itu lewat tautan klaim yang dikirim pengelola atau tombol Claim this profile di halaman profilnya. Klaim wajib disertai pernyataan dan bukti identitas; setelah disetujui, akun Anda ditautkan ke profil yang sama beserta riwayatnya.",
      "Pembaruan profil expert yang sudah tayang juga melalui tinjauan, dan profil lama tetap tayang selama ditinjau.",
    ],
    link: { to: "/experts/join", label: "Join as an Expert" },
  },
  {
    id: "trainer",
    group: "Expert & Trainer",
    title: "Trainer: kualifikasi, modul, dan ketersediaan",
    keywords: ["trainer", "pengajar", "instruktur", "kualifikasi trainer", "level", "kuota", "submit module", "kirim modul", "trainer portal", "availability", "ketersediaan", "cuti"],
    paragraphs: [
      "Expert dapat menjadi trainer lewat Kualifikasi Trainer (Trainer Application), yang ditinjau pengelola. Setiap trainer memiliki level, dan setiap level memiliki kuota jumlah modul; modul yang masih dalam antrean tinjauan ikut dihitung.",
      "Di Trainer Portal, trainer mengirim modul (video sampai 50 MB, dokumen, kuis akhir, dan kuis sela), memantau status tinjauan, dan menanggapi penugasan. Isian formulir modul tersimpan otomatis di perangkat yang dipakai. Modul tayang setelah disetujui, dan revisi modul tidak menurunkan versi yang sedang tayang.",
      "Trainer mengisi Availability (status umum dan tanggal tidak tersedia). Expert yang tidak tersedia pada tanggal kegiatan tidak dapat diusulkan untuk penugasan pada tanggal itu.",
    ],
    link: { to: "/experts/portal", label: "Trainer Portal" },
  },
  {
    id: "meminta-expert",
    group: "Expert & Trainer",
    title: "Meminta expert (Penugasan Expert)",
    keywords: ["minta expert", "permintaan expert", "request expert", "penugasan", "narasumber", "speaker", "fasilitator", "assignment", "my requests"],
    paragraphs: [
      "Ajukan permintaan lewat Request an Expert. Pilih jenis permintaan (Speaker, Trainer, Reviewer, Mentor, atau Technical Assistance), lalu isi rinciannya, misalnya instansi, topik, tanggal kegiatan, dan expert yang diinginkan (opsional). Pemohon menerima tanda terima, dan pengelola dapat meminta informasi tambahan.",
      "Operator atau Admin mengusulkan satu sampai tiga kandidat beserta alasannya, dengan memeriksa ketersediaan dan konflik kepentingan. Approver atau Admin lain menyetujui salah satu kandidat. Expert baru melihat permintaan setelah usulan disetujui, lalu menerima atau menolak dengan alasan; bila menolak, pengelola mencarikan expert lain.",
      "Setelah kegiatan selesai, tercatat satu riwayat fasilitasi di profil expert. Pemohon memantau status di My Requests, dan setiap langkah diberitahukan lewat notifikasi.",
    ],
    link: { to: "/experts/request", label: "Request an Expert" },
  },
  {
    id: "notifikasi",
    group: "Lainnya",
    title: "Notifikasi, dashboard, dan pencarian",
    keywords: ["notifikasi", "lonceng", "pemberitahuan", "dashboard", "beranda saya", "pencarian", "cari", "search", "filter"],
    paragraphs: [
      "Lonceng notifikasi memberi tahu setiap keputusan atas pengajuan Anda (disetujui, ditolak, diminta perbaikan), tagihan dan pembayaran, kelulusan, penugasan, serta pengingat belajar. Sebagian besar keputusan muncul langsung tanpa memuat ulang halaman.",
      "Dashboard merangkum pendaftaran, kemajuan belajar, pengajuan yang perlu diperbaiki, dan permintaan Anda. Pencarian situs mencari di Academy, Knowledge Hub, Experts, dan halaman situs, dengan filter jenis, topik, bahasa, tahun, dan negara.",
    ],
    link: { to: "/notifications", label: "Notifikasi" },
  },
  {
    id: "menu-lain",
    group: "Lainnya",
    title: "Fellowship & Exchange, Community, Events, dan Partnership",
    keywords: ["fellowship", "exchange", "pertukaran", "community", "komunitas", "events", "event", "acara", "kegiatan", "jadwal", "kalender", "webinar", "seminar", "konferensi", "partnership", "kemitraan", "mitra", "formulir"],
    paragraphs: [
      "Menu Fellowship & Exchange, Community, Events, dan Partnership berisi informasi peluang pengembangan, komunitas praktik, kegiatan, dan kemitraan BARUNA. Halaman Fellowship & Exchange, Community, dan Partnership dapat diperbarui pengelola lewat sistem konten; halaman yang sudah diterbitkan lewat sistem konten juga dapat dibaca Asisten BARUNA.",
      "Daftar kegiatan di menu Events (jadwal, kalender, dan kegiatan yang telah berlalu) belum terhubung dengan data BARUNA. Karena itu Asisten BARUNA belum dapat menyebutkan kegiatan yang sedang atau akan berlangsung; silakan lihat langsung halaman Events.",
      "Beberapa halaman memiliki formulir, misalnya untuk menyatakan minat. Formulir hanya dapat dikirim oleh pengguna yang masuk, jumlah kiriman per hari dibatasi, dan berkas yang dilampirkan hanya dapat dibuka pengirim serta pengelolanya.",
    ],
  },
  {
    id: "data-pribadi",
    group: "Lainnya",
    title: "Data pribadi dan keamanan",
    keywords: ["data pribadi", "privasi", "keamanan", "aman", "dokumen", "rahasia", "NIK", "NIP", "berkas"],
    paragraphs: [
      "Dokumen pendaftaran, bukti bayar, dan berkas formulir disimpan secara privat. Dokumen hanya dapat dibuka pemiliknya dan pengelola yang berwenang, lewat tautan sementara.",
      "Direktori publik tidak menampilkan kontak pribadi expert. Biodata peserta dipakai untuk administrasi pelatihan dan sertifikat. Jangan menuliskan data pribadi seperti NIK atau nomor telepon di kolom pertanyaan Asisten BARUNA.",
    ],
  },
  {
    id: "asisten",
    group: "Lainnya",
    title: "Asisten BARUNA",
    keywords: ["asisten", "assistant", "chatbot", "AI", "tanya", "jatah", "petugas", "admin", "kontak", "hubungi", "live chat", "bantuan"],
    paragraphs: [
      "Asisten BARUNA menjawab pertanyaan seputar BARUNA hanya dari konten yang sudah terbit dan panduan ini, dan selalu menyebutkan sumbernya. Pertanyaan di luar BARUNA tidak dijawab.",
      "Jawaban dibuat otomatis dan dapat keliru, jadi periksa sumbernya. Setiap akun memiliki jatah pertanyaan per hari. Asisten dapat dibuka dari tombol bulat di kanan bawah halaman publik atau dari halaman Asisten.",
      "Untuk menghubungi petugas BARUNA, klik tombol bulat Chat dengan petugas di kanan bawah, di bawah tombol Asisten (bila layanan ini diaktifkan). Chat petugas memakai layanan Crisp dan tidak memerlukan login. Jangan menulis kata sandi atau data pribadi yang tidak diperlukan di chat.",
    ],
    link: { to: "/assistant", label: "Asisten BARUNA" },
  },
];

# Kesiapan Rilis BARUNA (diperbarui 15 Desember 2026, mencakup pekerjaan sampai 15 Desember)

Ringkasan posisi proyek: apa yang sudah diperbaiki, apa yang belum, dan apa yang harus selesai sebelum dipakai banyak pengguna.
Rincian teknis per perbaikan: `dokumen/CATATAN_PERBAIKAN.md` (rencana sisa pekerjaan ada di bagian 2l).
Keputusan yang menunggu mentor: `dokumen/MENUNGGU_ARAHAN_MENTOR.md`.
Halaman `/kesiapanrilis` menampilkan dokumen ini sebagai papan: bagian A (butir yang "diuji manual oleh …" masuk kolom Test manual), bagian B, dan bagian E (Bug). Tulis setiap butir sebagai `- **Judul (tanggal):** isi`.

## Kesimpulan

**Belum siap untuk rilis luas. Siap untuk uji terbatas (pilot) dengan syarat.**
Fondasinya jauh lebih kuat dari 17 Oktober: aturan penting kini dijaga di database, bukan hanya di tampilan.
"Vibe coding" bukan alasannya; alasannya adalah apa yang belum dibuktikan (bagian C).

Status pemeriksaan terakhir (11 Des, laptop):
- semua migrasi sampai `20261211020000` sudah dijalankan di intern-update, kecuali `20261008030000`/`040000` (email kontak expert, menunggu keputusan; CATATAN_PERBAIKAN 2ac);
- pengecek `check_migrations.sql` kini **114 baris**. Baris 108–111 (sesi kuis, batas percobaan, jadwal buka-tutup, tambah waktu) dijalankan 9 Des, dan baris 112 (kuis sela YouTube) dijalankan 10 Des oleh pemilik proyek, semuanya OK. Pekerjaan 10 Des sesudahnya (2du, 2dv) tanpa migrasi baru. Baris 113–114 (saran uji coba, 2dw) dijalankan 11 Des, OK;
- `tsc`, `build`, dan uji yang terkait pekerjaan 10–11 Des lulus: `test:interactive-video-live` 59/59, simulasi 30 penonton video interaktif 0 dari 2010 permintaan gagal, `test:live-refresh` 20/20, `test:lms-feedback` 19/19, `test:lms-feedback-live` 20/20, `test:rpc-retry` 12/12, uji Chrome (sertifikat berubah sendiri 7/7, popup saran 9/9, refresh di tengah kuis sela 8/8, regresi kuis sela 9/9); 0 akun uji tertinggal;
- database `main` belum dicek. Migrasi 92–114 harus dijalankan di sana sebelum merge.

Pemakaian terdekat: **tes bahasa Inggris internal kantor** (±20–30 peserta, server di laptop pemilik proyek, diakses lewat Wi-Fi kantor; CATATAN_PERBAIKAN 2dm–2dx). Keputusan 10 Des: tes memakai **video YouTube dengan kuis sela**, lalu kuis akhir (1 kali percobaan, tanpa remedial; keputusan 11 Des). Kuis sela sudah diuji manual (1 peserta, laptop kantor). 11 Des diuji bersama beberapa laptop kantor; temuannya diperbaiki (2dx): jawaban kuis sela pulih setelah refresh, soal tidak lagi tertahan saat koneksi tersendat, tombol lanjut setelah biodata. Saran peserta dikumpulkan lewat popup sementara saat menunggu sertifikat (2dw). Popup ini dimatikan di Konsol → Saran Uji Coba setelah uji selesai. Yang tersisa sebelum hari H: uji manual ulang perbaikan 2dx di laptop kantor dan pembersihan akun uji dari modul tes. Pegangan petugas: SOP hari tes (dokumen pribadi).

Menurut pemilik proyek (1 Des), pengiriman email (SMTP dengan domain asli) sudah berjalan di branch/database `main`. Hal ini belum diverifikasi dari sisi intern-update.

## A. Sudah diperbaiki

- **Expert:** keputusan, publikasi, arsip, dan revisi dalam satu transaksi; kunci dua-admin-bersamaan; pemisahan wewenang; tulis langsung dari browser ditutup; satu aturan "pemilik profil" (`original_contributor_id`); direktori aman untuk data besar.
- **Trainer dan modul:** kunci jawaban kuis di tabel privat; simpan modul satu transaksi; kuota menghitung antrean; revisi modul tayang tidak menariknya dari publik.
- **Peserta:** pendaftaran, progres, dan penerbitan sertifikat lewat RPC database (nomor dari server, klik ganda aman); verifikasi sertifikat membaca data asli; biodata satu RPC dengan validasi (akun nonaktif tidak bisa hidup lagi); sinkron kursus mandiri lewat `self_paced_sync` yang tidak pernah menurunkan progres.
- **Ruang belajar:** isi modul dan penilaian kuis hanya untuk peserta disetujui, penulis, dan admin (`can_access_module_content`); Full Training lewat persetujuan admin; link materi 1 jam; draf modul belum tayang tidak bisa diambil publik.
- **Knowledge Hub:** keputusan publikasi dalam satu transaksi dengan aturan status dan peran.
- **Keamanan database (20 Okt):** audit RLS/view/grant (`supabase/audit_security.sql`); tulis lewat view `languages` dan fungsi internal yang terbuka ditutup; sistem peran lama dihentikan.
- **Sertifikat:** ditandai "CONTOH / BELUM RESMI" sampai template dan aturan resmi siap.
- **Kebersihan:** akun uji tidak lagi menumpuk; `academy.learn.$id.tsx` dipecah.
- **Peran dan konsol (21 Okt):** Konsol Kurasi per peran; peran expert hanya lewat alur pendaftaran; status pengajuan dan penugasan reviewer tidak bisa ditulis langsung dari browser.
- **Pembelajaran dan permintaan pelatihan (21 Okt):** kelulusan modul dicatat server dari kuis resmi; dashboard peserta; My Training Requests dari server dengan riwayat status, SLA, dan notifikasi.
- **Versi konten (21–22 Okt):** modul, publikasi Knowledge Hub, dan profil expert yang tayang **tetap tayang selama revisi**; trainer, kontributor, dan expert bisa mengajukan pembaruan sendiri lewat review; riwayat versi terlihat; peserta yang sedang belajar diberi tahu saat modul diperbarui.
- **Trainer (22 Okt):** expert menjadi trainer otomatis hanya bila memilih peran Trainer.
- **Admin (23 Okt):** Tambah User tidak lagi diam-diam gagal memberi peran.
- **Data Master (23 Okt):** bidang keahlian expert, aturan level trainer, dan kuota modul per level dikelola di Konsol Kurasi dengan validasi dan audit trail; tidak lagi ditulis tetap di kode atau hanya lewat SQL.
- **Data Master lanjutan (2 Nov):** daftar trainer per level, topik Knowledge Hub, bahasa, dan kategori pelatihan Request a Training dikelola di Data Master dan diperiksa database saat formulir dikirim; Template Review (yang tidak punya fungsi) dihapus; antrean Konsol Kurasi dipaginasi.
- **Program Academy (4 Nov):** Master Course (dengan modul dan gambar sampul) dan Course Offering dibuat dan diubah lewat draf, disetujui Approver/Admin lain, dan berversi; course tayang tampil di katalog Training, Self-Paced, dan All Programs; jalur ubah lama yang melewati persetujuan ditutup (CATATAN_PERBAIKAN 2ai-2al).
- **Sertifikat (5 Nov):** sertifikat kelulusan kini bisa terbit lewat tampilan (semua modul selesai + evaluasi akhir terkirim bila diwajibkan); evaluasi kosong, jenis sertifikat pilihan sendiri (mis. kompetensi), dan sertifikat gratis untuk course berbayar ditutup di database; template evaluasi dipilih di formulir offering dan tidak bisa diubah satu orang; gambar sampul yang tidak terpakai bisa dibersihkan (CATATAN_PERBAIKAN 2am-2ao). Peserta bisa melihat dan mengunduh **lembar sertifikat sementara** (PDF bertanda SEMENTARA/CONTOH, tanpa stempel atau tanda tangan pejabat, dengan QR ke halaman verifikasi; 2ap). Halaman My Learning menampilkan course dari Course Offering beserta sertifikatnya (2aq, 9 Nov).
- **Persetujuan kelulusan sebelum sertifikat terbit (9 Nov, PB-ACA-05, Slide 24, 26, 27; CATATAN_PERBAIKAN 2ar):**
  - Sebelumnya: peserta selesai belajar, klik tombol, lalu sertifikatnya langsung terbit sendiri. Panduan tidak mengizinkan ini.
  - Sekarang: peserta menyelesaikan modul dan evaluasi, sistem otomatis memasukkannya ke antrean persetujuan, dan di tab Certificate tertulis "Menunggu persetujuan kelulusan". Approver atau Admin **lain** membuka menu **Persetujuan Kelulusan** di Konsol Kurasi, lalu memilih **Setujui** (peserta dinyatakan lulus dan sertifikatnya terbit) atau **Minta remedial** (wajib menulis alasan, dan peserta bisa membacanya). Peserta mendapat notifikasi, lalu bisa melihat dan mengunduh sertifikatnya.
  - Aturan yang ikut dipenuhi: tersedia tombol **Setujui terpilih**; tidak ada orang yang bisa menyetujui kelulusannya sendiri; Operator dan Reviewer hanya bisa melihat antrean; **pembayaran tidak lagi menahan kelulusan** (course berbayar tetap bisa lulus, hanya sertifikatnya yang ditahan); sertifikat yang sudah terbit tetap berlaku.
  - Bukti: `test:completion-approval` 26/26 sesudah migrasi (3/26 sebelum), termasuk dua modul ditandai bersamaan dan dua pemutus bersamaan; semua uji lain lulus; sudah diuji manual oleh pemilik proyek.
- **Pendaftaran dengan persetujuan untuk Course Offering (10 Nov, PB-ACA-03, Slide 22; CATATAN_PERBAIKAN 2as):** offering bisa memakai aturan **"Wajib disetujui admin"**. Di halaman course peserta menekan **Ajukan pendaftaran** (bila biodata belum ada, diarahkan mengisinya lalu kembali), lalu melihat status *Menunggu persetujuan*. Admin, Operator, atau Approver memutuskan di **Persetujuan Peserta**: ditolak (dengan alasan, peserta bisa mengajukan lagi) atau disetujui (peserta otomatis terdaftar dan bisa belajar). Pengajuan hanya diterima untuk offering yang memang meminta pengajuan, masih tayang, dan dalam masa pendaftaran; judulnya diambil dari database. Bukti: `test:offering-application` 18/18 (11/18 sebelum migrasi), semua uji lain lulus, diuji manual oleh pemilik proyek.
- **Dokumen persyaratan dan Minta Perbaikan (10 Nov, Slide 22; CATATAN_PERBAIKAN 2at):** admin menulis daftar dokumen per offering (satu baris satu dokumen). Peserta mengunggah PDF (maks 10 MB) ke penyimpanan privat sebelum mengajukan. Di Persetujuan Peserta, admin membuka dokumen lewat tautan sementara, lalu bisa memilih **Minta Perbaikan** dengan catatan. Peserta mengganti dokumen dan menekan **Kirim ulang**. Selama menunggu perbaikan, pengajuan tidak bisa langsung disetujui atau ditolak. Dokumen hanya bisa dibuka pemiliknya dan pengelola pendaftaran. Bukti: `test:enrollment-revision` 16/16 sesudah migrasi (3/16 sebelum); diuji manual oleh pemilik proyek (offering dengan dua dokumen, minta perbaikan).
- **Notifikasi keputusan pendaftaran dan dashboard peserta (10 Nov, Slide 13, 22, 27; CATATAN_PERBAIKAN 2au):**
  - Sebelumnya: setelah admin menekan Minta Perbaikan, peserta tidak menerima notifikasi apa pun (begitu juga saat disetujui atau ditolak), dan dashboard menulis "Menunggu persetujuan 0" tanpa menyebut pengajuannya. Course Offering di dashboard dihitung seperti modul: progresnya selalu 0%, tertulis "kuis belum dikerjakan", dan tombol *Lanjutkan* membuka halaman yang salah.
  - Sekarang: peserta menerima notifikasi *disetujui*, *ditolak* (dengan alasan), dan *diminta perbaikan* (dengan catatan), dengan tautan ke halaman course atau modulnya. Dashboard menampilkan pengajuan yang perlu perbaikan, lengkap dengan catatan dan tombol **Perbaiki dan kirim ulang**. Course Offering tampil dengan "x dari y modul selesai", status kelulusan, dan tombol ke halaman course. Halaman modul juga menampilkan status *Admin Meminta Perbaikan*.
  - Tanpa migrasi. Bukti: `test:participant-dashboard` 21/21 (9/21 dengan kode lama), termasuk data dan notifikasi peserta lain yang tidak terlihat.
- **Full Training tidak lagi macet setelah Minta Perbaikan (11 Nov, Slide 22; CATATAN_PERBAIKAN 2av):**
  - Sebelumnya: bila admin menekan *Minta Perbaikan* pada pengajuan Full Training, halaman peserta tetap menulis "Under Review" tanpa tombol kirim ulang, sementara admin tidak bisa memutuskan karena sistem menunggu perbaikan. Pengajuan terjebak. Notifikasi dan dashboard juga salah mengira Full Training sebagai modul dan menautkan ke halaman yang tidak ada.
  - Sekarang: halaman pengajuan Full Training dan daftar pengajuannya menampilkan **Revision Requested** dengan catatan admin. Peserta menulis tanggapan lalu menekan **Kirim ulang**, dan pengajuan kembali menunggu keputusan admin. Kotak yang sama ada di dashboard, sehingga bisa dipakai dari perangkat mana pun (formulir Full Training sendiri hanya tersimpan di satu browser). Notifikasinya menuju halaman Pendaftaran.
  - Tanpa migrasi. Bukti: `test:participant-dashboard` 29/29 (27/29 dengan kode sebelumnya).
- **Pendaftaran tahan permintaan serentak (11 Nov, CATATAN_PERBAIKAN 2aw):** uji baru `test:enrollment-concurrency` mengirim permintaan pada detik yang sama dari beberapa login. Hasilnya: peserta yang menekan *Ajukan* dari tiga perangkat sekaligus tetap menghasilkan satu pengajuan; dua admin yang memutuskan bersamaan menghasilkan satu keputusan (yang kalah diberi tahu "sudah diputuskan"); pendaftaran course tidak pernah ganda; kirim ulang yang bersamaan tercatat satu kali. 15/15 lulus tanpa perubahan kode, jadi kunci di database terbukti bekerja.
- **Dokumen pendaftaran tercatat di server sebelum dikirim (11 Nov, CATATAN_PERBAIKAN 2aw):** dokumen yang diunggah di halaman course langsung tercatat di server dengan label *belum dikirim*, sehingga terlihat dan bisa dikirim dari HP atau laptop mana pun dengan akun yang sama. Unggahan terakhir yang dipakai bila dua perangkat mengganti dokumen yang sama, dan catatannya hilang begitu pengajuan terkirim. Berkas yang tidak terpakai dibersihkan dengan `npm run cleanup:enrollment-documents`. Bukti: `test:enrollment-uploads` 15/15 sesudah migrasi (2/15 sebelum).
- **Berkas formulir Full Training sampai ke admin dan bisa diganti saat perbaikan (11 Nov, Slide 22; CATATAN_PERBAIKAN 2ax):**
  - Sebelumnya: lima berkas di formulir Full Training (paspor, CV, surat penugasan, surat motivasi, foto) hanya dicatat namanya di browser. Admin tidak bisa membukanya, dan setelah *Minta Perbaikan* peserta tidak punya tempat untuk mengunggah ulang (temuan uji manual pemilik proyek).
  - Sekarang: berkas terkirim ke penyimpanan privat (PDF maks 10 MB, JPG/PNG maks 2 MB) dan bisa dibuka admin. Saat diminta perbaikan, tombol di notifikasi membuka halaman program yang menampilkan catatan admin dan kelima dokumen. Peserta cukup mengganti dokumen yang bermasalah lalu menekan **Send again**, dari perangkat mana pun. Pengajuan yang dikirim sebelum perbaikan ini harus melengkapi kelima dokumen sekali, karena berkasnya dulu tidak pernah terkirim.
  - Bukti: `test:full-training-documents` 19/19 sesudah migrasi (4/19 sebelum); PGlite 31/31; semua uji lain lulus; sudah diuji manual oleh pemilik proyek (11 Nov): mengunggah kelima berkas saat perbaikan, admin membuka berkas lalu menyetujui, dan halaman pengajuan peserta menampilkan *Accepted* beserta kelima dokumen yang terkirim.
- **Pengajuan lama yang tercatat dengan judul offering (11 Nov, CATATAN_PERBAIKAN 2ay):** sebelumnya notifikasi dan dashboard menganggapnya modul dan menautkan ke halaman yang tidak ada. Sekarang judul diterjemahkan ke kode offering, sehingga tautannya menuju halaman course yang benar. Tanpa migrasi. Bukti: bagian 5 `test:live-notifications` lulus (kode lama gagal 2 cek). Di intern-update tidak ada pengajuan seperti itu; `main` belum diperiksa.
- **Keputusan tampil langsung tanpa memuat ulang (11 Nov, Slide 13; CATATAN_PERBAIKAN 2ay):** sebelumnya keputusan admin baru terlihat saat halaman dimuat ulang. Sekarang *setujui*, *tolak*, *minta perbaikan*, dan keputusan kelulusan langsung muncul di lonceng, dashboard, dan halaman pendaftaran peserta (sekitar 0,4 detik lewat Supabase Realtime), dan antrean Persetujuan Peserta langsung menampilkan kiriman ulang. Peserta hanya menerima perubahan miliknya sendiri. Sumber notifikasi lain disegarkan tiap 60 detik. Bukti: `test:live-notifications` 14/14 sesudah migrasi (10/14 sebelum), semua uji lain lulus.
- **Operator mengelola Data Master lewat usulan (16 Nov, Slide 16; keputusan pemilik proyek; CATATAN_PERBAIKAN 2az):** Operator kini bisa membuka Data Master. Setiap perubahan yang ia simpan menjadi usulan di panel *Usulan Perubahan*, lalu Approver atau Admin **lain** menyetujui (perubahan diterapkan dengan aturan yang sama) atau menolak dengan alasan. Approver dan Admin tetap menyimpan langsung, dan setiap langkah tercatat. Bukti: `test:master-data-requests` 21/21 sesudah migrasi (5/21 sebelum). Sudah diuji manual oleh pemilik proyek (17 Nov): Operator mengusulkan, Approver/Admin menyetujui dan menolak dengan alasan.
- **Publisher menurunkan sementara dan menayangkan lagi (16 Nov, Slide 16; keputusan pemilik proyek; CATATAN_PERBAIKAN 2ba):** konten yang disetujui tetap langsung tayang (Slide 21). Lewat menu *Penayangan*, Publisher atau Admin bisa menurunkan sementara Course Offering, modul, publikasi Knowledge Hub, atau profil Expert dengan alasan; konten langsung hilang dari semua halaman publik dan tidak menerima pendaftaran baru. *Tayangkan lagi* mengembalikannya, dan selama diturunkan alur lain tidak bisa menayangkannya kembali. Belum: penjadwalan tayang, serta Events/Partnership/Community/About yang belum punya data di database. Bukti: `test:publication-hold` 16/16 sesudah migrasi (1/16 sebelum). Sudah diuji manual oleh pemilik proyek (17 Nov): modul diturunkan, hilang dari Academy, lalu ditayangkan lagi.
- **Full Training menjadi Course Offering: kehadiran dan pengalihan (16 Nov, Slide 23; keputusan pemilik proyek; CATATAN_PERBAIKAN 2bb):** menu *Kehadiran* untuk membuat sesi course angkatan dan mencatat Hadir/Terlambat/Izin/Tidak hadir per peserta; peserta melihat kehadirannya di halaman course. Program Full Training lama bisa ditautkan ke offering pengganti di Program Academy: pendaftar baru diarahkan ke course itu, sedangkan pengajuan yang sudah berjalan selesai di jalur lama. Kehadiran belum menjadi syarat lulus. Bukti: `test:offering-attendance` 14/14 sesudah migrasi (3/14 sebelum); semua 42 uji lulus. Sudah diuji manual oleh pemilik proyek (16 Nov, laptop): Master Course 13 modul dan offering `africa-fisheries-2026-b1` dibuat dan disetujui orang lain, program lama ditautkan, *Enroll Now* membawa ke course baru, peserta mengunggah 5 dokumen PDF dan disetujui, sesi "Hari 1 — Pembukaan" dicatat, dan peserta melihat kehadirannya. Datanya diperiksa ada di database Supabase, bukan di browser. Uji di HP menyusul (bagian B).
- **Celah keamanan kritis di kerangka aplikasi ditutup (18 Nov, CATATAN_PERBAIKAN 2bo):** TanStack Start, kerangka utama aplikasi, punya celah *reflected XSS* pada respons server function, yaitu jalur data antara browser dan server yang dipakai hampir semua halaman. Kerangka dinaikkan ke versi yang sudah diperbaiki (Start 1.169.4, Router 1.170.46), tanpa perubahan kode aplikasi. Advisori kritis 5 menjadi 0. Bukti: `build` lulus; uji alur peserta, trainer, Knowledge Hub, peran, dan formulir lulus; 12 halaman publik dan halaman login (termasuk Portal Admin dan Konsol Kurasi) dicek di browser terhadap hasil build dengan 83 panggilan server function berhasil dan 0 error. Sudah diuji manual oleh pemilik proyek (18 Nov, setelah `npm install`): login dan Dashboard, Portal Admin → Users, formulir Request a Training menandai kolom yang salah, dan `/kesiapanrilis` berjalan normal.
- **Konten situs dikelola tanpa mengubah kode: Dynamic CMS (18 Nov, kurikulum 3.1, Slide 13, 15, 16, 43; CATATAN_PERBAIKAN 2br):**
  - Sebelumnya: isi menu About, Community, Fellowship, Partnership, dan menu navigasi ditulis di kode, jadi admin butuh programmer untuk mengubahnya.
  - Sekarang: di Konsol Kurasi → **Konten Situs (CMS)**, Operator/Approver/Publisher/Admin membuat **halaman** dari blok (banner, teks, kartu, ajakan, FAQ, formulir, tautan) dan **formulir** (7 jenis kolom). Admin menyusun **menu navigasi** dua tingkat. Semua perubahan menjadi draf yang tayang setelah disetujui orang **lain**. Publisher bisa menurunkan dan menayangkan lagi. Kiriman formulir (wajib login, dibatasi per hari) dibaca pengelola dan bisa diekspor ke CSV.
  - Halaman yang belum punya isi CMS tetap memakai isi bawaannya. Bila menu CMS belum ada, Navbar tetap memakai 9 menu bawaan.
  - Aturan dijaga di database: tautan berbahaya ditolak, gambar diperiksa isinya (≤2 MB), dan simpanan dari dua perangkat tidak saling menimpa.
  - Bukti: PGlite 81/81; `test:cms` 30/30 sesudah migrasi (0/1 sebelum); uji browser terhadap hasil build 27/27, termasuk Approver menekan Setujui, pengunjung membuka halaman, dan pengguna mengirim formulir. Sudah diuji manual oleh pemilik proyek (19 Nov): Operator membuat halaman `uji-halaman` dengan teks dan tanya-jawab, Approver menyetujui, dan halaman tampil di `/p/uji-halaman`.
  - **Lanjutan 19 Nov (CATATAN_PERBAIKAN 2bs), dari temuan uji manual:**
    - dua blok baru: **Teks + gambar** (seperti pembuka About) dan **Galeri** (1–8 foto);
    - halaman CMS About/Community/Fellowship/Partnership tampil **di dalam bingkai menunya**, sehingga sidebar dan banner penutup tetap ada;
    - baris yang diketik tetap tampil sebagai baris baru.

    Migrasi `20261119010000` sudah dijalankan (19 Nov). Bukti: PGlite 90/90, `test:cms` 34/34, `test:form-validation` 142/142, uji browser 27/27 ditambah 15/15 untuk tampilan blok baru di layar lebar dan HP.
  - **Halaman CMS bisa ditemukan (19 Nov, CATATAN_PERBAIKAN 2bt):** halaman CMS otomatis muncul di bagian **"Halaman lain"** pada sidebar menunya. Halaman `/p/...` punya sidebar menunya sendiri, dan pencarian situs mendapat kategori **"Halaman situs"** yang mencari sampai isi blok. Tanpa migrasi. Bukti: uji browser 10/10.
  - **Uji manual 19 Nov (CATATAN_PERBAIKAN 2bw):**
    - **Formulir:** sudah diuji manual oleh pemilik proyek (19 Nov) dan lulus setelah perbaikan 2bu. `uji-form` dibuat, disetujui, dan diisi, lalu kirimannya masuk dan dihitung lencana CMS.
    - **Menu navigasi:** menu "Tentang BARUNA" sempat hilang. Di v2 label dan alamat Menu 9 diganti, padahal seharusnya ditambah Submenu, lalu di v3 Menu 9 dihapus. Menu dipulihkan sebagai v4 (sama dengan v1) lewat alur draf dan persetujuan. Isi `/about` tidak berubah.
    - **Masih perlu:** uji ulang dropdown submenu, dan peringatan di editor bila tautan halaman utama terhapus (usulan).
- **Aturan Kelulusan: minimal kehadiran (23 Nov, Slide 24, CATATAN_PERBAIKAN 2cf):**
  - Formulir Course Offering punya bagian **Aturan Kelulusan**, dengan minimal kehadiran 75% diusulkan untuk program angkatan baru.
  - Hadir dan Terlambat dihitung hadir; Izin dan Tidak hadir tidak.
  - Peserta yang kurang kehadiran tetap masuk Persetujuan Kelulusan dengan tanda merah. Database menolak Setujui, dan yang tersedia hanya Remedial.
  - Peserta melihat daftar syaratnya di halaman course dan di dashboard.
  - Program yang sudah ada mendapat 0%, jadi tidak berubah sebelum diatur.
  - Migrasi `20261123020000` (pengecek baris 87) sudah dijalankan 23 Nov.
  - Bukti: PGlite 14/14; `test:completion-attendance` **16/16**; `test:form-validation` 159/159; regresi kelulusan, sertifikat, program, dan dashboard lulus.
  - Belum diuji manual.
- **Penugasan Expert: ketersediaan expert dan persetujuan orang kedua (23 Nov, Slide 38, CATATAN_PERBAIKAN 2cg dan 2ch):**
  - **Ketersediaan (#4a):**
    - trainer mengisi Trainer Portal → **Availability**: status umum dan tanggal tidak tersedia;
    - setiap permintaan punya **tanggal kegiatan**;
    - expert yang cuti pada tanggal itu tidak bisa diusulkan atau disetujui; bentrok dengan penugasan lain hanya peringatan.
  - **Persetujuan (#4b):**
    - Operator/Admin **mengusulkan 1–3 kandidat** beserta alasannya;
    - **Approver/Admin lain** menyetujui satu kandidat atau mengembalikan usulan dengan alasan;
    - expert baru melihat permintaan setelah disetujui;
    - menu baru **Konsol Kurasi → Penugasan Expert** untuk Operator dan Approver.
  - Migrasi `20261123030000` dan `20261123040000` (pengecek baris 88–89) sudah dijalankan 23 Nov.
  - Bukti: PGlite 43/43 dan 46/46; `test:service-requests` **66/66**; `test:service-request-notifications` **18/18**; regresi konsol, expert, peran, dan notifikasi lulus; `tsc`, lint, dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (24 Nov), 9 langkah dengan 4 akun (Pemohon, Trainer, Operator, Approver), semuanya sesuai:
    - trainer menyimpan status *Limited* + Online dan mencatat cuti 10–12 Des 2026;
    - permintaan Speaker dengan tanggal 11 Des: kandidat bertanda merah dan usulan ditolak; setelah tanggal diubah ke 15 Des, usulan terkirim dan berstatus *Menunggu Persetujuan*;
    - trainer belum melihat permintaan sebelum disetujui;
    - Approver menerima notifikasi, mengembalikan usulan (Operator diberi tahu), lalu menyetujui usulan berikutnya; trainer menerima notifikasi dengan tanggal 15 Dec 2026;
    - riwayat pemohon hanya "Assigned an expert", tanpa nama kandidat lain atau catatan pengembalian;
    - tombol Tolak/Batalkan hanya tampil untuk Approver/Admin.
  - Temuan saat uji: tahun 6 digit (`262026`) sempat lolos dari kolom tanggal dan ditolak server dengan pesan mentah. Sudah diperbaiki (`e25d132`), lihat CATATAN_PERBAIKAN 2cg.
- **Kuis akhir modul: satu soal per layar, batas waktu, lanjut setelah refresh (9 Des, permintaan pemilik proyek untuk tes bahasa Inggris internal, CATATAN_PERBAIKAN 2dm):**
  - Trainer bisa mengisi batas waktu kuis akhir (0–300 menit, 0 = tanpa batas) di langkah 2 formulir modul; admin melihatnya saat review.
  - Peserta mengerjakan satu soal per layar dengan panel nomor soal, penghitung waktu, dan status simpan. Waktu berjalan sejak tombol Mulai dan tidak berulang bila halaman dimuat ulang. Saat waktu habis, jawaban terkirim otomatis.
  - Setiap jawaban langsung tersimpan di server: refresh, tab tertutup, atau pindah perangkat melanjutkan dari soal terakhir. Kirim ganda hanya dinilai sekali.
  - Migrasi `20261209010000` (pengecek baris 108) sudah dijalankan 9 Des.
  - Bukti: `test:quiz-session` **22/22**; `test:quiz-session-live` **23/23** setelah migrasi; `tsc` dan `build` lulus.
  - **Belum diuji manual.**
- **Jadwal buka–tutup kuis akhir dari Konsol (9 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2do):**
  - Admin/Operator mengatur jam buka dan jam tutup (WIB) per modul di Konsol → Pemantauan Progres.
  - Peserta tidak bisa memulai kuis di luar jadwal. Saat jadwal belum dibuka, peserta melihat hitung mundur. Di jam tutup, semua kuis yang masih dikerjakan berakhir dan jawaban terkirim otomatis.
  - Migrasi `20261209030000` (pengecek baris 110) sudah dijalankan 9 Des.
  - Bukti: `test:quiz-session` **39/39**; `test:quiz-session-live` **46/46** setelah migrasi (11 cek jadwal); regresi `test:quiz-shuffle-live` 10/10; `tsc` dan `build` lulus.
  - **Belum diuji manual.**
- **Audit kesiapan tes serentak (9 Des, CATATAN_PERBAIKAN 2dp):**
  - Sesi kuis yang ditinggal peserta (laptop mati / tab ditutup) bisa dinilai admin lewat tombol "Nilai sesi tertinggal" di Konsol → Pemantauan Progres, dari jawaban yang sudah tersimpan. CSV membedakan "Sedang mengerjakan / belum dikirim" dari "Belum mengerjakan".
  - Simpan jawaban dicoba ulang otomatis saat jaringan putus sesaat. Login yang kena batas per IP menampilkan pesan yang jelas.
  - Selama kuis berjalan, soal tidak bisa disalin, dipotong, diklik kanan, diseret, atau dicetak.
  - Peserta tetap melihat nilainya sendiri (terakhir dan terbaik) di halaman kuis setelah muat ulang, termasuk ketika kesempatannya sudah habis.
  - Tanpa migrasi baru.
  - Bukti: `test:quiz-session-live` **53/53** (termasuk nilai sendiri setelah muat ulang), `test:quiz-scores-csv` 9/9, regresi `test:quiz-shuffle-live` 10/10, `tsc` dan `build` lulus.
  - **Belum diuji manual.**
- **Panduan Layanan BARUNA dan Asisten yang memahami alur bisnis (15 Des, CATATAN_PERBAIKAN 2eg):**
  - 19 topik panduan (Indonesia dan Inggris) di `/help/panduan/<topik>`, juga terdaftar di halaman Bantuan: akun dan peran, tata kelola, Academy, pendaftaran, biaya dan tagihan, belajar dan kehadiran, kelulusan dan sertifikat, Request a Training dan TNA, Knowledge Hub dan kontribusi, Experts, trainer, meminta expert, notifikasi, menu lain, data pribadi, dan Asisten.
  - Isinya hanya alur yang sudah berjalan, tanpa nominal tarif atau angka SLA yang belum resmi.
  - Asisten BARUNA menjawab pertanyaan alur (misalnya "bagaimana alur Request a Training", "apakah tetap lulus kalau belum bayar") dari panduan ini dengan sitasi ke halaman panduannya.
  - Tanpa migrasi. Bukti: `test:ai-assistant` 52/52, uji pertanyaan nyata dengan Gemini, `tsc` dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Asisten BARUNA tahan salah ketik dan tahu modul/publikasi milik setiap expert (15 Des, CATATAN_PERBAIKAN 2eh):**
  - Kata salah ketik (mis. "pendaftran", "certifcate") dibetulkan ke kata terdekat yang ada di konten BARUNA sebelum sumber dicari.
  - Sumber modul menyebut trainer penyusunnya, sumber publikasi menyebut penulisnya, dan profil expert memuat daftar modul dan publikasinya. Pertanyaan seperti "modul dari trainerok apa saja?" dijawab dengan daftar yang benar.
  - Nama expert tidak lagi tertukar dengan kata umum ("trainerok" bukan "trainer").
  - Tanpa migrasi. Bukti: `test:ai-assistant` 69/69, uji pertanyaan nyata dengan Gemini, `tsc` dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Asisten BARUNA menjawab pertanyaan daftar, keahlian, trainer, jadwal, dan Events dengan benar (15 Des, CATATAN_PERBAIKAN 2ei):**
  - "Siapa saja expert/trainer" menyebut semuanya.
  - Pertanyaan berbahasa Indonesia menemukan keahlian berbahasa Inggris ("pengolahan ikan" ke Fish Processing).
  - Status trainer, bidang keahlian, dan tanggal program terbaca AI. Pertanyaan "saat ini" dibandingkan dengan tanggal hari ini.
  - Pertanyaan event diarahkan ke halaman Events, karena daftar kegiatannya belum terhubung dengan data.
  - Tanpa migrasi. Bukti: `test:ai-assistant` 76/76, uji 20+ pertanyaan nyata dengan Gemini, `tsc` dan `build` lulus.
  - Batas: jadwal sebagian besar program belum diisi, kontak resmi di Bantuan masih alamat contoh (keputusan mentor), dan prosedur Partnership belum ada.
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Chat dengan petugas lewat Crisp (16 Des, CATATAN_PERBAIKAN 2ej):**
  - Tombol bulat **Chat dengan petugas** di kanan bawah, terpisah di bawah tombol Asisten seperti SiLaras, membuka live chat Crisp. Tombol ini bisa dipakai tanpa login.
  - Hanya aktif bila `VITE_CRISP_WEBSITE_ID` diisi. Skrip Crisp baru dimuat setelah pengguna memilih chat.
  - Chat tidak tampil di halaman belajar dan kuis. Sesi di-reset saat keluar akun atau berganti akun di komputer bersama.
  - Tanpa migrasi. Bukti: `test:livechat` 20/20, uji browser dengan ID uji, `tsc` dan `build` lulus.
  - Pemakaian layanan pihak ketiga menunggu keputusan mentor (MENUNGGU_ARAHAN_MENTOR butir 17).
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Arsip lalu pulihkan tidak lagi menghapus status "menunggu revisi kontributor" (16 Des, CATATAN_PERBAIKAN 2em):**
  - Pengajuan yang menunggu revisi tetap menunggu revisi setelah diarsipkan lalu dipulihkan. Versi yang disetujui tayang kembali, dan kurator tidak bisa menyetujui draf yang belum dikirim kontributor.
  - Pengajuan yang sudah terdampak diperbaiki otomatis oleh migrasi.
  - Migrasi `20261216010000_kr_restore_keeps_revision_state` (pengecek 116) sudah dijalankan 16 Des. Bukti: diff fungsi dengan aslinya, `tsc` dan `build` lulus, dan data pengajuan rumpon konsisten setelah migrasi.
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Tombol Arsipkan dan Pulihkan di Verifikasi Publikasi berfungsi terlihat (16 Des, CATATAN_PERBAIKAN 2el):**
  - Teks tombol tidak lagi hilang saat disorot. Perbaikan ini berlaku untuk semua tombol serupa di aplikasi.
  - Setelah Arsipkan, Pulihkan, atau keputusan lain dipilih, formulir konfirmasi langsung tampil di layar.
  - Tanpa migrasi. Bukti: uji logika kelas tombol 5/5, `tsc` dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Saran kurasi Knowledge Hub untuk kurator (16 Des, CATATAN_PERBAIKAN 2ek, kurikulum 4.1 hari 5):**
  - Di Verifikasi Publikasi, modal Periksa & Keputusan untuk pengajuan yang menunggu kurasi punya tombol **Minta saran**. Hasilnya ringkasan, saran topik dari Data Master, saran kata kunci, dan hal yang perlu diperiksa.
  - Saran tidak disimpan dan tidak mengubah pengajuan. Pemutus bisa menyalin saran atau menyisipkannya ke catatan keputusan, lalu memutuskan seperti biasa.
  - Nama, email, dan instansi penulis tidak dikirim ke AI, dan isi berkas tidak dibaca. Saran memakai jatah harian dan log Asisten BARUNA. Tanpa AI, panel tetap memberi saran dari aturan sederhana.
  - Tanpa migrasi. Bukti: `test:curation-assist` 39/39, uji Gemini dengan pengajuan nyata, `tsc` dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Konten terkait di halaman detail (16 Des, CATATAN_PERBAIKAN 2ep, kurikulum 4.2 hari 3):**
  - Halaman publikasi Knowledge Hub, program, modul mandiri, dan profil expert menampilkan publikasi, program, modul, dan expert yang membahas hal yang sama. Setiap saran menyebut kata yang sama.
  - Dipilih dari topik, kata kunci, dan judul (termasuk padanan Indonesia–Inggris). Hanya data dari database; panel tidak tampil bila tidak ada yang cukup mirip.
  - "Related Resources" di publikasi tidak lagi diisi publikasi acak.
  - Katalog memakai cache bersama dengan `/search`, sehingga tidak menambah beban Supabase.
  - Tanpa migrasi. Bukti: `test:related` 30/30, uji 14 halaman detail asli di Chrome, `/search` tetap 90 entri, `tsc` dan `build` lulus.
  - Belum diuji manual.
- **Pencarian situs yang lebih pintar (16 Des, CATATAN_PERBAIKAN 2eo, kurikulum 4.2 hari 2):**
  - `/search` tahan salah ketik ("budidya" menampilkan "Menampilkan hasil untuk budidaya") dan mengerti padanan Indonesia–Inggris ("pengolahan ikan" menemukan expert Fish Processing, "seaweed" menemukan program rumput laut).
  - Kalimat alami dan kata sambung tidak lagi membuat hasil kosong. Kata pendek seperti "ai", "es", dan "di" hanya cocok sebagai kata utuh.
  - Data asli selalu di atas data contoh. Angkatan dari program yang sama digabung menjadi satu hasil dengan keterangan jumlah angkatan.
  - Panduan Layanan ikut dicari. Ikon bintang dibuang dan teks halaman dwibahasa.
  - Tanpa migrasi. Bukti: `test:search` 53/53, `test:ai-assistant` 76/76, audit ulang 50 kata kunci di halaman asli (kueri tanpa hasil 13 menjadi 3, data contoh di posisi pertama 7 menjadi 0), `tsc` dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (16 Des 2026).
- **Presentation Mode dan Demo dihapus; tombol Asisten jadi lingkaran; jawaban di luar BARUNA tanpa sumber acak (15 Des, CATATAN_PERBAIKAN 2ef):**
  - Tombol Presentation Mode, sakelar Demo Mode, dan halaman `/demo` dihapus atas keputusan pemilik proyek. Flag lama di browser dihapus otomatis, sehingga tidak ada pengajuan yang diam-diam tidak tersimpan.
  - Tombol Asisten BARUNA berupa lingkaran ikon di kanan bawah, seperti SiLaras.
  - Pertanyaan di luar BARUNA dijawab dengan keterangan bahwa informasinya tidak tersedia, tanpa daftar sumber yang tidak berkaitan. Halaman Tentang BARUNA dan FAQ Bantuan (diperbarui, tanpa Mode Presentasi) ikut menjadi sumber. Pertanyaan berbahasa Inggris dijawab dalam bahasa Inggris.
  - Tanpa migrasi. Bukti: `test:ai-assistant` 38/38, uji pertanyaan nyata dengan Gemini, regresi `test:tna` 77/77, `tsc` dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (15 Des 2026).
- **Chat Asisten BARUNA melayang (15 Des, CATATAN_PERBAIKAN 2ee):**
  - Tombol Asisten BARUNA (lingkaran ikon sejak 2ef) di kanan bawah setiap halaman publik membuka jendela chat seperti chatbot SiLaras, dengan mesin, jatah, dan log yang sama dengan `/assistant`.
  - Percakapan tetap ada saat pindah halaman (per tab dan per akun).
  - Disembunyikan di Konsol, Portal Admin, halaman masuk, serta halaman belajar dan kuis.
  - Tanpa migrasi. Bukti: `tsc` dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (15 Des 2026).
- **Asisten BARUNA (15 Des, kurikulum 4.1 AI Assistant, CATATAN_PERBAIKAN 2ed):**
  - Halaman `/assistant` (tautan di Pencarian) untuk akun yang login. Pertanyaan dijawab hanya dari konten BARUNA yang sudah terbit (Knowledge Hub, program pelatihan, modul mandiri, expert, halaman situs), dengan sumber bernomor yang bisa diklik.
  - Tanpa kunci layanan AI di server, asisten berjalan dalam mode tanpa AI: sumber dan kutipan yang paling relevan. Saat AI gagal atau kuota habis, asisten otomatis kembali ke mode ini.
  - Jatah harian per akun (bawaan 20). Email, nomor HP, dan NIK di pertanyaan disamarkan.
  - Konsol → Asisten AI (Approver/Admin): saklar aktif, jatah, pemakaian, dan log setiap pertanyaan.
  - Migrasi `20261215010000` (pengecek baris 115) sudah dijalankan 15 Des.
  - Bukti: `test:ai-assistant` **31/31**; `test:ai-assistant-live` **30/30** (jatah, kiriman paralel, log hanya oleh server, akses Konsol, nonaktif, jawaban bersumber, penyamaran email); `tsc` dan `build` lulus.
  - Mode AI (Gemini `gemini-3.5-flash-lite`, kunci pribadi hanya di `.env` lokal) diuji 15 Des: `test:ai-assistant-live` 30/30 dengan jawaban AI bersitasi; pertanyaan di luar BARUNA ditolak; galat sementara Google (503) dicoba ulang sekali. Akun resmi untuk server bersama menunggu butir 16 MENUNGGU_ARAHAN_MENTOR.
  - Sudah diuji manual oleh pemilik proyek (15 Des 2026).
- **Notifikasi keputusan untuk pengusul draf dan tanda terima pendaftaran (14 Des, kurikulum 3.2, CATATAN_PERBAIKAN 2ec):**
  - Penyusun draf Program Academy (Master Course, Course Offering) dan draf CMS (halaman, formulir, menu) menerima keputusan atas drafnya di lonceng: disetujui, perlu diperbaiki (dengan catatan), atau ditolak. Riwayat perbaikan tetap ada setelah draf dikirim ulang.
  - Operator yang mengusulkan perubahan Data Master menerima keputusan dan alasannya.
  - Peserta menerima tanda terima saat mengirim pendaftaran, dan "Perbaikan pendaftaran diterima" saat mengirim ulang.
  - Hanya kejadian sejak 14 Des yang diumumkan, jadi tidak ada tumpukan notifikasi lama.
  - Tanpa migrasi. Bukti: `test:proposal-notifications` 18/18, `test:proposal-notifications-live` 18/18 (RPC asli lewat lonceng), regresi lonceng 8 uji lulus; `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des):** tanda terima pendaftaran dan "Perbaikan pendaftaran diterima" setelah kirim ulang; draf Master Course diminta perbaikan (catatan tampil, tautan membuka draf), lalu dikirim ulang dan ditolak (dua notifikasi, "ditolak" di atas).
- **Dashboard Operator (14 Des, kurikulum 3.4, CATATAN_PERBAIKAN 2ea):**
  - Menu Konsol → Dashboard Operator, untuk Operator, Approver, dan Admin.
  - 6 antrean pekerjaan beserta umur dan tanda terlambat, sesi yang kehadirannya belum dicatat, serta peserta yang perlu ditindaklanjuti (remedial, belum mulai 3 hari, tidak aktif 7 hari; sama dengan pengingat belajar). Ada ekspor CSV.
  - Tanpa migrasi. Bukti: `test:operator-dashboard` 12/12, uji Chrome dengan database asli 9/9 (angka antrean sama dengan database, operator bisa membuka, peserta tidak); `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des):** Dashboard Operator dibuka operator dengan keterangan "setiap 2 menit", 6 kartu cocok dengan menu tujuannya, kehadiran belum dicatat dan pilihan alasan tindak lanjut sesuai, CSV terunduh, dan peserta tidak bisa membuka.
- **Audit bom waktu 2dv–2ea (14 Des, CATATAN_PERBAIKAN 2eb):**
  - Laporan Manajemen tidak lagi memuat ulang seluruh tabel setiap 30 detik; Dashboard Operator memuat ulang tiap 2 menit dan hanya membaca progres peserta yang masih belajar; indikator pembayaran tidak gagal saat program bertagihan lebih dari 100.
  - Terbuka: popup saran menyala otomatis saat migrasi dijalankan di `main` (dimatikan lewat migrasi baru setelah uji internal).
  - Tanpa migrasi. Bukti: `test:operator-dashboard` 14/14, `test:report-payments` 18/18, uji Chrome Dashboard Operator 9/9; `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des)** bersama 2dy, 2dz, dan 2ea: laporan tidak dimuat ulang sendiri, Dashboard Operator diperbarui tiap 2 menit.
- **Filter satu program di Laporan Manajemen (14 Des, kurikulum 3.4, CATATAN_PERBAIKAN 2dz):**
  - Pilihan "Program" di samping periode menyaring indikator Academy, rincian program, dan pembayaran ke satu Course Offering.
  - Bagian yang tidak terkait satu program disembunyikan, dengan keterangan dan tombol "Tampilkan semua program". CSV mencantumkan programnya.
  - Tanpa migrasi. Bukti: `test:management-report` 25/25, `test:report-sections` 19/19, `test:report-payments` 18/18, uji Chrome dengan database asli 8/8; `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des):** program "Uji Berbagi Biaya Angkatan 1" menampilkan keterangan biru, bagian non-program tersembunyi, 2 tagihan dan 1 baris rincian program; program tanpa tagihan menunjukkan 0; CSV memuat baris Program; "Tampilkan semua program" mengembalikan semua bagian.
- **Indikator pembayaran di Laporan Manajemen (14 Des, kurikulum 3.4, CATATAN_PERBAIKAN 2dy):**
  - Konsol Kurasi → Laporan Manajemen kini punya bagian **Pembayaran**.
  - Dalam periode: tagihan terbit, bukti dikirim, diverifikasi, ditolak, dibatalkan, nominal, dan median waktu verifikasi.
  - Saat ini: belum dibayar, menunggu verifikasi (termasuk yang lebih dari 2 hari), dan nominal belum lunas.
  - Rincian per pembayar, per tujuan, dan per program, plus CSV.
  - Tanpa migrasi. Bukti: `test:report-payments` 18/18, `test:report-sections` 19/19, uji Chrome dengan database asli 3/3; `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des):** bagian Pembayaran sama dengan Konsol → Tagihan → Rekonsiliasi pada periode yang sama, dan CSV terbuka rapi di Excel.
- **Temuan uji beberapa laptop kantor (11 Des, CATATAN_PERBAIKAN 2dx):**
  - Jawaban kuis sela yang sudah dipilih kini pulih setelah refresh (disimpan di browser sampai dikirim).
  - Satu permintaan yang menggantung tidak lagi menahan pemutar ("Memuat soal…" lama, posisi tercatat berhenti): browser dan server kini memakai batas waktu, dan panggilan yang aman diulang dicoba lagi.
  - Setelah biodata tersimpan, tombol "Lanjut ke Pelatihan" ada di samping tombol Simpan dan halaman bergulir ke pesan berhasil.
  - Tampilan popup saran diperbarui secara formal (skala 1–5 berlabel, tombol pilihan, "Nanti saja"), dan Konsol menampilkan rata-rata, kategori, serta sebaran penilaian. Tampilan kuis sela tetap seperti semula.
  - Tanpa migrasi. Bukti: uji Chrome 8/8 (refresh di tengah kuis sela) + pemeriksaan ulang 9/9; `test:rpc-retry` 12/12; `test:interactive-video` 51/51; `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des):** jawaban kuis sela pulih setelah refresh dan tidak muncul lagi setelah lulus, tombol "Lanjut ke Pelatihan" ada di samping Simpan biodata, dan popup saran tampil formal (skala 1–5 berlabel, tanpa emoji).
- **Popup saran saat menunggu sertifikat dan pencarian admin otomatis (11 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2dw):**
  - Selama menunggu persetujuan sertifikat, peserta diajak memberi saran tentang LMS (website masih tahap pengembangan). Saran tersimpan atas nama dan email akun yang login, lalu dibaca dan diekspor CSV di Konsol Kurasi → Peserta → **Saran Uji Coba** (menu sementara).
  - Popup dinyalakan/dimatikan dari menu itu (Approver/Admin). Setelah uji internal selesai, cukup klik "Matikan popup".
  - Mengisi saran tidak wajib: cukup pilih penilaian untuk mengirim, atau tutup popup. Migrasi `20261211020000` (pengecek baris 114) sudah dijalankan 11 Des; `test:lms-feedback-live` 20/20.
  - Pencarian di Portal Admin → Users berjalan otomatis saat mengetik.
  - Migrasi `20261211010000` (pengecek baris 113) sudah dijalankan 11 Des. Bukti: `test:lms-feedback` 17/17, `test:lms-feedback-live` **18/18**, uji Chrome 9/9 (popup "Dikirim sebagai" nama + email, menu Konsol, matikan popup); `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des):** popup muncul sendiri dengan "Dikirim sebagai" nama dan email akun, kirim tanpa penilaian ditolak, "Nanti saja" menutup tanpa mengirim, popup tetap terbuka saat sertifikat terbit, saran tampil di Saran Uji Coba (rata-rata, sebaran, CSV), dan pencarian Portal Admin → Users menyaring sendiri saat mengetik.
- **Status "menunggu keputusan" berubah sendiri tanpa refresh (10 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2dv):**
  - Diaudit satu per satu: sertifikat modul, pembayaran, Request a Training, permintaan layanan expert, lamaran expert dan trainer, modul yang diajukan trainer, permintaan peran, kiriman Knowledge Hub, draf ke reviewer, serta pendaftaran (cadangan bila Realtime diblokir jaringan).
  - Halaman yang menampilkan status menunggu mengecek ulang tiap 15 detik dan berhenti sendiri setelah keputusan datang. Lonceng notifikasi juga memuat ulang status di halaman terbuka setiap ada notifikasi baru. Isi ruang belajar tidak ikut dimuat ulang.
  - Tanpa migrasi. Bukti: `test:live-refresh` 20/20; uji Chrome 7/7 (sertifikat muncul sendiri 15,7 detik setelah disetujui, tanpa muat ulang); `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (14 Des):** sertifikat modul dan permintaan peran berubah sendiri dalam ±15 detik setelah diputus akun lain, tanpa menekan refresh.
- **Simulasi 30 penonton video interaktif serentak (10 Des, CATATAN_PERBAIKAN 2du):**
  - Salinan modul tes asli (video YouTube 5:41, 2 titik kuis × 5 soal, kuis akhir 10 soal) lewat build produksi di laptop: 30 peserta menonton sampai selesai, termasuk yang salah jawab, refresh, laptop tertutup 60 detik, dan laptop mati saat kuis akhir.
  - Percobaan pertama: hasil akhir benar, tetapi 5 dari 2012 permintaan gagal karena koneksi laptop ke Supabase sempat tersendat, dan 1 peserta ditarik mundur di titik kuis. Sudah diperbaiki: server mengulang otomatis panggilan yang aman diulang, dan pemutar menunggu sinkron di titik kuis.
  - Percobaan kedua: **0 dari 2010 permintaan gagal**. Video selesai 30/30, titik kuis 60/60, nilai 30/30, CSV 30 baris; laporan posisi rata-rata 0,66 detik. `test:rpc-retry` 10/10.
  - Wi-Fi dan internet kantor belum ikut diuji (perlu gladi sungguhan).
- **Kuis sela untuk video YouTube (10 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2dt):**
  - Trainer bisa memakai video YouTube (disarankan Unlisted) sebagai video interaktif. Video berhenti di menit yang ditentukan, soal wajib dijawab benar, bagian yang belum ditonton tidak bisa dilompati, kecepatan dikunci 1×, dan kuis akhir terbuka setelah video selesai, sama seperti video yang diunggah, tetapi **tanpa memakai kuota Supabase**.
  - Google Drive tetap tidak bisa dipakai untuk kuis sela, karena pemutarnya tidak bisa dikendalikan.
  - Migrasi `20261210010000` (pengecek baris 112) sudah dijalankan 10 Des.
  - Bukti: `test:interactive-video` 51/51; `test:interactive-video-live` **59/59** (10 cek YouTube); uji API YouTube di Chrome 8/8; uji ujung-ke-ujung di aplikasi 9/9 (video berhenti di titik kuis, jawaban benar melanjutkan video, server mencatat lulus, lompatan ditolak); `tsc` dan `build` lulus.
  - **Sudah diuji manual oleh pemilik proyek (10 Des):** trainer mengisi 5 soal di menit 1:00 (kolom menit bisa diketik 2:30, tempel cepat soal), lalu peserta menonton dari laptop kantor lewat Wi-Fi ke server di laptop pemilik proyek. Soal kuis sela tidak bisa disalin. Baru 1 peserta di 1 laptop; banyak peserta sekaligus belum diuji manual.
- **Video modul dari tautan Google Drive (9 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2ds):**
  - Trainer bisa menempel tautan berkas Google Drive (selain YouTube/Vimeo) di langkah 3, dan video diputar di Ruang Belajar tanpa memakai kuota Supabase.
  - Sebelumnya tautan Drive diterima tetapi tampil sebagai kotak hitam. Sekarang tautan yang tidak bisa diputar ditolak di formulir.
  - Formulir mengingatkan izin berbagi "Siapa saja yang memiliki link" dan bahwa YouTube Unlisted lebih stabil untuk banyak penonton.
  - Tanpa migrasi.
  - Bukti: `test:video-links` **14/14**, `tsc` dan `build` lulus.
  - **Belum diuji manual** (perlu berkas Drive sungguhan).
- **Tambah waktu kuis saat gangguan (9 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2dr):**
  - Admin/Operator bisa menambah waktu untuk semua peserta yang sedang mengerjakan lewat Konsol → Pemantauan Progres → panel jadwal → "Tambah waktu semua peserta". Jam tutup ikut mundur, dan layar peserta menyesuaikan dalam ±30 detik tanpa muat ulang.
  - Memundurkan jam tutup kini juga berlaku bagi peserta yang sudah mulai.
  - Migrasi `20261209040000` (pengecek baris 111) sudah dijalankan 9 Des.
  - Bukti: `test:quiz-session-live` **62/62** (9 cek tambah waktu); regresi `test:quiz-shuffle-live` 10/10; `tsc` dan `build` lulus.
  - **Belum diuji manual.**
- **Simulasi tes kuis serentak 30 peserta (9 Des, CATATAN_PERBAIKAN 2dq):**
  - Build produksi di laptop, 30 peserta (3 di antaranya laptop mati): 717 permintaan dengan 0 gagal, simpan jawaban rata-rata 0,4 detik, kirim 1,4 detik, dan 30/30 nilai tercatat.
  - Catatan: login 31 akun pada detik yang sama dari satu IP ditolak Supabase. Bila tersebar dalam 60 detik, tidak ada yang ditolak. Peserta diminta login 10–15 menit sebelum tes.
  - Wi-Fi kantor belum ikut diuji (perlu gladi sungguhan).
- **Batas percobaan kuis, pembahasan bisa disembunyikan, unduh nilai CSV (9 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2dn):**
  - Trainer mengisi batas percobaan (0–10, 0 = tanpa batas) dan bisa mematikan pembahasan jawaban setelah lulus. Peserta yang kesempatannya habis tidak bisa memulai lagi.
  - Admin, operator, dan approver bisa mengunduh nilai kuis per modul (CSV) dari Konsol → Pemantauan Progres.
  - Migrasi `20261209020000` (pengecek baris 109) sudah dijalankan 9 Des.
  - Bukti: `test:quiz-session` **29/29**, `test:quiz-scores-csv` **8/8**, `test:quiz-session-live` **35/35** setelah migrasi; `tsc` dan `build` lulus.
  - **Belum diuji manual.**
- **Login tidak gagal lagi bila diketik sebelum halaman selesai dimuat (8 Des, temuan gladi otomatis 30 peserta, CATATAN_PERBAIKAN 2dl):**
  - Di Wi-Fi lambat, email dan kata sandi yang diketik sebelum JavaScript aktif kini tetap terkirim. Sebelumnya tombol Masuk gagal dengan `missing email or phone` walaupun email terlihat di kolom.
  - Berlaku juga untuk form daftar (kecuali nomor HP) dan lupa kata sandi.
  - Tanpa migrasi.
  - Bukti: uji Chrome dengan JS diperlambat 6 detik (login berhasil, sebelumnya gagal); `tsc`, `test:form-validation` **159/159**, dan `build` lulus (diulang di laptop pengembang).
  - **Belum diuji manual.**
- **Unggah dan tombol salin lewat http alamat jaringan (8 Des, temuan uji beban, CATATAN_PERBAIKAN 2dk):**
  - Foto profil, lampiran modul trainer, dokumen pendaftaran trainer, dan lampiran Request a Training kini bisa diunggah saat BARUNA dibuka dari perangkat lain lewat `http://<IP>:<port>` (tanpa HTTPS). Sebelumnya gagal dengan `crypto.randomUUID is not a function`.
  - Tombol salin (tautan klaim, laporan minggu, bagikan event, tautan dan sitasi Knowledge Hub) memakai cara cadangan di http; sitasi tidak lagi mengaku "berhasil" bila gagal.
  - Tanpa migrasi.
  - Bukti: `test:browser-safe` **4/4**; uji Chrome di konteks tidak aman terhadap build produksi (foto profil terunggah dan tersimpan, salin cadangan berhasil); `tsc` dan `build` lulus.
  - Catatan lingkungan: Chrome di laptop server sendiri sangat lambat membuka alamat jaringannya sendiri (dev maupun produksi), sedangkan lewat `localhost` normal. Untuk uji coba kantor pakai build produksi dan uji dari perangkat lain.
  - **Belum diuji manual.**
- **Audit bom waktu pembayaran (7 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2dj):**
  - Tagihan biaya sertifikat yang dibatalkan kini bisa diterbitkan ulang dari Konsol → Tagihan ("Terbitkan ulang tagihan sertifikat"), sehingga sertifikat tidak tertahan selamanya.
  - Daftar kerja staf (lonceng dan angka menu Tagihan) dihitung sekali per course dan daftar bukti menunggu dibatasi 50 terbaru dengan jumlah total, agar tidak melambat saat peserta bertambah.
  - Batasan yang dicatat: berkas bukti yang tidak jadi dikirim tertinggal di penyimpanan, nominal tagihan menunggu tarif PNBP (tagihan lunas tanpa nominal terkunci), nomor tagihan bisa melompat, course bertagihan tidak bisa dihapus. Pertanyaan mentor di MENUNGGU_ARAHAN_MENTOR butir 13 nomor 5.
  - Migrasi `20261207070000` (pengecek baris 107) sudah dijalankan 7 Des.
  - Bukti (8 Des): `test:payment-certificate-live` **27/27** (termasuk tagihan sertifikat dibatalkan → terbit ulang bernomor lain → lunas → sertifikat terbit, dan daftar bukti dibatasi dengan total). Regresi lulus: payment-scheme 69/69, payment-scheme-live 24/24, payment-bills-live 35/35, payment-proof-live 44/44, offering-cover-live 13/13, certificate-path 28/28, completion-approval 26/26, completion-attendance 16/16, certificate-sheet 13/13, academy-programs 21/21, academy-guards 13/13, console-badges 8/8, live-notifications 14/14, participant-dashboard 30/30, lifecycle; build lulus.
  - **Belum diuji manual.**
- **Gambar sampul per Course Offering (7 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2di):**
  - Formulir Course Offering punya kolom Gambar sampul angkatan (opsional), lewat draf dan persetujuan; aturan berkas sama dengan sampul Master Course (PNG/JPG/WebP maks 2 MB, isi diperiksa server).
  - Katalog memakai sampul angkatan, lalu sampul Master Course, lalu gambar bawaan.
  - Migrasi `20261207060000` (pengecek baris 106) sudah dijalankan 7 Des.
  - Bukti: `test:offering-cover-live` 13/13, regresi Program Academy, pembayaran, sertifikat, dan katalog lulus, build lulus.
  - **Belum diuji manual.**
- **Pembayaran dan sertifikat, serta rekonsiliasi (7 Des, kurikulum 3.3 hari 4, Slide 46, CATATAN_PERBAIKAN 2dh):**
  - Kelulusan tidak bergantung pembayaran; sertifikat terbit saat lulus bila pembayaran beres. Untuk "Gratis belajar", tagihan biaya sertifikat terbit otomatis saat lulus disetujui, dan sertifikat terbit otomatis setelah lunas.
  - Formulir Program Academy kini menerima kursus mandiri "Berbayar" dan "Gratis belajar".
  - Konsol → Tagihan → Rekonsiliasi: semua tagihan lintas offering dengan filter periode (WIB), status, offering, pencarian, ringkasan, dan Unduh CSV.
  - Migrasi `20261207050000` (pengecek baris 105) sudah dijalankan 7 Des.
  - Bukti: `test:payment-certificate-live` 20/20, `test:certificate-path` 28/28, regresi lulus, build lulus.
  - **Sudah diuji manual oleh pemilik proyek (7 Des):** kursus "Gratis belajar, sertifikat berbayar" dibuat, peserta belajar tanpa bayar, kelulusan disetujui dan tagihan biaya sertifikat terbit otomatis, bukti dikirim dan diverifikasi, sertifikat terbit otomatis, rekonsiliasi menampilkan tagihannya. Temuan: label "Gratis" dan "Gratis belajar" terlalu mirip, sudah diperjelas (CATATAN 2dh).
- **Bukti bayar, verifikasi, dan akses belajar setelah lunas (7 Des, kurikulum 3.3 hari 3, Slide 46, CATATAN_PERBAIKAN 2df):**
  - Peserta mengirim bukti bayar (PDF maks 10 MB, JPG/PNG maks 2 MB, nomor transaksi opsional) dari panel "Your bill"; alasan penolakan tampil dan bisa kirim ulang.
  - Approver/Admin di Konsol → Tagihan: Lihat bukti, Verifikasi lunas, Tolak bukti (dengan alasan), atau Unggah bukti atas nama pembayar. Pengunggah bukti tidak bisa memverifikasinya sendiri (empat mata).
  - Course berbayar tertutup sampai setiap pihak yang ditagih lunas, termasuk sebelum tagihan diterbitkan (temuan uji manual 7 Des, CATATAN 2dg): tab selain Overview dikunci dan progres tidak bisa dicatat. Course gratis dan dana pemerintah tidak terpengaruh. Kelulusan dan sertifikat tidak diubah (Slide 22/24).
  - Notifikasi: peserta (tagihan diterbitkan, bukti ditolak, lunas, dibatalkan), pengelola (peserta belum ditagih), Approver/Admin (bukti menunggu verifikasi orang lain); angka di menu Tagihan.
  - Migrasi `20261207030000` (pengecek baris 103) sudah dijalankan 7 Des.
  - Migrasi `20261207040000` (pengecek baris 104) sudah dijalankan 7 Des.
  - Bukti: `test:payment-proof-live` 44/44, `test:payment-scheme` 66/66, regresi lulus (certificate-path disesuaikan, 28/28), build lulus.
  - **Sudah diuji manual oleh pemilik proyek (7 Des):** peserta baru mendaftar ke course berbayar dan tab terkunci; notifikasi "Peserta belum ditagih" dan angka menu Tagihan; tagihan diterbitkan dan peserta diberi tahu; kirim bukti, ditolak dengan alasan, kirim ulang; verifikasi lunas; bukti LRPT diunggah admin atas nama sponsor dan hanya bisa diverifikasi admin lain; setelah semua lunas, notifikasi lunas dan Learning Modules terbuka.
- **Tagihan Course Offering (7 Des, kurikulum 3.3 hari 2, Slide 46 "Buat/Terbitkan Billing", CATATAN_PERBAIKAN 2de):**
  - Konsol Kurasi → Tagihan: daftar offering berbayar, tombol Terbitkan tagihan untuk peserta yang belum ditagih, dan Batalkan beralasan (Approver/Admin).
  - Tagihan per peserta dan pihak pembayar mengikuti skema (peserta, instansi, sponsor, berbagi biaya 40/60). Nomor referensi unik `BRN-2026-000001`; nominal menunggu tarif resmi.
  - Status menunggu → bukti dikirim → lunas/ditolak, atau dibatalkan, dijaga database. Tidak ada tagihan ganda walau dua admin menekan bersamaan.
  - Peserta melihat "Your bill" di halaman course, hanya tagihannya sendiri.
  - Migrasi `20261207020000` (pengecek baris 102) sudah dijalankan 7 Des.
  - Bukti: `test:payment-bills-live` 35/35, `test:payment-scheme` 48/48, regresi lulus, build lulus.
  - **Sudah diuji manual oleh pemilik proyek (7 Des):** peserta mendaftar ke "Uji Berbagi Biaya Angkatan 1", admin menerbitkan 2 tagihan (peserta 40%, LRPT 60%), terbitkan ulang tidak menggandakan, peserta melihat "Your bills", pembatalan wajib alasan, dan tagihan batal bisa diterbitkan ulang dengan nomor baru. Bukti bayar dan verifikasi menyusul (3.3 hari 3).
- **Skema pembayaran Course Offering: siapa yang membayar (7 Des, kurikulum 3.3 hari 1, Slide 46 dan 22/24, CATATAN_PERBAIKAN 2dd):**
  - Course Offering angkatan kini mencatat nama sponsor/mitra atau sumber dana dan porsi bayar peserta pada berbagi biaya.
  - Satu aturan di database dan aplikasi menentukan gratis atau berbayar, siapa yang ditagih, dan pembayaran untuk apa (pendaftaran atau sertifikat, tidak pernah kelulusan).
  - Halaman course menampilkan biaya (blok Cost; di HP satu baris di bawah tombol daftar), dan setiap kartu katalog punya baris biaya (mis. "Cost sharing · You pay 40%"), sehingga dua angkatan dari course yang sama bisa dibedakan.
  - Formulir Program Academy memunculkan kolom sesuai penanggung biaya dan pratinjau teks untuk peserta. Porsi peserta terkunci setelah ada pendaftar.
  - Belum ada tarif/nominal (menunggu ketentuan PNBP). Pelatihan mandiri berbayar tetap ditolak sampai tagihan dan verifikasi tersedia (3.3 hari 2–3).
  - Migrasi `20261207010000` (pengecek baris 101) sudah dijalankan 7 Des.
  - Bukti: `test:payment-scheme` 43/43, `test:payment-scheme-live` 24/24, regresi Program Academy dan kelulusan lulus, build lulus.
  - **Sudah diuji manual oleh pemilik proyek (7 Des):** offering "Uji Berbagi Biaya Angkatan 1" (berbagi biaya, LRPT, porsi peserta 40%) dibuat, isian kosong ditolak, pratinjau teks peserta sesuai, disetujui akun lain, dan halaman course menampilkan "Cost sharing — You pay 40% of the fee; LRPT covers 60%."
- **Sertifikat modul mandiri lewat periksa identitas dan persetujuan (3 Des, Slide 24 PB-ACA-05, FB-20, CATATAN_PERBAIKAN 2db):**
  - Lulus kuis tidak lagi langsung menerbitkan sertifikat. Peserta memeriksa identitas, dan perbaikan disimpan ke biodata dan profil akun. Lalu mengajukan.
  - Approver/Admin memutuskan di Konsol Kurasi → Persetujuan Kelulusan → Modul Mandiri: Setujui (sertifikat terbit, nomor unik, identitas dibekukan) atau Minta perbaikan data. Operator dan Reviewer hanya melihat.
  - Sertifikat bisa diverifikasi publik. Peserta mendapat notifikasi, dan semua langkah tercatat di audit trail.
  - Bukti: `test:module-certificate` 15/15, uji langsung 33/33 setelah migrasi `20261203020000` dan `20261203030000` dijalankan 3 Des (pengecek baris 99–100; judul/JP dibekukan saat terbit, setujui sekaligus memeriksa data basi, tahun WIB), regresi sertifikat dan persetujuan kelulusan lulus, build lulus.
  - **Sudah diuji manual oleh pemilik proyek (3 Des):** periksa identitas dengan dropdown pangkat yang sama dengan profil, ajukan, lalu Approver menyetujui dan sertifikat terbit. Atas keputusan pemilik proyek, pratinjau sebelum terbit dihapus (MENUNGGU_ARAHAN_MENTOR butir 15), dan Setujui kini meminta konfirmasi.
  - Alur Minta perbaikan data diuji otomatis lewat tampilan di Chrome (30/30): Batal di konfirmasi, catatan perbaikan, peserta membetulkan NIP, terbit, PDF diunduh dan diperiksa, verifikasi.
  - Label "CONTOH / BELUM RESMI" dan format nomor masih sementara (menunggu keputusan B17).
- **Kuis akhir modul diacak per peserta (3 Des, permintaan pemilik proyek, CATATAN_PERBAIKAN 2cz):**
  - Urutan soal dan pilihan kuis akhir modul berbeda untuk tiap peserta, dan tetap sama bagi peserta yang sama. Pengacakan dan penilaian di server, kunci jawaban tetap tidak terkirim sebelum lulus.
  - Menyalin jawaban peserta lain tidak lulus (uji: 20).
  - Tempel Cepat dari Naskah tidak lagi salah membaca kunci dari baris pembahasan.
  - Bukti: `test:quiz-shuffle` 19/19, uji lewat aplikasi `test:quiz-shuffle-live` 10/10, regresi lulus, build lulus.
  - **Sudah diuji manual oleh pemilik proyek (7 Des):** dua akun peserta mendapat urutan soal dan pilihan yang berbeda, dan urutan tetap sama saat kuis dibuka ulang oleh akun yang sama.
- **Video pembelajaran interaktif (2 Des, permintaan trainer; Slide 41 dan 11–25, CATATAN_PERBAIKAN 2cw):**
  - Trainer mengunggah video ke BARUNA (maks. 50 MB), menaruh kuis sela di menit tertentu (2–6 pilihan, satu benar), memilih aturan jawaban salah (mundur ke titik sebelumnya atau coba lagi), dan menambahkan subtitle .vtt/.srt.
  - Peserta:
    - video tidak bisa dipercepat atau dilompati, dan berhenti saat pindah tab;
    - kuis sela wajib dijawab benar, pilihannya diacak per peserta dan per percobaan;
    - kunci jawaban hanya ada di server;
    - kuis akhir modul terbuka setelah video selesai.
  - Progres (posisi dan kuis yang sudah benar) tersimpan di server. Bila koneksi putus atau pindah perangkat, peserta melanjutkan tanpa mengulang.
  - Unggahan video bisa dilanjutkan bila koneksi putus (per potongan 6 MB). Batas unggah tidak naik.
  - Batas video disamakan 50 MB di formulir, server, bucket, dan database (temuan bagian E).
  - Migrasi `20261202010000` (pengecek baris 97) sudah dijalankan 2 Des.
  - Bukti: `test:interactive-video` 41/41, uji langsung database 46/46 (termasuk balapan dua tab/klik ganda dan 60 laporan posisi serentak), regresi modul lulus, serta `tsc`, lint, dan build lulus.
  - Audit bom waktu sebelum uji manual memperbaiki 7 celah, antara lain pemutar error bagi akun pratinjau, tautan video kedaluwarsa setelah 4 jam, dan unggahan ganda yang menyisakan berkas di penyimpanan.
  - **Sudah diuji manual oleh pemilik proyek (3 Des):**
    - Di laptop: isi formulir trainer dan unggah video, berkas 60 MB ditolak, unggahan berlanjut setelah koneksi diputus, kuis sela beberapa soal per titik, jawaban salah menampilkan jumlah benar lalu mengulang, tab lain terkunci sampai video selesai, subtitle tampil. Temuan uji manual sudah diperbaiki (CATATAN 2da–2db).
    - Di iPhone (lewat Wi-Fi yang sama): muat ulang di tengah video melanjutkan dari posisi terakhir, tidak mengulang dari awal; video tidak bisa dipercepat atau dilompati ke depan; soal kuis sela tampil utuh di layar HP.
  - Perlu keputusan mentor: video sekitar 1 jam tidak muat 50 MB dengan kualitas layak (bagian E).
- **Formulir Submit Module tersimpan otomatis (2 Des, CATATAN_PERBAIKAN 2cx):**
  - Isian trainer, termasuk soal kuis akhir dan kuis sela, tersimpan otomatis di browser perangkat itu. Setelah halaman tertutup atau dimuat ulang, trainer memilih **Pulihkan** atau **Buang**.
  - Berkas tidak bisa disimpan browser, jadi namanya ditampilkan untuk dipilih ulang.
  - Tidak menimpa draf yang lebih baru dari perangkat lain, dan dihapus setelah Simpan/Kirim berhasil.
  - Ada peringatan bila halaman ditutup saat unggahan berjalan.
  - Bukti: `test:module-form-autosave` 20/20, form-validation 159/159, build lulus.
  - **Sudah diuji manual oleh pemilik proyek (7 Des):** isian sebagian formulir Submit Module kembali setelah Ctrl+Shift+R, dengan pemberitahuan melayang.
- **Formulir pendaftaran memeriksa isian (1 Des, Slide 42, CATATAN_PERBAIKAN 2cv):**
  - Telepon dengan pilihan kode negara dan jumlah angka per negara (Indonesia 9–12, diawali 8).
  - Email harus berformat `nama@domain.akhiran`, dengan saran bila salah ketik (gmial.com).
  - Nama tanpa angka, dan kata sandi minimal 8 karakter berisi huruf dan angka.
  - Error tampil per kolom dalam bahasa halaman.
  - Tombol mata di semua kolom kata sandi.
  - Bukti: `test:contact-validation` 53/53, pendaftaran langsung berhasil dan email ganda ditolak, regresi formulir lulus, serta `tsc`, lint, dan build lulus.
  - Sudah diuji manual oleh pemilik proyek (1 Des): kolom kosong, nama berangka, telepon per negara, email tanpa akhiran dan salah ketik, serta aturan kata sandi sesuai.
  - Format telepon belum diwajibkan di database (backlog).
- **Lupa kata sandi (1 Des, Slide 42, CATATAN_PERBAIKAN 2cu):**
  - Sebelumnya: tidak ada cara mengganti kata sandi yang terlupa.
  - Sekarang:
    - tautan "Lupa kata sandi?" di halaman masuk mengirim tautan reset ke email;
    - pengguna membuat kata sandi baru (diisi dua kali), lalu semua perangkat lain otomatis keluar;
    - tautan hanya bisa dipakai sekali;
    - pesan setelah mengirim tidak membedakan email terdaftar atau tidak.
  - Bukti: `test:password-reset` **23/23** (termasuk tautan pemulihan dengan akun sementara), regresi autentikasi lulus, serta `tsc`, lint, dan build lulus. Belum diuji manual.
  - Untuk produksi perlu SMTP resmi. Menurut pemilik proyek, SMTP sudah ada di `main`.
  - Sudah diuji manual oleh pemilik proyek (1 Des) memakai tautan pemulihan dari sistem, karena akun uji memakai email buatan: halaman kata sandi baru, konfirmasi berbeda ditolak, dan kata sandi baru tersimpan. Uji lewat kotak masuk email asli menyusul di `main`.
- **Persiapan UAT (1 Des, Slide 18 dan 48, CATATAN_PERBAIKAN 2ct):**
  - Folder `dokumen/UAT/` berisi rencana UAT, 40 skenario per peran, lembar isian Excel (hasil per skenario, catatan cacat, rekap otomatis dengan syarat lulus), dan template Berita Acara.
  - Pelaksanaannya menunggu mentor menetapkan jadwal dan penguji.
  - Temuan: fitur **lupa kata sandi belum ada** dan harus dibangun sebelum UAT.
  - Bukti: rumus lembar dicek dengan data contoh (13/13).
  - Sudah diuji manual oleh pemilik proyek (1 Des) lewat gladi: 3 skenario dan 1 cacat contoh diisi, dan Rekap serta kesimpulan berubah sesuai.
- **Pencarian dengan filter lanjutan (1 Des, Slide 8, CATATAN_PERBAIKAN 2cs):**
  - Sebelumnya: pencarian hanya mencocokkan frasa persis, tidak mencari Program Academy, dan mencampur data contoh dengan data asli tanpa tanda.
  - Sekarang:
    - filter Jenis, Topik, Bahasa, Tahun, Negara, dan "hanya data terverifikasi";
    - semua kata dicari dan hasil diurutkan menurut kecocokan;
    - huruf beraksen disamakan;
    - Program Academy ikut dicari;
    - data contoh berlabel "Contoh";
    - filter tersimpan di URL.
  - Pencarian semantik menunggu keputusan layanan AI (4.1).
  - Bukti: `test:search` 22/22, halaman tampil di dev server, serta `tsc`, lint, dan build lulus.
  - Sudah diuji manual oleh pemilik proyek (1 Des): kata kunci, filter, centang terverifikasi, dan filter bertahan setelah dimuat ulang sesuai.
- **Laporan Manajemen dengan filter periode dan ekspor CSV (1 Des, Slide 8 dan 14, CATATAN_PERBAIKAN 2cq):**
  - Sebelumnya: hanya ada angka dampak publik sepanjang waktu di `/analytics`. Laporan untuk manajemen per periode dan unduhannya belum ada.
  - Sekarang: Konsol Kurasi → **Laporan Manajemen**, untuk Admin, Approver, dan Operator. Isinya 19 indikator Academy, Permintaan Pelatihan, Knowledge Hub, dan Experts, dengan total periode dan rincian per bulan, serta tombol **Unduh CSV** untuk Excel. Tanpa migrasi.
  - Bukti: `test:management-report` 18/18, `test:management-report-live` **13/13** (termasuk reviewer dan peserta ditolak), regresi konsol lulus, serta `tsc`, lint, dan build lulus.
  - Pencocokan dengan data asli menemukan satu salah hitung: "Publikasi disetujui" menghitung keputusan, bukan pengajuan. Sudah diperbaiki.
  - **Diperluas (CATATAN_PERBAIKAN 2cr):**
    - grafik tren per bulan;
    - **kinerja layanan**: lama tiap tahap dibanding target SLA, yang tepat waktu, dan yang terlambat sekarang;
    - **rincian per program**: pendaftar, disetujui, lulus, dan tingkat kelulusan per Course Offering;
    - **pemakaian Knowledge Hub**: dilihat/diunduh dan 10 teratas.
    - Setiap bagian bisa diunduh CSV. Angka SLA cocok dengan hitungan manual dari riwayat status.
    - Bukti: `test:report-sections` 19/19, `test:management-report-live` **20/20**.
  - Sudah diuji manual oleh pemilik proyek (1 Des): grafik tren, kinerja layanan, rincian per program, pemakaian KH, dan unduhan CSV sesuai.
- **Pengingat belajar di lonceng (1 Des, kurikulum 3.2 hari 3, CATATAN_PERBAIKAN 2cp):**
  - Peserta kini diingatkan bila belum mulai 3 hari sesudah terdaftar, tidak belajar 7 hari, atau kelasnya ditutup dalam 7 hari (dengan sisa modul). Peserta juga diberi selamat saat setengah dan seluruh modul selesai.
  - Pengingat hilang sendiri bila tidak berlaku lagi, dan berhenti setelah peserta lulus atau menunggu persetujuan kelulusan. Angka hari ada di satu tempat agar mudah diubah.
  - Tanpa migrasi dan tanpa penjadwal. Email ditunda atas keputusan pemilik proyek.
  - Bukti: `test:learning-reminders` 23/23, `test:learning-reminders-live` **11/11** lewat lonceng, regresi notifikasi dan dashboard lulus, serta `tsc`, lint, dan build lulus.
  - Uji manual pemilik proyek (1 Des) menemukan dua hal, keduanya langsung diperbaiki:
    - pengingat lama tenggelam di bawah daftar; sekarang bertanggal hari fitur aktif;
    - bug lama: notifikasi berjenis informasi diberi label merah "REJECTED"; sekarang berlabel "Info" biru.
  - Sudah diuji manual oleh pemilik proyek (1 Des): pengingat "Anda belum mulai belajar" untuk Batch 1 — Bali 2026 tampil di atas dan label notifikasi informasi kini "Info".
- **Notifikasi 3.2 hari 1: inventaris, catatan pengiriman, dan kabar program baru untuk pemohon (1 Des, Slide 13 dan 25, CATATAN_PERBAIKAN 2co):**
  - Semua pemicu notifikasi lonceng didata (18 kelompok), beserta celahnya dan usulan mana yang dikirim lewat email.
  - Sebelumnya: pemohon permintaan pelatihan yang TNA-nya merekomendasikan program baru tidak pernah diberi tahu kelanjutannya.
  - Sekarang: lonceng pemohon memberi tahu ketika program baru itu disetujui atau tidak dilanjutkan, dan ketika kelasnya dibuka (dengan tautan ke halaman kelas). Tanpa migrasi.
  - Tabel `notification_log` (migrasi `20261201030000`, pengecek baris 96) menyiapkan pengiriman email: setiap kiriman tercatat dengan status terkirim/gagal, percobaan ulang, dan error terakhir; tidak terkirim dua kali walau ada beberapa pekerja; hanya server yang menulis. Email sendiri dibuat hari 2 (penyedia menunggu mentor).
  - Migrasi dijalankan 1 Des. Bukti: PGlite 27/27, `test:notification-log` **20/20**, `test:notification-outcome` 14/14, regresi notifikasi lonceng dan permintaan pelatihan lulus, serta `tsc`, lint, dan build lulus.
  - Sudah diuji manual oleh pemilik proyek (1 Des): pemohon permintaan "Rehabilitasi Mangrove Berbasis Masyarakat" menerima notifikasi "Program baru untuk permintaan Anda disetujui" di lonceng.
- **Request a Training: TNA, rekomendasi, dan tindak lanjut (26 Nov, Slide 25, FB-10, CATATAN_PERBAIKAN 2ck dan 2cl):**
  - **Cek kelengkapan (Operator):** Operator kini membuka Permintaan Pelatihan, bisa *Minta Perbaikan ke Pemohon* sebelum review, dan menugaskan reviewer.
  - **TNA (#2a):**
    - setelah review substansi selesai, Operator mengelompokkan permintaan serupa ke satu **TNA**;
    - isinya: ringkasan, kesenjangan kompetensi, sasaran dan perkiraan peserta, serta prioritas;
    - rekomendasinya: program yang ada, program baru, atau tidak layak, ditambah alasan yang dibaca pemohon.
  - **Persetujuan:**
    - **Approver/Admin lain** menyetujui atau mengembalikan TNA, dan semua permintaan di dalamnya diputuskan bersama;
    - *Setujui* langsung per permintaan ditutup, sedangkan *Tutup* dan *Kembalikan* tetap ada.
  - **Tindak lanjut (#2b):**
    - pemohon melihat kartu *BARUNA recommendation* berisi tautan program;
    - untuk program baru, sistem membuat draf Master Course atas nama penyusun TNA, yang dilengkapi dan disetujui orang lain di Program Academy.
  - Migrasi `20261126010000` dan `20261126020000` (pengecek baris 92–93) sudah dijalankan 26 Nov.
  - Bukti:
    - PGlite 58/58;
    - `test:tna` **77/77** (1 Des), termasuk langkah 9 uji manual (TNA "Tidak layak" dikembalikan, diperbaiki, disetujui) yang diotomatiskan, ganti/batalkan reviewer, dan rekomendasi reviewer lewat fungsi database;
    - audit bom waktu 26 Nov: fungsi bersama hanya ditambah aturan, 635 pemanggilan RPC cocok, tombol Reassign/Cancel reviewer yang tidak pernah muncul diperbaiki (CATATAN 2ck);
    - regresi lulus: `training-requests` 34/34, `duplicate-check` 22/22, `review-lockdown` 13/13, `training-categories` 12/12, `academy-programs` 21/21, `lifecycle` 7+7, `kh-roles` 20/20, `console-roles`, `console-decisions`, `console-badges` 8/8, `live-notifications` 14/14, `service-request-notifications` 18/18;
    - `tsc`, lint, dan `build` lulus.
  - Sudah diuji manual oleh pemilik proyek (26 Nov) dengan 4 akun (Pemohon, Operator, Reviewer, Approver), dan semuanya sesuai:
    - langkah 1–8: pengajuan, cek kelengkapan dan Minta Perbaikan, penugasan reviewer, rekomendasi, tombol *Setujui* langsung hilang untuk Approver, TNA disusun dan diajukan Operator, disetujui Approver, pemohon melihat kartu *BARUNA recommendation* berisi tautan program;
    - langkah 10: program baru → draf Master Course atas nama Operator → dilengkapi dan disetujui → pemohon melihat "The programme has been approved";
    - langkah 9 (TNA "Tidak layak" dikembalikan, diperbaiki, disetujui) diuji otomatis di `test:tna`.
  - Temuan saat uji: tombol *Assign* reviewer gagal dan pilihan reviewer hanya menampilkan potongan ID. Keduanya bug lama dan sudah diperbaiki (lihat butir *Penugasan reviewer di Konsol Kurasi* di bawah).
- **Penugasan reviewer di Konsol Kurasi diperbaiki, dan audit bom waktu (26 Nov, temuan uji manual TNA dan audit, CATATAN_PERBAIKAN 2ck):**
  - Berlaku untuk semua pengajuan yang memakai panel penugasan reviewer, bukan hanya Permintaan Pelatihan.
  - **Tombol *Assign* gagal** dengan pesan "Could not find the function public.assign_reviewer…".
    - Penyebabnya, aplikasi hanya mengirim 2–3 dari 4 isian yang diminta database. Uji otomatis selalu mengirim keempatnya, sehingga bug ini tidak tertangkap.
    - Sekarang keempat isian selalu dikirim, untuk Assign maupun ganti reviewer (`f79db89`). Pemilik proyek sudah mencoba Assign lagi dan berhasil.
  - **Pilihan reviewer** dulu hanya menampilkan potongan ID akun. Sekarang menampilkan nama akun (`7da39ba`).
  - **Tombol *Reassign* dan *Cancel* tidak pernah muncul.**
    - Tampilan mencari status `assigned`/`in_review`, padahal database memakai `active`. Akibatnya, reviewer yang berhalangan tidak bisa dialihkan dan pengajuan macet di "Sedang direview".
    - Sekarang tombol muncul dan nama reviewer ditampilkan (`131c630`). `test:tna` menguji ganti reviewer, batalkan, dan tugaskan ulang (64/64).
    - Tombol ini belum dicoba langsung di browser.
  - **Audit bom waktu:**
    - tujuh fungsi database bersama yang diubah migrasi TNA dibandingkan dengan versi sebelumnya, dan semuanya hanya menambah aturan;
    - 635 pemanggilan fungsi database di aplikasi cocok dengan definisinya;
    - pengecek migrasi baris 92 kini memeriksa isi fungsi bersama itu, sehingga akan memberi tanda bila migrasi lain kelak menimpanya dari salinan lama;
    - data TNA dan Program Academy dipastikan tersimpan di database (bukan di browser), jadi sama di semua perangkat;
    - `audit:bom-waktu` exit 0.
  - **Temuan lanjutan 1 Des (CATATAN_PERBAIKAN 2cm):**
    - penugasan reviewer tidak pernah ditutup saat permintaan diputuskan, sehingga tombol Reassign/Cancel ikut muncul di permintaan yang sudah disetujui; reviewer juga bisa ditugaskan ke permintaan yang sudah ditutup;
    - migrasi `20261201010000` (pengecek baris 94) menutupnya otomatis lewat trigger, merapikan 3 data lama, dan menolak penugasan ke permintaan yang sudah selesai;
    - di layar, panel penugasan permintaan yang sudah selesai hanya menampilkan riwayat;
    - migrasi dijalankan 1 Des. Bukti: PGlite 13/13, `test:tna` **69/69**, regresi `training-requests` 34/34, `review-lockdown` 13/13, `duplicate-check` 22/22, `lifecycle` 7+7, `kh-roles` 20/20, serta `tsc`, lint, dan build lulus;
    - Sudah diuji manual oleh pemilik proyek (1 Des): permintaan baru "Uji Ganti Reviewer" ditugaskan, reviewer diganti (Reassign), penugasan dibatalkan (Cancel), permintaan yang sudah disetujui hanya menampilkan riwayat `completed` tanpa tombol, lalu permintaan uji ditarik pemohon (status *withdrawn*).
  - **Temuan uji manual 1 Des (CATATAN_PERBAIKAN 2cn):**
    - reviewer bisa mengubah rekomendasi yang sudah dikirim, langsung dari browser dan tanpa jejak;
    - menarik rekomendasi tidak mengembalikan status permintaan, sehingga permintaan tetap tertulis "Review substansi selesai" tanpa rekomendasi;
    - migrasi `20261201020000` (pengecek baris 95): rekomendasi hanya lewat fungsi database; menarik rekomendasi mengembalikan permintaan ke tahap review dan ditolak selama TNA diajukan;
    - migrasi dijalankan 1 Des. Bukti: PGlite 17/17, `test:tna` **77/77**, `training-requests` 34/34, `review-lockdown` 13/13, `duplicate-check` 22/22, `lifecycle` 7+7, `kh-roles` 20/20, serta `tsc`, lint, dan build lulus.
  - **Catatan merge ke `main`:** migrasi 92–95 harus dijalankan dulu di database `main`. Tanpa migrasi itu, permintaan pelatihan tidak bisa disetujui karena tombol *Setujui* langsung sudah dihapus.
- **Profile Claim (24 Nov, Slide 37 dan 38, CATATAN_PERBAIKAN 2ci dan 2cj):**
  - **Profil tanpa akun (#3a):**
    - Operator/Admin membuat profil draf untuk orang yang belum punya akun, dari **Konsol Kurasi → Profil Tanpa Akun** atau dari *Usulkan Kandidat* di Penugasan Expert;
    - sistem mengecek nama/email ganda dan memberi **tautan klaim**;
    - profil draf tidak tayang dan tidak bisa ditugaskan.
  - **Klaim (#3b):**
    - lewat tautan klaim, atau tombol *Claim this profile* di profil tayang tanpa akun;
    - formulir Join terisi data profil itu, ditambah pernyataan klaim dan bukti identitas (wajib);
    - di Verifikasi Expert terlihat label *Klaim profil*, Match Check, dan pilihan tautkan/profil baru;
    - disetujui: akun ditautkan ke profil yang sama (alamat dan riwayat tetap), dan klaim lain otomatis ditolak.
  - Migrasi `20261124010000` dan `20261124020000` (pengecek baris 90–91) sudah dijalankan 24 Nov.
  - Bukti: PGlite 59/59; `test:profile-claim` **37/37**; regresi `expert-rpc` 64/64, `expert-profile-update` 19/19, `trainer-choice` 5/5, `expert-role-lock` 10/10, `service-requests` 66/66, `service-request-notifications` 18/18, `console-roles`, `console-badges` 8/8, `lifecycle` 7+7, `kh-roles` 20/20; `tsc`, lint, dan `build` lulus.
  - Belum diuji manual.
- **Admin sesuai Slide 16, Super Admin sebagai pengaman (23 Nov, CATATAN_PERBAIKAN 2ce):**
  - **Admin** kini penuh di semua menu: menyetujui, menayangkan, memberi peran, dan memutuskan Permintaan Peran.
  - **Super Admin** tetap menjadi satu-satunya yang boleh memberi, mencabut, atau menyetujui peran Admin/Super Admin, dan menonaktifkan akun pemegangnya.
  - Di Users & Access, centang Admin/Super Admin terkunci untuk admin biasa.
  - Migrasi `20261123010000` (pengecek baris 86) sudah dijalankan 23 Nov.
  - Bukti: PGlite 14/14; `test:admin-access` **23/23**; `test:rbac` 902 pengecekan; `role-requests` 31/31; `create-user` 10/10; uji konsol lulus.
  - Sudah diuji manual oleh pemilik proyek (23 Nov):
    - admin biasa memberi dan mencabut Reviewer, sedangkan centang Admin/Super Admin terkunci;
    - menonaktifkan Super Admin ditolak;
    - Permintaan Akses Publisher diputuskan admin biasa, dan notifikasinya sampai;
    - Super Admin melihat centang Admin/Super Admin terbuka.
- **Cek duplikat Request a Training dan Knowledge Hub (20 Nov, FB-05, Slide 25 dan 31, CATATAN_PERBAIKAN 2cb):**
  - **Pemohon pelatihan** diperingatkan saat mengetik topik: program BARUNA yang mirip dan permintaannya sendiri yang masih diproses. Permintaan **kembar** dengan permintaan sendiri yang masih diproses ditolak database, termasuk klik ganda.
  - **Peninjau dan Approver** melihat bagian *Cek duplikat* di halaman permintaan pelatihan, termasuk permintaan serupa dari orang lain untuk dikelompokkan.
  - **Kontributor Knowledge Hub** diperingatkan bila judulnya mirip atau tautannya sama dengan publikasi yang tayang. **Kurator** juga melihat pengajuan serupa di antrean.
  - Hasil cek tersimpan di pengajuan sebagai jejak audit.
  - Migrasi `20261120030000` dan `20261120040000` (pengecek baris 84–85) sudah dijalankan 20 Nov. Tautan yang sama dalam bentuk lain juga dikenali, misalnya video YouTube dengan token `si=` berbeda.
  - Bukti: PGlite 34/34; `test:duplicate-check` **22/22**; regresi `training-requests` 33/33, `lifecycle`, `kh-roles` 20/20, `knowledge-update` 19/19.
  - Belum diuji manual.
- **Formulir CMS bisa menerima berkas PDF (20 Nov, CATATAN_PERBAIKAN 2ca):**
  - Form Builder punya jenis kolom **Unggah PDF (maks. 10 MB)**, misalnya untuk CV atau proposal di formulir Fellowship.
  - Berkas disimpan di bucket privat. Hanya pengirim dan peninjau menu itu yang bisa membukanya, lewat tombol nama berkas di daftar kiriman (tautan 10 menit). Di CSV, sel berkas berisi nama berkasnya.
  - Database memeriksa ulang setiap berkas saat formulir dikirim: milik pengirim sendiri, PDF, maksimal 10 MB, dan belum pernah dikirim.
  - Migrasi `20261120020000` (pengecek baris 83) sudah dijalankan pemilik proyek (20 Nov).
  - Bukti: `test:form-validation` 154/154; `test:cms` **54/54** sesudah migrasi (36/37 sebelum); uji lewat aplikasi 11/11 (unggah, kirim, buka PDF, Publisher ditolak, CSV).
  - Sudah diuji manual oleh pemilik proyek (20 Nov):
    - Operator membuat formulir `uji-cv` dengan kolom PDF, dan Approver menyetujuinya.
    - Pengguna biasa mengirim PDF.
    - Approver membuka PDF di tab baru dan mengekspor CSV.
    - Formulir `uji-cv` dan kirimannya disimpan sebagai bukti uji.
    - Dari uji ini, tabel Formulir kini menjelaskan kepada Operator mengapa tombol Kiriman tidak muncul (kiriman hanya untuk peninjau).
- **Penugasan Expert: notifikasi di setiap langkah (20 Nov, CATATAN_PERBAIKAN 2bz):**
  - **Admin** kini mendapat notifikasi lonceng saat permintaan baru masuk, pemohon menjawab, expert menerima atau menolak, dan pemohon membatalkan.
  - **Pemohon** mendapat tanda terima saat mengirim.
  - **Expert** diberi tahu bila permintaannya ditutup admin.
  - Setelah menekan tombol, semua pihak melihat pesan yang menjelaskan siapa yang diberi tahu dan langkah berikutnya.
  - Bukti: `test:service-request-notifications` 10/10, `test:service-requests` 45/45.
  - Sudah diuji manual oleh pemilik proyek (20 Nov) sebagai bagian dari uji 10 langkah Penugasan Expert; langkah 3–10 dijalankan sesudah perubahan ini, dan hasilnya sesuai.
- **Skeleton shimmer di seluruh situs (20 Nov, CATATAN_PERBAIKAN 2by):**
  - Saat data dimuat, semua halaman kini menampilkan bentuk abu-abu berkilau seperti di dashboard admin, menggantikan teks "Loading…/Memuat…" di sekitar 50 tempat. Contohnya dashboard peserta, profil, Trainer Portal, permintaan expert, Knowledge Hub, dropdown formulir, dan pemeriksaan sesi.
  - Perpindahan halaman yang lambat juga menampilkan skeleton dengan Navbar.
  - Bukti: build lulus; 9 halaman utama merespons 200; skeleton terlihat di browser saat data ditahan 4 detik dan hilang setelah data datang.
  - **Perbaikan 26 Nov (temuan pemilik proyek di Pemantauan Progres):** di Konsol Kurasi dan Portal Admin, skeleton ini ikut menggambar Navbar situs publik di dalam area konten, sehingga logo menumpuk menu. Sekarang di dalam konsol hanya kerangka isinya yang tampil; halaman publik tetap memakai Navbar. Bukti: `tsc`, lint, dan build lulus.
  - Sudah diuji manual oleh pemilik proyek (1 Des): saat pindah ke menu Konsol Kurasi yang lambat dimuat, hanya kerangka isi yang tampil, tanpa header situs publik.
- **Penugasan Expert dibuka lagi (20 Nov, Slide 38, CATATAN_PERBAIKAN 2bx):**
  - Sekarang: pengguna mengirim permintaan expert lagi, dan admin memeriksa, meminta info, mencocokkan, lalu menugaskan di Portal Admin → **Penugasan Expert** (menu ini kembali, dengan lencana).
  - Yang dibenahi: dulu expert yang dipilih pemohon bisa langsung menerima permintaan tanpa ditinjau. Kini expert baru melihat permintaan setelah ditugaskan admin.
  - Penolakan expert wajib beralasan dan mengembalikan permintaan ke tim untuk dicarikan expert lain.
  - Penyelesaian mencatat tepat satu riwayat fasilitasi di profil expert.
  - Bukti: `test:service-requests` **45/45** sesudah migrasi `20261120010000` (19/45 sebelum; migrasi dijalankan 20 Nov). Uji expert, siklus utama, Knowledge Hub, notifikasi, dan lencana juga lulus.
  - Sudah diuji manual oleh pemilik proyek (20 Nov): 10 langkah alur Slide 38 sesuai, yaitu pemohon mengirim dengan expert pilihan, admin meninjau, meminta info, dan menugaskan, lalu expert menjawab, hingga selesai. Permintaan juga tampil di dashboard peserta dan sidebar Academy. Permintaan uji SR-2026-EDF9F78B dan riwayat fasilitasinya sengaja tidak dihapus, sebagai bukti uji yang akan diperlihatkan.
- **Konsol Kurasi dan Portal Admin memperbarui sendiri (19 Nov, CATATAN_PERBAIKAN 2bv):** daftar dan antrean dimuat ulang saat jendela aktif kembali dan tiap 30 detik, sehingga tindakan akun lain (draf terkirim, keputusan, kiriman formulir) terlihat tanpa menekan muat ulang. Saat memuat, halaman menampilkan *skeleton shimmer*, bukan teks "Memuat…". Halaman publik tetap memakai cache agar Supabase tidak terbebani. Bukti: draf baru muncul di layar Approver dalam 24 detik tanpa muat ulang (uji browser 4/4).
- **Output kurikulum Bulan 1 lengkap dan bisa dipresentasikan dari halaman ini (18 Nov, CATATAN_PERBAIKAN 2bn):** ke-22 output Bulan 1 ada di `dokumen/output/bulan-1/`. Isinya antara lain Feature Gap Matrix (86 butir dari 51 slide), ERD dan Data Dictionary dari skema asli, Role-Permission Matrix (80/80 sel sama dengan Slide 16), Requirement List, User Story, Business Rules, Issue Register, dan Backlog. Semuanya bisa dibuka di tab **Output Kurikulum** di halaman ini, lengkap dengan diagram yang tergambar dan tautan antar-bagian. Dokumen baru di `dokumen/output/bulan-N/` muncul otomatis. Dicek di browser terhadap hasil build: 18 dokumen, 8/8 diagram ERD tergambar, tampilan HP memakai dropdown, isi dokumen tidak ikut terkirim ke browser sebelum login. Sudah diuji manual oleh pemilik proyek (18 Nov): tab Output Kurikulum, diagram ERD, inventaris menu, dan tautan klasifikasi di Data Dictionary.
- **Semua formulir kini menandai isian yang salah (17 Nov, CATATAN_PERBAIKAN 2bm):** pengajuan modul trainer, Tambah User, dan pendaftaran Full Training/Course Offering menyusul Request a Training, Become an Expert, dan Knowledge Hub. Ikut ditutup:
  - Pemegang Hak Cipta yang bertanda wajib kini benar-benar dicek;
  - kunci jawaban kuis yang menunjuk pilihan kosong kini ditolak;
  - email yang sudah terdaftar ditandai di kolom Email saat Tambah User;
  - motivasi Full Training lebih dari 1.000 karakter tidak lagi terpotong diam-diam;
  - tombol yang dulu mati tanpa penjelasan kini menunjuk apa yang kurang.

  Bukti: `test:form-validation` 128/128, dan Tambah User dicek di browser dengan akun uji. Belum diuji manual.
- **Kontribusi Knowledge Hub menandai isian yang salah (17 Nov, CATATAN_PERBAIKAN 2bl):** Submit a Resource menunjuk kolom yang salah, termasuk enam bagian wajib Best Practice (kini bertanda `*`). Tautan tanpa `http(s)://`, judul >300 karakter, dan tahun di luar 1980–2100 kini ditandai di layar, bukan baru gagal saat dikirim. Bukti: `test:form-validation` 85/85, dan dicek di browser lebar HP dengan akun uji. Belum diuji manual.
- **Become an Expert menandai isian yang salah (17 Nov, CATATAN_PERBAIKAN 2bk):** `/experts/join` menunjuk kolom yang salah di setiap langkah, dengan pesan dalam bahasa halaman. Aturannya sama dengan gerbang kelengkapan server dan batas database (nama minimal 2 huruf, maks. 20 bidang keahlian). Bukti: `test:form-validation` 58/58, dan dicek di browser lebar HP dengan akun uji. Belum diuji manual.
- **Request a Training menandai isian yang salah (17 Nov, CATATAN_PERBAIKAN 2bj):** tombol Next menunjuk kolom yang salah (garis merah, pesan, ringkasan yang bisa diklik) dan aturannya sama dengan server, jadi tidak ada lagi gagal kirim di langkah terakhir. Bukti: `test:form-validation` 30/30. Belum diuji manual.
- **Uji beban 50 pengguna bersamaan (17 Nov, CATATAN_PERBAIKAN 2bi):** 2 menit ke Supabase intern-update dengan campuran pengunjung dan peserta yang login: 5.082 permintaan, 0 error, tanpa *rate limit*, p95 299 ms. Akun uji dihapus sesudahnya. Skrip: `npm run load-test -- --yes`.
- **Permintaan Peran ditegakkan di database dan bisa dibatalkan (17 Nov, Slide 42; CATATAN_PERBAIKAN 2bh):** sebelumnya aturan "hanya lima peran kurasi" dan "tidak boleh ganda" hanya ada di aplikasi, sehingga peran *admin* masih bisa diajukan untuk diri sendiri lewat API dan dua kiriman bersamaan lolos. Sekarang database menolak peran di luar Operator/Reviewer/Verifier/Approver/Publisher untuk diri sendiri, menolak peran yang sudah dimiliki dan permintaan ganda, dan pengguna bisa membatalkan permintaannya dari Profil Saya. Bukti: `test:role-requests` 32/32 sesudah migrasi (24/32 sebelum); PGlite 17/17; uji peran dan konsol lainnya lulus. Sudah diuji manual oleh pemilik proyek (17 Nov): mengajukan lalu membatalkan permintaan peran dari Profil Saya.
- **Formulir menandai isian yang salah (17 Nov, CATATAN_PERBAIKAN 2bc, 2bh):** formulir Program Academy dan biodata peserta kini memberi garis merah dan pesan di kolom yang salah, ringkasan yang bisa diklik, dan menahan simpan sampai benar. Sudah diuji manual oleh pemilik proyek (17 Nov) pada biodata: NIP kosong dan nomor HP berisi huruf ditandai merah, lalu tersimpan setelah diperbaiki. Formulir lain menyusul (bagian B).
- **Semua halaman pas di layar HP (17 Nov):** pemilik proyek menemukan Knowledge Hub tidak responsif di HP. Audit otomatis membuka 113 halaman dengan lebar HP (390 px), termasuk halaman yang butuh login: 8 halaman melebar (Knowledge Hub 756 px, detail publikasi, Events Following, Admin Publikasi, Academy, Alumni, Alumni Network, detail Full Training) sehingga di HP tampil mengecil atau terpotong. Penyebab umumnya: grid tanpa kolom dasar di ukuran HP membesar mengikuti teks satu baris (judul, nama organisasi); plus nama berkas panjang tanpa spasi di Admin Publikasi. Perbaikan: `grid-cols-1` sebagai dasar pada 220 grid di 93 berkas (tampilan tablet/laptop tidak berubah) dan nama berkas dipotong dengan "…". Audit ulang: 0 dari 113 halaman melebar, tidak ada halaman error. 14 halaman beralamat dinamis (detail event, alumni, pathway, dll.) belum diukur, tetapi memakai grid yang sama sehingga ikut diperbaiki.
- **Uji di HP dan dua perangkat (17 Nov):** sudah diuji manual oleh pemilik proyek dengan HP (peserta) dan laptop (admin, serta peserta di jendela kedua), lewat `npm run dev -- --host` di Wi-Fi yang sama. (1) Kehadiran: admin mengubah Terlambat menjadi Hadir di laptop, HP menampilkan Hadir setelah dimuat ulang. (2) Dokumen pendaftaran: diunggah di HP, terlihat sebagai *belum dikirim* di perangkat lain, dikirim ulang dari sana, dibuka dan disetujui admin; notifikasi "Pendaftaran disetujui" muncul di HP tanpa memuat ulang. (3) Tampilan HP: menu akun tanpa item dobel, kartu *Recommended for You* bisa digeser, dialog Persetujuan Peserta bisa digulir.
- **Lintas perangkat untuk Course Offering (9 Nov):** pendaftaran, modul yang ditandai selesai, evaluasi akhir, dan sertifikat course dari Course Offering tersimpan di database dan dibaca dengan identitas akun, sehingga muncul sama di perangkat atau browser mana pun dengan akun yang sama (My Learning dan tab Certificate). Lembar PDF sementara dibuat ulang di perangkat itu dari data database, jadi isinya sama. Dibuktikan oleh `test:certificate-sheet` (data diambil lewat server dengan token akun; peserta lain tidak mendapatkannya). Uji manual dengan dua perangkat nyata belum dilakukan.

## B. Belum diperbaiki atau belum diputuskan

- ~~Keamanan, Nomor 4-7~~ **SELESAI 21 Okt:** metadata modul tidak lagi terbaca pengunjung (4); izin tulis pengunjung dicabut di semua tabel/view (6); pengajuan Knowledge Hub divalidasi di database, termasuk berkas wajib milik pengaju (7); catatan pelaku dikosongkan saat akun dihapus, kepemilikan tetap dilindungi (5). Rincian: `CATATAN_PERBAIKAN.md` bagian 2l.
- ~~Konsistensi, Nomor 8-9~~ **SELESAI 21 Okt:** halaman governance membaca sistem peran baru, nama peran resmi (8); Impact Analytics hanya angka dari data, sisanya "Belum tersedia" (9).
- **Kelulusan kursus mandiri** (video/PDF/PPT/kuis modul bawaan) tetap laporan dari browser, karena isinya ada di kode. Tidak ada hak di server yang bergantung padanya (sertifikatnya berlabel CONTOH). Status ini sengaja dibiarkan.
- **Modul bawaan** (Ocean Literacy, AZA, Africa Fisheries) isinya di kode aplikasi, jadi hanya digerbang di tampilan. 13 PDF Master masih aset publik Lovable.
- **Full Training dan AZA** progresnya hanya di `localStorage` (tidak ikut berpindah perangkat). Program African Countries juga dihapus otomatis dari browser oleh halaman My Learning. Berkas formulir Full Training: lihat bagian E (perbaikan siap, 11 Nov).
- **Menunggu mentor:** template dan syarat sertifikat, format nomor resmi, syarat lulus (termasuk apakah kehadiran wajib), Profile Claim (A1), data perjalanan/visa peserta, butir lanjutan Penugasan Expert (penyetuju terpisah, availability/recommendation record, konversi ke expert draft; fiturnya sendiri sudah dibuka dan diuji manual 20 Nov), notifikasi email, kuota peserta, peserta yang sudah lulus saat modul diperbarui, email kontak expert di intern-update. (Role participant dan expert-jadi-trainer sudah diputuskan pemilik proyek, 21 dan 22 Okt.)
- **Program Academy, belum:** *certificate model* per Course Offering (Slide 26) dan jenis sertifikat lain, yang butuh data kehadiran dan asesmen (Slide 23); modul masih ditandai selesai oleh peserta sendiri, belum wajib lulus kuis/penilaian (Slide 24), jadi sertifikat tetap berlabel "CONTOH / BELUM RESMI"; hanya sertifikat kelulusan yang tersedia (jenis lain menunggu aturan); dari alur pendaftaran (Slide 22): seleksi/skor dan waitlist (unggah dokumen dan minta perbaikan sudah ada sejak 10 Nov), daftar dokumen wajib per offering menunggu mentor, berkas unggahan yang tidak terpakai dibersihkan dengan perintah manual `cleanup:enrollment-documents` (belum terjadwal otomatis); aturan "Wajib hak akses khusus" masih ditutup; pembayaran belum ada (course mandiri hanya "Gratis"; course angkatan mencatat penanggung biaya tanpa tarif atau tagihan); desain dan isi STTP resmi (tanda tangan, stempel, format nomor) belum ada; isi pertanyaan template evaluasi dikelola lewat SQL; pembersihan sampul dijalankan manual; Webinar dan Workshop masih data contoh. Rencana di CATATAN_PERBAIKAN akhir 2al dan 2ao.
- ~~Celah keamanan kritis di kerangka aplikasi~~ **SELESAI 18 Nov** (CATATAN_PERBAIKAN 2bo).
- **Sisa advisori keamanan tingkat tinggi (18 Nov, CATATAN_PERBAIKAN 2bo):** `zod` 3 bisa kehabisan memori saat memvalidasi data yang sangat besar. Perbaikannya butuh migrasi ke `zod` 4, versi besar yang dijadwalkan tersendiri. Sisanya alat build dan pengembangan yang tidak berjalan saat aplikasi melayani pengguna.
- **Nilai kuis per peserta untuk trainer (9 Des, menunggu keputusan pemilik proyek):** saat ini trainer hanya melihat angka ringkasan di Learner Statistics. Nilai per peserta (CSV) hanya bisa diunduh Admin/Operator/Approver. Usulan: trainer bisa mengunduh nilai peserta modul miliknya sendiri, berisi nama, instansi, dan nilai, tanpa email.
- **Teknis:** `types.ts` disinkronkan manual (menunggu `npx supabase login`).
- **Operasional:** database `main` belum diperiksa dan belum menerima migrasi (ranah mentor).


## C. Kenapa belum siap dirilis luas

1. **Lintas device:** course dari Course Offering (pendaftaran, progres, evaluasi akhir, sertifikat) ikut berpindah perangkat karena seluruhnya di database (9 Nov). Kursus mandiri lama ikut berpindah lewat sinkronisasi ke server (tombol "Sinkronkan dari Akun Cloud"). Full Training dan AZA **tidak**: progres dan sertifikatnya hanya di browser tempat belajar (menunggu keputusan nasib program lama, P4).
2. **Banyak user bersamaan:** uji beban 17 Nov (CATATAN_PERBAIKAN 2bi): 50 pengguna bersamaan selama 2 menit ke Supabase intern-update, 5.082 permintaan, **0 error**, tanpa *rate limit*, p95 299 ms. Supavisor tidak berlaku karena aplikasi hanya memakai supabase-js lewat HTTPS. Yang belum: server aplikasi di hosting Lovable belum ikut diuji, dan cadangan data perlu dicek pemilik proyek di Supabase Dashboard.
   - **Simulasi tes kuis 9 Des (CATATAN_PERBAIKAN 2dq):** 30 peserta lewat build produksi di laptop menghasilkan 717 permintaan dengan 0 gagal, dan 30/30 nilai tercatat.
   - Ditemukan batas baru: login 31 akun pada detik yang sama dari satu IP (satu kantor) ditolak Supabase. Bila login tersebar dalam 60 detik, tidak ada yang ditolak.
   - Wi-Fi kantor dan laptop sungguhan belum diuji; perlu gladi.
3. **Berbagai perangkat dan browser:** tampilan di HP dan browser lain belum diuji.
4. **Berbagai role:** diuji lewat skrip dan database, belum oleh orang lewat browser dengan akun nyata. Yang secara khusus belum diuji manual: P3 (modul dinamis), P5 (form biodata, halaman Akun, unggah foto), P6 (kursus mandiri di dua perangkat), keputusan Knowledge Hub, dan fitur 22–23 Okt (pembaruan profil expert, pembaruan publikasi, riwayat versi, Tambah User, Data Master).
5. **Sertifikat** masih contoh; belum ada template, nomor, dan aturan resmi.
6. **Operasional:** tidak terlihat pemantauan error, cadangan data, atau pipeline CI. Koneksi ke Supabase dari jaringan kantor sempat putus-putus.
7. **Database `main`:** belum dicek; migrasi berurutan harus dijalankan dengan hati-hati (lihat catatan `20261020070000` dan `20261020030000` di bagian 2l).

## D. Urutan kerja yang disarankan

1. ~~Kerjakan Nomor 4~~ (selesai 21 Okt).
2. Uji manual di browser dengan 3-4 akun nyata (admin, trainer, peserta, pengguna baru), termasuk di HP dan dua perangkat bergantian.
3. Kirim daftar pertanyaan ke mentor (`MENUNGGU_ARAHAN_MENTOR.md`).
4. Minta mentor memeriksa `main`: `check_migrations.sql` dan `audit_security.sql`, lalu menjalankan migrasi berurutan.
5. ~~Kerjakan Nomor 5-9~~ (selesai 21 Okt).
6. Setelah aturan sertifikat diputuskan: template resmi, nomor resmi, dan pencatatan kelulusan di server; tambahkan progres Full Training/AZA hanya jika programnya masih dipakai.
7. ~~Uji beban sederhana; pastikan Supavisor~~ (selesai 17 Nov, CATATAN_PERBAIKAN 2bi). Sisa: pemilik proyek memastikan cadangan data di Supabase Dashboard.
8. Pilot terbatas (20-50 pengguna) sebelum dibuka luas.

## E. Bug dan celah yang diketahui

Semua temuan audit 10 Nov sudah diperbaiki dan dipindah ke bagian A. Yang masih perlu: uji dua perangkat sungguhan (bagian C).

- **Batas unggah video modul tidak sesuai kenyataan (ditemukan 2 Des):**
  - Formulir Submit Module dan bucket `module-attachments` menulis batas video 100 MB, tetapi batas global proyek Supabase intern-update hanya **50 MB**. Diuji 2 Des dengan file sementara: 45 MB diterima, 60 MB ditolak "The object exceeded the maximum allowed size". Berkas uji sudah dihapus.
  - Akibatnya, trainer yang mengunggah video 51–100 MB akan gagal di tengah proses. Belum pernah terjadi karena bucket itu belum berisi video sama sekali.
  - Perbaikan cepat: samakan batas di aplikasi menjadi 50 MB. Batas yang lebih besar bergantung pada paket Supabase atau penyimpanan video lain (keputusan mentor). Menyangkut fitur video interaktif yang diminta trainer.
  - **Sudah diperbaiki di kode (2 Des, CATATAN 2cw):** formulir, pesan error, dan pemeriksa server kini 50 MB. Bucket dan pemeriksa database ikut 50 MB lewat migrasi `20261202010000` (pengecek baris 97), sudah dijalankan 2 Des (uji langsung 46/46). Unggahan video kini bisa dilanjutkan bila koneksi putus, tanpa menaikkan batas.
  - Masih perlu keputusan mentor: video sekitar 1 jam tidak muat 50 MB dengan kualitas layak. Pilihannya durasi video dipendekkan (sekitar 15–25 menit), paket Supabase dinaikkan, atau layanan video khusus. Kuota transfer bulanan juga perlu dicek.

- **Login serentak dari satu jaringan kantor ditolak Supabase (9 Des, CATATAN_PERBAIKAN 2dq):**
  - Saat 31 akun login pada detik yang sama dari satu IP, Supabase menjawab "Request rate limit reached", meskipun batas sign-in sudah dinaikkan ke 300 per 5 menit.
  - Aplikasi kini menampilkan pesan yang jelas ("Terlalu banyak percobaan masuk…").
  - Penanganan operasional: peserta login bergiliran 10–15 menit sebelum tes. Bila login tersebar dalam 60 detik, tidak ada yang ditolak.
  - Ini batas layanan, bukan bug kode.
- **Pencegahan salin soal hanya di dalam aplikasi (9 Des, CATATAN_PERBAIKAN 2dp):** tangkapan layar atau foto dengan HP tetap mungkin, jadi tetap perlu pengawasan ruangan.

- **Error hidrasi React bila bahasa Indonesia dipilih (18 Nov, CATATAN_PERBAIKAN 2br):** di semua halaman publik, termasuk Beranda dan About, browser mencatat *React error #418* bila pengguna pernah memilih bahasa Indonesia. Dengan bahasa Inggris atau tanpa pilihan, tidak ada error. Penyebabnya, `LanguageContext` membaca pilihan bahasa dari `localStorage` saat render pertama, sehingga teks dari server (Inggris) berbeda dengan teks di browser (Indonesia). Halaman tetap tampil benar karena React merender ulang di browser, tetapi kerja ganda ini memperlambat tampilan pertama. Ditemukan saat uji CMS; masalah ini sudah ada sebelumnya dan belum diperbaiki.


## F. Langkah uji manual pekerjaan 16 November

Persiapan: buat akun yang perannya **hanya Operator** dan **hanya Publisher** lewat Portal Admin → Tambah User. Akun `admin99` memegang hampir semua peran, sehingga perubahannya selalu langsung tersimpan.

**A. Data Master (Operator mengusulkan, Approver/Admin menyetujui; sudah diuji manual oleh pemilik proyek, 17 Nov).**
1. Login sebagai Operator, buka Konsol Kurasi → Data Master, lalu tambah satu bahasa (misalnya Sundanese, kode `su`).
2. Pastikan muncul "Usulan terkirim" dan bahasanya belum ada di daftar.
3. Login sebagai Approver/Admin, lalu klik **Setujui** di *Usulan Perubahan*. Bahasanya kini muncul.
4. Ulangi dengan usulan lain, lalu **Tolak** dengan alasan. Operator melihat alasannya di riwayat.

**B. Publisher (turunkan sementara dan tayangkan lagi; sudah diuji manual oleh pemilik proyek, 17 Nov).**
1. Login sebagai Publisher, buka **Penayangan**, dan pilih satu modul.
2. Klik **Turunkan sementara** dan tulis alasannya.
3. Buka halaman Academy di jendela lain: modul itu sudah hilang.
4. Klik **Tayangkan lagi**: modul itu tampil kembali.

**C. Full Training ke Course Offering (sudah diuji manual oleh pemilik proyek, 16 Nov).**
1. Di Program Academy, buat Master Course "International Training on Fisheries for African Countries" beserta modulnya, lalu minta orang lain menyetujuinya.
2. Buat Offering cohort-based, blended, "Wajib disetujui admin", dengan dokumen Passport Copy, CV, Nomination Letter, Motivation Letter, dan Recent Passport Photo. Minta disetujui.
3. Di panel *Full Training lama → Course Offering*, pilih offering tadi lalu Simpan.
4. Logout, buka halaman program Full Training, dan klik *Enroll Now*: Anda dibawa ke halaman course baru.
5. Login dengan akun peserta lain, ajukan pendaftaran di course itu (lima dokumen PDF), lalu setujui sebagai admin.
6. Buka menu **Kehadiran**, pilih offering, tambah sesi "Hari 1", tandai peserta Hadir, lalu Simpan.
7. Login sebagai peserta dan buka halaman course: di kolom samping tertulis "Hadir 1 dari 1 sesi tercatat".

Temuan selama uji C: kode modul yang disalin dari tabel membawa karakter Tab tersembunyi sehingga draf ditolak tanpa menyebut modul mana. Sudah diperbaiki: formulir Program Academy kini merapikan kode otomatis dan menandai isian yang salah di kolomnya (CATATAN_PERBAIKAN 2bc).

Pelajaran proses: sebelum bekerja di perangkat lain selalu `git pull`; setelah selesai commit + push.

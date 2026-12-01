# Skenario UAT BARUNA

**Untuk:** penguji UAT (perwakilan pengguna dan pengelola), mentor, dan tim pengembang.
**Acuan:** 51 slide *Proses Bisnis dan Alur Layanan Aplikasi BARUNA*, terutama Slide 18 dan 48 (UAT sebagai proses pengendalian). Cara menjalankan dan aturan kelulusan ada di `RENCANA_UAT.md`.
**Lingkungan:** aplikasi branch `intern-update` dengan database uji. Jangan memakai data pribadi asli.
**Disusun:** 1 Desember 2026, oleh Barry Arya (peserta magang). Status: **draf, perlu disetujui mentor sebelum UAT.**

Lembar isian untuk penguji (`LEMBAR_UAT.xlsx`) dibuat otomatis dari tabel di bawah dengan `python scripts/uat/build_uat_workbook.py`. Jadi skenario cukup diubah di dokumen ini, lalu lembarnya dibuat ulang.

**Prioritas:**
- **Kritis**: alur inti yang wajib lulus sebelum rilis.
- **Tinggi**: penting, tetapi ada jalan lain sementara.
- **Sedang**: kenyamanan atau tampilan.

**Peran** mengikuti Slide 16: Publik, Pengguna Terdaftar, Peserta, Expert/Trainer, Reviewer, Verifier, Operator, Approver, Publisher, dan Admin. Setiap peran memakai akun uji tersendiri yang dibagikan terpisah. Kata sandi tidak ditulis di dokumen ini.

---

## A. Akun dan peran

| ID | Peran | Prioritas | Skenario | Prasyarat | Langkah | Hasil yang diharapkan | Slide |
|---|---|---|---|---|---|---|---|
| UAT-A01 | Publik | Kritis | Daftar akun dan masuk | Email aktif yang belum terdaftar. Catatan 1 Des: konfirmasi email saat mendaftar **tidak aktif** di lingkungan uji (akun langsung aktif); apakah wajib di produksi diputuskan mentor | 1) Klik Sign In → Register. 2) Isi nama, email, kata sandi, organisasi. 3) Bila konfirmasi email diaktifkan: buka email konfirmasi dan klik tautannya. 4) Masuk. | Akun aktif sebagai Pengguna Terdaftar; nama tampil di pojok kanan atas; dashboard terbuka | 16, 42 |
| UAT-A02 | Pengguna Terdaftar, Admin | Tinggi | Meminta peran tambahan | Akun A01 | 1) Profil Saya → minta peran Publisher dengan alasan. 2) Admin: Portal Admin → Permintaan Akses → setujui dengan catatan. 3) Pengguna membuka lonceng. | Pengguna menerima notifikasi "Permintaan peran disetujui"; menu Konsol Kurasi → Penayangan muncul setelah dimuat ulang | 16, 42 |
| UAT-A03 | Pengguna Terdaftar | Tinggi | Lupa kata sandi | Akun A01 masuk di dua perangkat | 1) Sign In → Lupa kata sandi? → isi email. 2) Buka tautan di email. 3) Isi kata sandi baru dua kali → simpan. 4) Coba buka tautan yang sama lagi. | Masuk dengan kata sandi baru berhasil, kata sandi lama ditolak; perangkat lain keluar; tautan kedua kali ditolak dengan pesan jelas | 42 |
| UAT-A04 | Peserta | Kritis | Batas akses peran | Akun peran Peserta | 1) Ketik alamat /governance. 2) Ketik alamat /admin. | Keduanya menolak dengan pesan tidak punya akses; tidak ada data konsol yang terlihat | 16 |

## B. Academy

| ID | Peran | Prioritas | Skenario | Prasyarat | Langkah | Hasil yang diharapkan | Slide |
|---|---|---|---|---|---|---|---|
| UAT-B01 | Publik | Sedang | Melihat katalog program | Ada Course Offering tayang | 1) Academy → All Programs. 2) Buka salah satu program. | Judul, deskripsi, jadwal, jumlah modul, dan tombol daftar tampil | 19, 21 |
| UAT-B02 | Peserta | Kritis | Mendaftar program dengan dokumen | Program yang mewajibkan persetujuan dan dokumen | 1) Buka program → Daftar. 2) Unggah dokumen yang diminta (PDF ≤ 10 MB). 3) Kirim. 4) Buka My Applications dari perangkat lain. | Status "Menunggu"; dokumen tercatat dan terlihat juga dari perangkat lain; berkas > 10 MB ditolak dengan pesan jelas | 22 |
| UAT-B03 | Operator, Peserta | Kritis | Minta perbaikan, kirim ulang, disetujui | Pendaftaran B02 | 1) Operator: Konsol Kurasi → Persetujuan Peserta → Minta Perbaikan dengan catatan. 2) Peserta: buka notifikasi → ganti dokumen → kirim ulang. 3) Operator: Setujui. | Peserta menerima notifikasi di setiap langkah beserta catatannya; setelah disetujui, ruang belajar terbuka | 13, 22 |
| UAT-B04 | Operator, Peserta | Tinggi | Pendaftaran ditolak dengan alasan | Pendaftaran baru | 1) Operator menolak dengan alasan. 2) Peserta membuka lonceng. | Peserta melihat alasan penolakan; ruang belajar tetap tertutup | 22 |
| UAT-B05 | Peserta | Kritis | Belajar dan progres lintas perangkat | Pendaftaran disetujui | 1) Buka program → tandai modul 1 selesai di laptop. 2) Buka akun yang sama di HP. | Progres sama di kedua perangkat (1 dari N modul); dashboard menunjukkan persentase yang benar | 23 |
| UAT-B06 | Peserta | Tinggi | Kuis modul dinilai server | Modul dengan kuis resmi | 1) Kerjakan kuis dengan satu jawaban salah. 2) Kerjakan lagi dengan benar. | Nilai dihitung server; lulus hanya bila mencapai nilai minimal; percobaan tercatat | 23 |
| UAT-B07 | Operator | Tinggi | Mencatat kehadiran | Program angkatan dengan sesi | 1) Konsol Kurasi → Kehadiran → pilih program dan sesi. 2) Tandai Hadir/Izin/Tidak hadir. 3) Simpan. | Kehadiran tersimpan; ringkasan persentase per peserta berubah | 23, 24 |
| UAT-B08 | Peserta, Approver | Kritis | Persetujuan kelulusan dan sertifikat | Peserta menyelesaikan semua modul | 1) Peserta: tab Certificate menunjukkan "Menunggu persetujuan". 2) Approver: Persetujuan Kelulusan → Setujui. 3) Peserta: unduh sertifikat. 4) Siapa pun: verifikasi nomor sertifikat. | Sertifikat terbit dengan nomor dari server; halaman verifikasi menampilkan data yang sama; label CONTOH masih ada sampai template resmi | 24, 26, 27 |
| UAT-B09 | Approver, Peserta | Tinggi | Remedial dengan alasan | Peserta di antrean kelulusan | 1) Approver: Minta remedial dengan alasan. 2) Peserta membuka program. | Peserta melihat alasan dan tindak lanjut; sertifikat belum terbit | 24 |
| UAT-B10 | Operator, Approver | Kritis | Membuat program lewat draf | Akun Operator dan Approver berbeda | 1) Operator: Program Academy → buat Master Course (modul, sampul) → ajukan. 2) Approver lain: setujui. 3) Operator: buat Course Offering → ajukan → Approver setujui. | Program tayang di katalog hanya setelah disetujui orang lain; Operator tidak bisa menyetujui drafnya sendiri | 20, 21 |
| UAT-B11 | Peserta | Sedang | Pengingat belajar | Terdaftar ≥ 3 hari tanpa membuka modul | 1) Buka lonceng. 2) Tandai satu modul selesai. 3) Buka lonceng lagi. | Ada "Anda belum mulai belajar"; setelah mulai, pengingat itu hilang | 23 |

## C. Request a Training dan TNA

| ID | Peran | Prioritas | Skenario | Prasyarat | Langkah | Hasil yang diharapkan | Slide |
|---|---|---|---|---|---|---|---|
| UAT-C01 | Pengguna Terdaftar | Kritis | Mengirim permintaan pelatihan | Akun terdaftar | 1) Academy → Request a Training. 2) Isi 6 langkah (sengaja kosongkan satu kolom wajib dulu). 3) Kirim. | Kolom yang salah ditandai sebelum kirim; peringatan bila ada pelatihan serupa; permintaan masuk My Training Requests dengan nomor referensi | 25 |
| UAT-C02 | Operator | Tinggi | Cek kelengkapan dan tugaskan reviewer | Permintaan C01 | 1) Konsol Kurasi → Permintaan Pelatihan → Buka. 2) Assign reviewer. 3) Reassign ke reviewer lain. 4) Cancel. | Penugasan tercatat; reviewer lama tidak bisa lagi mengisi rekomendasi; pemohon melihat status "Sedang direview" | 25 |
| UAT-C03 | Reviewer | Tinggi | Review dan rekomendasi | Ditugaskan di C02 | 1) Buka pengajuan → cek duplikat → pilih rekomendasi dan alasan → Submit. 2) Coba ubah setelah terkirim. | Status menjadi "Review substansi selesai"; rekomendasi terkirim tidak bisa diubah, hanya ditarik | 25 |
| UAT-C04 | Operator, Approver | Kritis | TNA merujuk program yang ada | Dua permintaan yang sudah direview | 1) Operator: susun TNA dari keduanya → rekomendasi "program yang ada" → ajukan. 2) Approver lain: setujui. 3) Pemohon membuka permintaannya. | Kedua permintaan disetujui sekaligus; pemohon melihat tautan ke program yang direkomendasikan | 25 |
| UAT-C05 | Operator, Approver, Pemohon | Tinggi | TNA program baru | Permintaan yang sudah direview | 1) TNA dengan rekomendasi "program baru" → disetujui. 2) Operator melengkapi draf Master Course → disetujui. 3) Pemohon membuka lonceng. | Draf Master Course terbentuk otomatis; pemohon menerima "Program baru untuk permintaan Anda disetujui" | 25 |
| UAT-C06 | Pemohon | Sedang | Menarik permintaan | Permintaan yang belum diputuskan | 1) My Training Requests → Withdraw dengan alasan. | Status Withdrawn; penugasan reviewer ikut dibatalkan | 25 |

## D. Knowledge Hub

| ID | Peran | Prioritas | Skenario | Prasyarat | Langkah | Hasil yang diharapkan | Slide |
|---|---|---|---|---|---|---|---|
| UAT-D01 | Pengguna Terdaftar | Kritis | Mengirim publikasi | Akun terdaftar | 1) Knowledge Hub → Submit a Resource. 2) Isi metadata, unggah PDF atau tautan. 3) Coba tautan tanpa https:// dulu. 4) Kirim. | Isian salah ditandai; peringatan bila judul atau tautan mirip yang sudah ada; publikasi masuk My Contributions berstatus menunggu | 30, 31 |
| UAT-D02 | Reviewer, Approver, Kontributor | Kritis | Revisi lalu tayang | Publikasi D01 | 1) Minta revisi dengan catatan. 2) Kontributor memperbaiki dan mengirim ulang. 3) Setujui. | Kontributor diberi tahu di setiap langkah; setelah disetujui, publikasi tampil di katalog publik | 30, 31 |
| UAT-D03 | Kontributor, Approver | Tinggi | Memperbarui publikasi yang tayang | Publikasi tayang | 1) Kontributor membuka pembaruan → ubah judul → ajukan. 2) Sebelum disetujui, cek katalog publik. 3) Setujui. | Versi lama tetap tayang selama review; setelah disetujui versi baru tayang dan riwayat versi bertambah | 32 |
| UAT-D04 | Publisher | Tinggi | Menurunkan dan menayangkan lagi | Publikasi tayang | 1) Konsol Kurasi → Penayangan → turunkan dengan alasan. 2) Cek katalog. 3) Tayangkan lagi. | Publikasi hilang lalu muncul lagi di katalog; alasan tercatat di riwayat | 16, 45 |
| UAT-D05 | Publik | Sedang | Mencari dan mengunduh | Ada publikasi tayang | 1) Search → ketik kata kunci → filter Jenis dan Tahun. 2) Buka hasil → unduh. | Hasil relevan di atas; unduhan berhasil; jumlah unduhan bertambah di Laporan Manajemen | 33, 34 |

## E. Experts

| ID | Peran | Prioritas | Skenario | Prasyarat | Langkah | Hasil yang diharapkan | Slide |
|---|---|---|---|---|---|---|---|
| UAT-E01 | Pengguna Terdaftar | Kritis | Mendaftar sebagai expert | Akun terdaftar | 1) Experts → Become an Expert. 2) Isi profil, keahlian, bahasa, bukti. 3) Kirim. | Isian salah ditandai per langkah; pengajuan berstatus menunggu verifikasi | 36 |
| UAT-E02 | Verifier, Approver | Kritis | Verifikasi expert | Pengajuan E01 | 1) Konsol Kurasi → Verifikasi Expert → minta revisi atau setujui. | Setelah disetujui, profil tampil di direktori expert; pemohon diberi tahu | 36 |
| UAT-E03 | Expert, Approver | Tinggi | Kualifikasi trainer dan mengajukan modul | Expert terverifikasi | 1) Ajukan kualifikasi trainer → disetujui. 2) Trainer Portal → Submit Module → ajukan. 3) Approver menyetujui modul. | Modul tayang di Academy; kuota modul sesuai level trainer | 39, 41 |
| UAT-E04 | Pemohon, Operator, Approver, Expert | Kritis | Permintaan layanan expert | Expert aktif dengan ketersediaan | 1) Pemohon: Experts → Request an Expert. 2) Operator: tetapkan tanggal → usulkan kandidat. 3) Approver lain: setujui usulan. 4) Expert: terima. 5) Operator: jadwalkan → selesai. | Setiap pihak menerima notifikasi pada langkahnya; expert yang cuti pada tanggal kegiatan tidak bisa diusulkan; riwayat fasilitasi bertambah | 38, 40 |
| UAT-E05 | Operator, calon expert | Tinggi | Klaim profil (Profile Claim) | Profil expert tanpa akun | 1) Operator: Profil Tanpa Akun → buat profil → salin tautan klaim. 2) Calon expert membuka tautan → mengisi pernyataan dan bukti identitas → kirim. 3) Verifier menyetujui. | Profil tertaut ke akun calon expert; tidak terbentuk profil ganda | 37 |

## F. Konsol dan tata kelola

| ID | Peran | Prioritas | Skenario | Prasyarat | Langkah | Hasil yang diharapkan | Slide |
|---|---|---|---|---|---|---|---|
| UAT-F01 | Operator, Approver | Tinggi | Halaman situs lewat CMS | Akun Operator dan Approver berbeda | 1) Konsol Kurasi → Konten Situs → buat halaman dengan blok teks dan gambar → ajukan. 2) Approver menyetujui. 3) Buka /p/alamat-halaman. | Halaman tampil hanya setelah disetujui; menu bisa diatur tanpa mengubah kode | 13, 43 |
| UAT-F02 | Operator, Approver | Sedang | Usulan Data Master | Akun Operator | 1) Data Master → usulkan bidang keahlian baru. 2) Approver menyetujui. 3) Buka formulir Become an Expert. | Bidang baru muncul di formulir; perubahan tercatat di audit | 15, 16 |
| UAT-F03 | Admin atau Approver | Tinggi | Laporan Manajemen | Ada data kegiatan | 1) Konsol Kurasi → Laporan Manajemen → 3 bulan terakhir. 2) Unduh CSV dan buka di Excel. | Angka per bulan, kinerja SLA, per program, dan pemakaian KH tampil; CSV terbaca rapi | 8, 14 |
| UAT-F04 | Admin | Tinggi | Jejak audit | Ada keputusan dari skenario sebelumnya | 1) Portal Admin → Audit Log → cari keputusan dari B03 atau D02. | Tercatat siapa, kapan, dan apa yang diputuskan | 13, 16 |
| UAT-F05 | Admin | Sedang | Mengatur SLA | Akun Admin | 1) Konsol Kurasi → SLA Alur Kerja → ubah target satu tahap → simpan. | Target baru dipakai di daftar pengajuan dan Laporan Manajemen | 13 |

## G. Lintas sistem

| ID | Peran | Prioritas | Skenario | Prasyarat | Langkah | Hasil yang diharapkan | Slide |
|---|---|---|---|---|---|---|---|
| UAT-G01 | Publik | Sedang | Pencarian terintegrasi | - | 1) Search → ketik dua kata. 2) Pakai filter Negara dan "Hanya data terverifikasi". 3) Muat ulang halaman. | Hasil berisi kedua kata; data contoh tersembunyi saat dicentang; filter tetap setelah dimuat ulang | 8 |
| UAT-G02 | Semua peran | Tinggi | Tampilan di HP | HP dengan browser | 1) Ulangi B02, B05, dan C01 dari HP. | Tidak ada tombol tertutup atau teks terpotong; formulir bisa dikirim | 9 |
| UAT-G03 | Dua Approver | Tinggi | Dua orang memutuskan bersamaan | Satu pengajuan menunggu keputusan | 1) Dua Approver membuka pengajuan yang sama. 2) Keduanya menekan Setujui hampir bersamaan. | Hanya satu keputusan tercatat; yang kedua mendapat pesan bahwa pengajuan sudah diputuskan | 13 |
| UAT-G04 | Publik | Sedang | Bahasa Indonesia dan Inggris | - | 1) Ganti bahasa ID/EN di Navbar. 2) Buka beberapa halaman utama. | Menu dan label utama berganti bahasa; tidak ada teks rusak | 9 |

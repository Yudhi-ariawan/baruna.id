# Rencana UAT BARUNA

**Untuk:** mentor, perwakilan pengguna dan pengelola yang menjadi penguji, dan tim pengembang.
**Acuan:**
- Slide 18 (pengujian dan UAT sebagai proses pengendalian);
- Slide 48 (UAT, *defect record*, Berita Acara);
- Slide 50 (tahap 6–7 pengujian dan UAT);
- Feature Gap Matrix butir A16, E11, dan E15.

**Disusun:** 1 Desember 2026, oleh Barry Arya (peserta magang). Status: **draf.** Jadwal, peserta, dan penandatangan menunggu keputusan mentor (roadmap 5.3, 4–10 Feb 2027).

---

## 1. Apa itu UAT

**UAT (*User Acceptance Testing*, uji penerimaan pengguna)** adalah pengujian terakhir sebelum aplikasi dipakai resmi. Bedanya dengan uji yang sudah berjalan:

| | Uji otomatis (sudah ada) | Uji manual pengembang (sudah ada) | **UAT** |
|---|---|---|---|
| Siapa | Skrip (`npm run test:...`) | Pemilik proyek dan pengembang | **Calon pengguna nyata**: perwakilan peserta, trainer, operator, approver, admin |
| Yang ditanya | "Apakah kodenya benar?" | "Apakah fiturnya jalan seperti yang dibangun?" | **"Apakah aplikasi ini memenuhi kebutuhan kami dan siap dipakai?"** |
| Acuan | Aturan teknis | Catatan perbaikan | **Proses bisnis di 51 slide** |
| Hasil | Lulus/gagal per cek | Catatan di KESIAPAN_RILIS | **Berita Acara UAT** yang ditandatangani, sebagai dasar keputusan rilis |

Dalam UAT, penguji menjalankan **skenario** (urutan langkah nyata, misalnya "peserta mendaftar, diminta perbaikan, lalu disetujui"). Untuk setiap skenario, penguji mencatat apakah hasilnya sesuai harapan. Setiap ketidaksesuaian dicatat sebagai **cacat** (*defect*), diperbaiki pengembang, lalu diuji ulang. Bila syarat kelulusan terpenuhi, hasilnya dituangkan dalam **Berita Acara** yang ditandatangani penguji dan penanggung jawab.

## 2. Ruang lingkup

- **Masuk:** alur yang sudah dibangun di Academy, Request a Training dan TNA, Knowledge Hub, Experts, Konsol Kurasi dan Portal Admin, serta fungsi lintas sistem (notifikasi, pencarian, tampilan HP, bahasa). Daftar lengkapnya ada di `SKENARIO_UAT.md`: 40 skenario dalam 7 kelompok.
- **Tidak masuk**, karena belum dibangun atau masih menunggu keputusan:
  - email notifikasi;
  - pembayaran/PNBP;
  - SSO KKP;
  - sertifikat resmi (template, nomor, TTE);
  - Events, Community, dan Partnership sebagai data terstruktur;
  - impor data historis.
- **Lingkungan:** salinan aplikasi dengan database uji, **bukan** database produksi.
  - Semua migrasi sudah dijalankan (cek `supabase/check_migrations.sql`).
  - Data uji disiapkan sebelumnya: program tayang, publikasi, dan expert aktif.

## 3. Peran dan penguji

| Peran penguji | Mewakili | Jumlah usulan | Skenario utama |
|---|---|---|---|
| Peserta | Calon peserta pelatihan (ASN/penyuluh) | 2–3 orang | A, B, C01, G |
| Expert/Trainer | Narasumber BARUNA | 1–2 | E, D01 |
| Reviewer/Verifier | Tim kurasi | 1–2 | C03, D02, E02 |
| Operator | Pengelola program | 1–2 | B03, B07, B10, C02, C04, E04, F01 |
| Approver | Pejabat penyetuju | 1–2 (harus orang berbeda dari Operator) | B08, B10, C04, D02, F |
| Admin | Pengelola sistem | 1 | A02, F03–F05 |

Setiap penguji memakai **akun uji sesuai perannya**. Akunnya dibagikan terpisah, dan kata sandi tidak ditulis di dokumen.

## 4. Syarat mulai dan syarat lulus

**Syarat mulai:**
1. semua migrasi dijalankan dan `check_migrations.sql` menunjukkan OK;
2. uji otomatis utama lulus (`npm run audit:bom-waktu`);
3. data uji dan akun uji siap;
4. skenario disetujui mentor;
5. temuan yang diketahui sudah ditutup (lihat bagian 8).

**Syarat lulus (usulan, ditetapkan mentor):**
- **semua** skenario **Kritis** lulus;
- minimal **90%** skenario Tinggi lulus;
- **tidak ada cacat terbuka** bertingkat **Kritis** atau **Tinggi**;
- cacat Sedang/Rendah yang masih terbuka dicatat di Berita Acara beserta rencana perbaikannya.

## 5. Tingkat cacat

| Tingkat | Arti | Contoh | Target perbaikan |
|---|---|---|---|
| **Kritis** | Alur inti tidak bisa diselesaikan, data salah atau bocor | Pendaftaran tidak bisa dikirim; peserta lain bisa melihat data orang lain | Sebelum UAT dilanjutkan |
| **Tinggi** | Alur bisa selesai tetapi dengan jalan memutar, atau hasilnya keliru | Notifikasi tidak sampai; angka laporan salah | Sebelum Berita Acara |
| **Sedang** | Mengganggu tetapi tidak salah | Pesan error tidak jelas; tata letak HP berantakan | Boleh sesudah rilis, dengan jadwal |
| **Rendah** | Kosmetik | Salah ketik, warna | Backlog |

## 6. Alur kerja UAT

1. **Penjelasan singkat (30 menit):** tujuan, cara mengisi `LEMBAR_UAT.xlsx`, dan akun.
2. **Pelaksanaan:** penguji menjalankan skenario sesuai perannya dan mengisi kolom **Hasil** (Lulus / Gagal / Terhambat), **Penguji**, **Tanggal**, dan **Catatan** di lembar *Skenario*.
3. **Mencatat cacat:** setiap hasil Gagal dicatat di lembar *Cacat*.
   - Isinya: nomor (CACAT-001, dst.), skenario, tingkat, apa yang terjadi, langkah mengulanginya, dan tangkapan layar (nama file).
   - Nomor cacat ditulis juga di kolom *ID Cacat* pada skenario itu.
4. **Perbaikan:** pengembang memperbaiki, menulis catatan perbaikan (nomor commit dan bagian CATATAN_PERBAIKAN), lalu mengubah status cacat menjadi *Diperbaiki*.
5. **Uji ulang:** penguji yang sama menjalankan ulang skenario itu. Bila sesuai, status cacat menjadi *Diverifikasi* dan hasil skenario menjadi Lulus.
6. **Rekap:** lembar *Rekap* menghitung otomatis jumlah lulus/gagal per prioritas, cacat terbuka per tingkat, dan apakah syarat lulus terpenuhi.
7. **Berita Acara** (bagian 9) diisi dari Rekap, lalu ditandatangani.

## 7. Jadwal (usulan, menunggu mentor)

| Kegiatan | Waktu | Catatan |
|---|---|---|
| Persiapan: skenario, lembar, template Berita Acara | 1 Des 2026 | **Selesai** (dokumen ini) |
| Penutupan temuan yang diketahui (bagian 8) | sebelum UAT | |
| Gladi UAT oleh pemilik proyek (3–5 skenario) | sebelum UAT | Menguji lembarnya, bukan aplikasinya |
| UAT putaran 1 | roadmap 5.3 (4–10 Feb 2027) | Peserta dan tanggal ditetapkan mentor |
| Perbaikan dan uji ulang | 1 minggu sesudahnya | |
| Penandatanganan Berita Acara | sesudah syarat lulus terpenuhi | |

## 8. Temuan yang diketahui sebelum UAT

| # | Temuan | Skenario terdampak | Rencana |
|---|---|---|---|
| T1 | **Lupa kata sandi belum ada** di halaman masuk (ditemukan saat menyusun skenario, 1 Des) | UAT-A03 | **Selesai 1 Des** (CATATAN_PERBAIKAN 2cu). Saat UAT, email reset butuh SMTP resmi; server email bawaan Supabase sangat terbatas |
| T2 | Sertifikat masih berlabel CONTOH | UAT-B08 | Menunggu keputusan template/nomor/TTE; skenario menguji alurnya saja |
| T3 | Target SLA baru ada untuk Permintaan Pelatihan, dan nilainya sementara | UAT-F05, F03 | Menunggu nilai resmi dari mentor |
| T4 | Email notifikasi ditunda | semua yang menyebut notifikasi | UAT memakai notifikasi lonceng |
| T5 | **Konfirmasi email saat mendaftar tidak aktif**, dan proyek ini belum pernah mengirim email autentikasi. Dicek 1 Des: dari 26 akun dengan email asli, tidak ada yang pernah dikirimi email konfirmasi atau reset | UAT-A01, A03 | Mentor memutuskan apakah konfirmasi email wajib di produksi. Menurut pemilik proyek (1 Des), SMTP dengan domain asli sudah ada di `main`, jadi UAT sebaiknya dijalankan di lingkungan itu |

## 9. Template Berita Acara UAT

> Salin bagian ini ke dokumen resmi (kop surat instansi) saat UAT selesai. Isian dalam [kurung siku] diganti.

---

**BERITA ACARA USER ACCEPTANCE TEST (UAT)**
**Aplikasi BARUNA (Indonesia's Marine and Fisheries Knowledge & Capacity Building Network)**
Nomor: [nomor surat]

Pada hari ini [hari], tanggal [tanggal], bertempat di [tempat/daring], telah dilaksanakan User Acceptance Test (UAT) aplikasi BARUNA dengan rincian sebagai berikut.

1. **Versi yang diuji:** branch [nama branch], commit [nomor commit], lingkungan [alamat aplikasi uji].
2. **Periode pengujian:** [tanggal mulai] s.d. [tanggal selesai].
3. **Ruang lingkup:** sesuai Skenario UAT versi [tanggal], sebanyak [jumlah] skenario.
4. **Hasil pengujian** (dari lembar Rekap):

| Prioritas | Jumlah skenario | Lulus | Gagal | Terhambat |
|---|---|---|---|---|
| Kritis | [ ] | [ ] | [ ] | [ ] |
| Tinggi | [ ] | [ ] | [ ] | [ ] |
| Sedang | [ ] | [ ] | [ ] | [ ] |

5. **Cacat yang masih terbuka:** Kritis [ ], Tinggi [ ], Sedang [ ], Rendah [ ]. Rinciannya terlampir, beserta rencana perbaikan.
6. **Kesimpulan:** berdasarkan syarat kelulusan yang disepakati, aplikasi BARUNA dinyatakan:
   - [ ] **DITERIMA** dan siap digunakan;
   - [ ] **DITERIMA DENGAN CATATAN**, dengan perbaikan yang harus diselesaikan sebelum [tanggal];
   - [ ] **BELUM DITERIMA**, dan akan dilakukan UAT ulang pada [tanggal].

Lampiran: (1) Lembar UAT (hasil per skenario); (2) Daftar cacat; (3) Daftar hadir penguji.

| Penguji (perwakilan pengguna) | Penanggung jawab aplikasi | Mengetahui |
|---|---|---|
| | | |
| [nama, jabatan] | [nama, jabatan] | [nama, jabatan] |

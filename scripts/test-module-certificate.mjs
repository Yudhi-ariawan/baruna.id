// Unit test: aturan layar periksa identitas sertifikat modul (src/lib/learning/module-certificate.ts).
// Run: npm run test:module-certificate
import {
  CERTIFICATE_IDENTITY_FIELDS,
  certificateErrorText,
  identityDiffers,
  identityEdits,
  identityFormErrors,
} from "../src/lib/learning/module-certificate.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

const id = {
  nama: "Budi Santoso, S.Pi", nip: "198001012005011001", tempatLahir: "Jakarta", tanggalLahir: "1980-01-01",
  jabatan: "Penyuluh Perikanan", pangkatGolongan: "Penata / III-c", instansiUnitKerja: "Pusat Pelatihan KP",
};

console.log("Perubahan identitas");
check(!identityDiffers(id, { ...id }), "identitas sama = tidak berubah");
check(!identityDiffers(id, { ...id, nama: "  Budi   Santoso, S.Pi " }), "spasi berlebih tidak dihitung perubahan");
check(identityDiffers(id, { ...id, nip: "198001012005011002" }), "NIP berbeda = berubah");
const e = identityEdits(id, { ...id, nama: "Budi Santoso, S.Pi., M.Si", jabatan: "Penyuluh Perikanan" });
check(Object.keys(e).join() === "nama" && e.nama === "Budi Santoso, S.Pi., M.Si", "hanya kolom yang berubah yang dikirim");
check(Object.keys(identityEdits(id, { ...id })).length === 0, "tanpa perubahan = tanpa kiriman (biodata tidak disimpan ulang)");
check(CERTIFICATE_IDENTITY_FIELDS.length === 7 && CERTIFICATE_IDENTITY_FIELDS.includes("tanggalLahir"), "7 kolom identitas sertifikat");

console.log("Pemeriksaan isian");
check(Object.keys(identityFormErrors(id)).length === 0, "identitas lengkap sah");
check(Boolean(identityFormErrors({ ...id, nama: "Budi 2" }).nama), "nama berangka ditolak");
check(Boolean(identityFormErrors({ ...id, nip: "19#80" }).nip), "NIP dengan simbol ditolak");
check(Boolean(identityFormErrors({ ...id, tanggalLahir: "" }).tanggalLahir), "tanggal lahir kosong ditolak");
check(Boolean(identityFormErrors({ ...id, instansiUnitKerja: " " }).instansiUnitKerja), "instansi kosong ditolak");

console.log("Pesan galat");
check(certificateErrorText("ERROR: module_not_passed") === "Sertifikat hanya bisa diajukan setelah lulus kuis akhir modul.", "belum lulus");
check(/Pengajuan Anda sendiri/.test(certificateErrorText("completion_self_decision_forbidden")), "kunci terpanjang menang (bukan 'forbidden')");
check(/Biodata Peserta/.test(certificateErrorText("biodata_required")), "biodata belum ada");
check(/20261203020000/.test(certificateErrorText('relation "public.module_completions" does not exist')), "migrasi belum dijalankan dikenali");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

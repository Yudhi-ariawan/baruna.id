// Unit test: src/lib/notifications/proposal-notifications.ts (gaps G2–G4 of
// RANCANGAN_NOTIFIKASI, kurikulum 3.2 "Trigger Rules"; CATATAN 2ec).
// Run: npm run test:proposal-notifications
import {
  buildProposalNotifs, draftTitle, draftUrl, enrollmentReceipt, PROPOSAL_NOTICES_SINCE,
} from "../src/lib/notifications/proposal-notifications.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const AFTER = "2026-12-15T02:00:00Z", BEFORE = "2026-12-10T02:00:00Z";
const D1 = "11111111-1111-4111-8111-111111111111", D2 = "22222222-2222-4222-8222-222222222222";

console.log("== G2: draf Program Academy");
const course = { source: "program", draftId: D1, draftKind: "master_course", payload: { title: "Budidaya Rumput Laut" } };
let n = buildProposalNotifs({
  drafts: [
    { ...course, logId: "L1", decision: "revision_requested", note: "Lengkapi jam pelajaran modul 2.", createdAt: AFTER },
    { ...course, logId: "L2", decision: "approved", note: null, createdAt: "2026-12-16T02:00:00Z" },
  ],
  masterData: [],
});
check(n.length === 2 && new Set(n.map((x) => x.id)).size === 2, "revisi lalu persetujuan: dua notifikasi, id berbeda (riwayat tetap ada)");
const rev = n.find((x) => x.id === "program-draft-decision-L1");
check(rev?.type === "revision_requested" && rev.title === 'Draf Master Course perlu diperbaiki: "Budidaya Rumput Laut"'
  && rev.body.startsWith("Lengkapi jam pelajaran modul 2.") && rev.body.includes("kirim lagi"), `diminta perbaikan dengan catatan penyetuju (${rev?.title})`);
const ok = n.find((x) => x.id === "program-draft-decision-L2");
check(ok?.type === "approved" && ok.targetUrl === `/governance/programs/${D1}` && ok.subjectId === `program-draft-${D1}`, "disetujui, tautan ke draf di Konsol");
n = buildProposalNotifs({ drafts: [{ source: "program", draftId: D2, draftKind: "course_offering", payload: { offering_title: "Angkatan 1 Bali" },
  logId: "L3", decision: "rejected", note: "Jadwal bentrok dengan angkatan lain.", createdAt: AFTER }], masterData: [] });
check(n[0]?.type === "rejected" && n[0].title === 'Draf Course Offering ditolak: "Angkatan 1 Bali"' && n[0].body === "Jadwal bentrok dengan angkatan lain.",
  "Course Offering ditolak memakai judul offering dan alasannya");

console.log("== G3: draf CMS dan Data Master");
n = buildProposalNotifs({ drafts: [
  { source: "cms", draftId: D1, draftKind: "page", payload: { title_id: "Tentang Fellowship", slug: "fellowship-info" }, logId: "C1", decision: "approved", note: "", createdAt: AFTER },
  { source: "cms", draftId: D2, draftKind: "menu", payload: { items: [] }, logId: "C2", decision: "rejected", note: "Urutan menu belum sesuai.", createdAt: AFTER },
], masterData: [
  { id: "M1", summary: "Tambah bahasa Jepang", status: "approved", note: null, decidedAt: AFTER },
  { id: "M2", summary: "Nonaktifkan topik Lama", status: "rejected", note: "Topik masih dipakai 3 resource.", decidedAt: AFTER },
] });
const page = n.find((x) => x.id === "cms-draft-decision-C1");
check(page?.title === 'Draf halaman situs disetujui: "Tentang Fellowship"' && page.targetUrl === `/governance/cms/${D1}`, "halaman CMS disetujui, tautan ke draf CMS");
check(n.find((x) => x.id === "cms-draft-decision-C2")?.title === 'Draf menu navigasi ditolak: "Menu navigasi"', "menu navigasi tanpa judul tetap terbaca");
const m1 = n.find((x) => x.id === "master-data-decision-M1-approved");
const m2 = n.find((x) => x.id === "master-data-decision-M2-rejected");
check(m1?.type === "approved" && m1.title === 'Usulan Data Master disetujui: "Tambah bahasa Jepang"' && m1.targetUrl === "/governance/master-data", "usulan Data Master disetujui");
check(m2?.type === "rejected" && m2.body === "Topik masih dipakai 3 resource.", "usulan Data Master ditolak dengan alasannya");
check(n.every((x) => x.actorName === "Konsol Kurasi" && !/[\u{1F300}-\u{1FAFF}★❤]/u.test(x.title + x.body)), "bahasa formal: tanpa emoji, bintang, atau hati");

console.log("== batas waktu mulai");
n = buildProposalNotifs({ drafts: [{ ...course, logId: "OLD", decision: "approved", note: null, createdAt: BEFORE }],
  masterData: [{ id: "MOLD", summary: "Lama", status: "approved", note: null, decidedAt: BEFORE }] });
check(n.length === 0, `keputusan sebelum ${PROPOSAL_NOTICES_SINCE} tidak diumumkan (tidak ada tumpukan lama belum dibaca)`);
n = buildProposalNotifs({ drafts: [{ ...course, logId: "BAD", decision: "approved", note: null, createdAt: "bukan-tanggal" }], masterData: [] });
check(n.length === 0, "tanggal rusak dilewati, bukan galat");

console.log("== judul");
check(draftTitle({ source: "program", draftKind: "master_course", payload: {} }) === "(tanpa judul)", "draf tanpa judul: (tanpa judul)");
check(draftTitle({ source: "cms", draftKind: "form", payload: { slug: "kirim-cv" } }) === "kirim-cv", "formulir tanpa judul memakai alamatnya");
check(draftTitle({ source: "program", draftKind: "master_course", payload: { title: "x".repeat(300) } }).length === 120, "judul panjang dipotong 120 karakter");
check(draftUrl({ source: "cms", draftId: D2 }) === `/governance/cms/${D2}`, "tautan draf CMS");

console.log("== G4: tanda terima pendaftaran");
const first = enrollmentReceipt("Aquaculture — Angkatan 1", false);
const again = enrollmentReceipt("Aquaculture — Angkatan 1", true);
check(first.title === 'Pendaftaran diterima: "Aquaculture — Angkatan 1"' && first.body.includes("menunggu keputusan admin"), "pendaftaran pertama: diterima, menunggu keputusan");
check(again.title.startsWith("Perbaikan pendaftaran diterima") && again.body.includes("sudah Anda perbaiki"), "kirim ulang setelah perbaikan: kalimatnya berbeda");
check(enrollmentReceipt("  ", false).title === 'Pendaftaran diterima: "Pelatihan BARUNA"', "judul kosong diganti nama umum");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

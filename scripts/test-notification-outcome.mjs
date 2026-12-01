// Unit test (no database): bell notifications for the requester after an approved TNA
// recommended a new programme (src/lib/notifications/training-request-outcome.ts,
// CATATAN_PERBAIKAN 2co). Run: npm run test:notification-outcome
import { buildTrainingRequestOutcomeNotifs, programDraftIdOf } from "../src/lib/notifications/training-request-outcome.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };

const D1 = "11111111-1111-4111-8111-111111111111", D2 = "22222222-2222-4222-8222-222222222222", D3 = "33333333-3333-4333-8333-333333333333";
const MC = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const tna = (programDraftId, recommendation = "new_master_course") => ({ tna: { recommendation, programDraftId } });
const subjects = [
  { id: "s-prep", title: "Permintaan disiapkan", metadata: tna(D1) },
  { id: "s-ok", title: "Permintaan mangrove", metadata: tna(D2) },
  { id: "s-stop", title: "Permintaan dihentikan", metadata: tna(D3) },
  { id: "s-existing", title: "Rujuk program lama", metadata: tna(D2, "existing_offering") },
  { id: "s-none", title: "Belum ada TNA", metadata: {} },
];
const drafts = [
  { id: D1, status: "draft", decided_at: null, updated_at: "2026-11-27T00:00:00Z", result_id: null },
  { id: D2, status: "approved", decided_at: "2026-11-28T03:00:00Z", updated_at: "2026-11-28T03:00:00Z", result_id: MC },
  { id: D3, status: "rejected", decided_at: "2026-11-29T03:00:00Z", updated_at: "2026-11-29T03:00:00Z", result_id: null },
];
const courses = [{ id: MC, title: "Rehabilitasi Mangrove" }];
const offering = (id, created_at, extra = {}) => ({ id, master_course_id: MC, offering_code: `RM-${id}`, offering_title: `Kelas ${id}`, created_at,
  learning_engine_version: "shared_v1", shared_learn_path: null, legacy_learn_path: null, ...extra });

console.log("\n== draf program dari metadata permintaan");
check(programDraftIdOf(tna(D1)) === D1, "rekomendasi program baru: id draf terbaca");
check(programDraftIdOf(tna(D1, "existing_offering")) === null, "rekomendasi program lama: tidak ada draf");
check(programDraftIdOf(tna("bukan-uuid")) === null && programDraftIdOf(null) === null, "id rusak atau metadata kosong: diabaikan");

console.log("\n== notifikasi pemohon");
let n = buildTrainingRequestOutcomeNotifs({ subjects, drafts, courses, offerings: [] });
const ids = n.map((x) => x.id);
check(!n.some((x) => x.subjectId === "s-prep"), "program masih disiapkan: belum ada notifikasi");
const approved = n.find((x) => x.subjectId === "s-ok");
check(approved?.type === "approved" && approved.title.includes("Rehabilitasi Mangrove") && approved.createdAt === "2026-11-28T03:00:00Z",
  "program disetujui: notifikasi dengan judul course dan waktu keputusan", JSON.stringify(approved));
check(approved?.targetUrl === "/academy/training-requests/s-ok", "tautan ke halaman permintaan pemohon");
const stopped = n.find((x) => x.subjectId === "s-stop");
check(stopped?.type === "info" && stopped.title.includes("tidak dilanjutkan"), "program ditolak: pemohon diberi tahu tidak dilanjutkan");
check(!n.some((x) => ["s-existing", "s-none"].includes(x.subjectId)), "permintaan tanpa program baru: tidak ada notifikasi dari sumber ini");
check(new Set(ids).size === ids.length, "id notifikasi unik");

console.log("\n== kelas dibuka");
n = buildTrainingRequestOutcomeNotifs({ subjects, drafts, courses, offerings: [
  offering("o1", "2026-11-30T01:00:00Z"),
  offering("o0", "2026-11-20T01:00:00Z", { learning_engine_version: "legacy", legacy_learn_path: "/academy/learn/lama" }),
  { ...offering("x", "2026-11-30T01:00:00Z"), master_course_id: "lain" },
] });
const opens = n.filter((x) => x.id.startsWith("tn-offering-open-"));
check(opens.length === 2, `dua kelas dari course itu: dua notifikasi (${opens.length})`);
const o1 = opens.find((x) => x.id.endsWith("o1"));
check(o1?.targetUrl === "/academy/course/RM-o1" && o1.title.includes("Kelas o1"), "kelas baru: tautan ke halaman course", JSON.stringify(o1));
const o0 = opens.find((x) => x.id.endsWith("o0"));
check(o0?.targetUrl === "/academy/learn/lama", "kelas versi lama: tautan legacy");
check(o0?.createdAt === "2026-11-28T03:00:00Z", "kelas yang dibuat sebelum persetujuan: waktunya mengikuti persetujuan");
const again = buildTrainingRequestOutcomeNotifs({ subjects, drafts, courses, offerings: [offering("o1", "2026-11-30T01:00:00Z")] });
check(again.find((x) => x.id.startsWith("tn-offering-open-"))?.id === o1?.id, "id stabil di setiap pembacaan (tanda sudah dibaca tetap berlaku)");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

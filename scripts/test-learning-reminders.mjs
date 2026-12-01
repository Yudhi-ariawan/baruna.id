// Unit test (no database): learning reminder rules (src/lib/notifications/learning-reminders.ts,
// CATATAN_PERBAIKAN 2cp). Run: npm run test:learning-reminders
import { buildLearningReminders, REMINDER_RULES } from "../src/lib/notifications/learning-reminders.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };
const DAY = 86_400_000;
const NOW = Date.parse("2026-12-10T05:00:00Z");
const ago = (d) => new Date(NOW - d * DAY).toISOString();
const course = (extra) => ({ key: "offering:RM-1", title: "Rehabilitasi Mangrove", url: "/academy/course/RM-1", startedFrom: ago(10), lastActivityAt: null, finished: false, ...extra });
const ids = (list) => list.map((n) => n.id);
const has = (list, prefix) => list.filter((n) => n.id.startsWith(prefix));

console.log(`\n== aturan: belum mulai ${REMINDER_RULES.notStartedDays} hari, tidak aktif ${REMINDER_RULES.inactiveDays} hari, tenggat ${REMINDER_RULES.deadlineDays} hari`);

console.log("\n== belum mulai");
let n = buildLearningReminders([course({ startedFrom: ago(2) })], NOW);
check(has(n, "rem-start-").length === 0, "baru terdaftar 2 hari: belum diingatkan");
n = buildLearningReminders([course({ startedFrom: ago(4) })], NOW);
const start = has(n, "rem-start-")[0];
check(start && start.createdAt === new Date(NOW - 1 * DAY).toISOString(), "terdaftar 4 hari tanpa aktivitas: diingatkan, waktunya hari ke-3", JSON.stringify(start));
check(start?.targetUrl === "/academy/course/RM-1", "tautan ke ruang belajar");
n = buildLearningReminders([course({ startedFrom: ago(4), lastActivityAt: ago(1) })], NOW);
check(has(n, "rem-start-").length === 0, "sudah mulai: pengingat belum mulai hilang");
n = buildLearningReminders([course({ startedFrom: "2026-11-16T07:18:45Z" })], NOW);
check(has(n, "rem-start-")[0]?.createdAt === new Date(REMINDER_RULES.since).toISOString(),
  "jatuh tempo sebelum fitur aktif (19 Nov): ditampilkan bertanggal 1 Des, tidak tenggelam di bawah", has(n, "rem-start-")[0]?.createdAt);

console.log("\n== tidak aktif");
n = buildLearningReminders([course({ lastActivityAt: ago(6) })], NOW);
check(has(n, "rem-idle-").length === 0, "aktif 6 hari lalu: belum diingatkan");
n = buildLearningReminders([course({ lastActivityAt: ago(9), modules: { total: 4, completedAt: [ago(9)] } })], NOW);
const idle = has(n, "rem-idle-")[0];
check(idle && idle.body.includes("1 dari 4 modul"), "tidak aktif 9 hari: diingatkan dengan progresnya", JSON.stringify(idle));
const again = buildLearningReminders([course({ lastActivityAt: ago(9), modules: { total: 4, completedAt: [ago(9)] } })], NOW + DAY);
check(has(again, "rem-idle-")[0]?.id === idle?.id, "hari berikutnya id sama: tidak muncul dua kali");
const back = buildLearningReminders([course({ lastActivityAt: ago(0.5) })], NOW);
check(has(back, "rem-idle-").length === 0, "kembali belajar: pengingat hilang");
const later = buildLearningReminders([course({ lastActivityAt: ago(0.5) })], NOW + 8 * DAY);
check(has(later, "rem-idle-")[0] && has(later, "rem-idle-")[0].id !== idle?.id, "tidak aktif lagi kemudian: pengingat baru (id baru)");

console.log("\n== tenggat kelas");
const closes = (d) => new Date(NOW + d * DAY).toISOString().slice(0, 10);
n = buildLearningReminders([course({ lastActivityAt: ago(1), closesOn: closes(10) })], NOW);
check(has(n, "rem-deadline-").length === 0, "ditutup 10 hari lagi: belum diingatkan");
n = buildLearningReminders([course({ lastActivityAt: ago(1), closesOn: closes(5), modules: { total: 4, completedAt: [ago(3)] } })], NOW);
const dl = has(n, "rem-deadline-")[0];
check(dl && dl.body.includes("Masih 3 dari 4 modul") && dl.type === "revision_requested", "ditutup 5 hari lagi: diingatkan dengan sisa modul", JSON.stringify(dl));
n = buildLearningReminders([course({ lastActivityAt: ago(1), closesOn: closes(-1) })], NOW);
check(has(n, "rem-deadline-").length === 0, "kelas sudah ditutup: pengingat hilang");
n = buildLearningReminders([course({ lastActivityAt: ago(1), closesOn: "bukan-tanggal" })], NOW);
check(has(n, "rem-deadline-").length === 0, "tanggal rusak: diabaikan");

console.log("\n== sudah selesai");
n = buildLearningReminders([course({ finished: true, startedFrom: ago(30), closesOn: closes(2) })], NOW);
check(!n.some((x) => /rem-(start|idle|deadline)-/.test(x.id)), "lulus atau menunggu persetujuan kelulusan: tidak diingatkan lagi");

console.log("\n== tonggak capaian");
const mod = (times) => ({ total: 4, completedAt: times });
n = buildLearningReminders([course({ lastActivityAt: ago(1), modules: mod([ago(3)]) })], NOW);
check(has(n, "rem-milestone-").length === 0, "1 dari 4 modul: belum ada tonggak");
n = buildLearningReminders([course({ lastActivityAt: ago(1), modules: mod([ago(1), ago(3)]) })], NOW);
const half = has(n, "rem-milestone-")[0];
check(half?.id.endsWith("-50") && half.createdAt === ago(1) && half.body.startsWith("2 dari 4"), "2 dari 4: setengah jalan, waktunya modul ke-2 selesai", JSON.stringify(half));
n = buildLearningReminders([course({ finished: true, lastActivityAt: ago(1), modules: mod([ago(1), ago(2), ago(3), ago(4)]) })], NOW);
check(ids(has(n, "rem-milestone-")).sort().join() === "rem-milestone-offering:RM-1-100,rem-milestone-offering:RM-1-50", "4 dari 4: setengah jalan dan semua selesai, tetap tercatat setelah lulus");
n = buildLearningReminders([course({ lastActivityAt: ago(1), modules: { total: 1, completedAt: [ago(1)] } })], NOW);
check(ids(has(n, "rem-milestone-")).join() === "rem-milestone-offering:RM-1-100", "course 1 modul: hanya 'semua selesai'");
n = buildLearningReminders([course({ lastActivityAt: ago(1), modules: mod(["2026-11-20T00:00:00Z", "2026-11-21T00:00:00Z"]) })], NOW);
check(has(n, "rem-milestone-").length === 0, "tonggak yang tercapai sebelum fitur aktif (1 Des) tidak diumumkan");

console.log("\n== modul mandiri");
n = buildLearningReminders([{ key: "module:abc", title: "Zonasi Budidaya", url: "/academy/learn/abc", startedFrom: ago(20), lastActivityAt: ago(8), finished: false }], NOW);
check(has(n, "rem-idle-")[0]?.body.includes("bagian terakhir"), "modul tanpa daftar sub-modul: pengingat tidak aktif tanpa hitungan modul");
check(has(n, "rem-milestone-").length === 0 && has(n, "rem-deadline-").length === 0, "modul mandiri: tanpa tenggat dan tonggak");

const all = buildLearningReminders([course({ startedFrom: ago(4) }), course({ key: "offering:RM-2", lastActivityAt: ago(9), closesOn: closes(3) })], NOW);
check(new Set(ids(all)).size === all.length, "id unik antar-course");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

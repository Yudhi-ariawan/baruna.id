// Unit test (no database): management report sections - service performance against
// the SLA, per-programme figures, Knowledge Hub usage (CATATAN_PERBAIKAN 2cr).
// Run: npm run test:report-sections
import { computeServicePerformance, formatDuration } from "../src/lib/reports/report-sla.ts";
import { computeProgramRows, computeKnowledgeUsage } from "../src/lib/reports/report-programs.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };
const H = 3_600_000;
const T0 = Date.parse("2026-11-10T00:00:00Z");
const at = (h) => new Date(T0 + h * H).toISOString();
const period = { fromIso: "2026-11-01T00:00:00Z", toIso: "2026-11-30T23:59:59Z" };
const policies = [
  { subject_kind: "training_need", status: "pending", target_hours: 72, responsible_label: "Operator", is_active: true },
  { subject_kind: "training_need", status: "under_review", target_hours: 120, responsible_label: "Reviewer", is_active: true },
  { subject_kind: "training_need", status: "decision_pending", target_hours: 72, responsible_label: "Approver", is_active: false },
];
let id = 0;
const row = (subject_id, from, to, h, bf = false) => ({ id: ++id, subject_id, from_status: from, to_status: to, changed_at: at(h), is_backfill: bf });

console.log("\n== kinerja layanan (SLA)");
const subjects = [
  { id: "A", kind: "training_need", current_status: "approved", created_at: at(0) },
  { id: "B", kind: "training_need", current_status: "under_review", created_at: at(0) },
  { id: "C", kind: "training_need", current_status: "pending", created_at: at(0) },
  { id: "D", kind: "training_need", current_status: "pending", created_at: at(0) },
  { id: "K", kind: "knowledge_resource", current_status: "approved", created_at: at(0) },
  { id: "OLD", kind: "knowledge_resource", current_status: "approved", created_at: at(0) },
];
const history = [
  // A: pending 10h (but the requester revised: resubmitted at 6h -> team time 4h), review 130h (late), decided.
  row("A", null, "pending", 0), row("A", "pending", "under_review", 10), row("A", "under_review", "decision_pending", 140), row("A", "decision_pending", "approved", 150),
  // B: pending 80h (late), review still running since 80h: 130h at "now" (late; exactly 120h would still be on time).
  row("B", null, "pending", 0), row("B", "pending", "under_review", 80),
  // C: pending running 100h (late now). D: pending, but the requester is revising now (not the team's turn).
  row("C", null, "pending", 0), row("D", null, "pending", 0),
  // K: KH pending 5h, no SLA target.
  row("K", null, "pending", 0), row("K", "pending", "approved", 5),
  // OLD: reconstructed history, not measured.
  row("OLD", null, "pending", 0, true), row("OLD", "pending", "approved", 50, true),
];
const out = computeServicePerformance({ subjects, history, revisions: [{ subject_id: "A", submitted_at: at(6) }], revisingNow: new Set(["D"]),
  policies, fromIso: period.fromIso, toIso: period.toIso, now: T0 + 210 * H });
const get = (k, s) => out.find((r) => r.kind === k && r.step === s);
const tp = get("training_need", "pending");
check(tp.finished === 2, `pending selesai: A dan B (${tp.finished})`);
check(Math.abs(tp.avgHours - 42) < 0.01, `rata-rata pending (4 + 80) / 2 = 42 jam: waktu revisi pemohon tidak dihitung (${tp.avgHours})`);
check(tp.onTime === 1 && tp.onTimePct === 50, `tepat waktu 1 dari 2 (${tp.onTime}, ${tp.onTimePct}%)`);
check(tp.openNow === 1 && tp.overdueNow === 1, `berjalan sekarang: C saja (D sedang direvisi pemohon) dan terlambat (${tp.openNow}/${tp.overdueNow})`);
const tr = get("training_need", "under_review");
check(tr.finished === 1 && tr.onTime === 0 && tr.openNow === 1 && tr.overdueNow === 1, "review: A terlambat (130 > 120 jam), B masih berjalan dan terlambat");
check(tr.medianHours === 130, `median satu data = datanya (${tr.medianHours})`);
const td = get("training_need", "decision_pending");
check(td.targetHours === null && td.onTimePct === null && td.finished === 1, "target yang tidak aktif tidak dipakai");
const kp = get("knowledge_resource", "pending");
check(kp.finished === 1 && kp.avgHours === 5 && kp.targetHours === null, "KH tanpa target: tetap diukur waktunya, data rekonstruksi (OLD) tidak diukur");
check(!out.some((r) => r.kind === "module"), "jenis tanpa data dan tanpa target tidak ditampilkan");
const later = computeServicePerformance({ subjects, history, revisions: [], revisingNow: new Set(), policies,
  fromIso: "2026-12-01T00:00:00Z", toIso: "2026-12-31T23:59:59Z", now: T0 + 200 * H });
check(later.find((r) => r.kind === "training_need" && r.step === "pending").finished === 0, "tahap yang selesai di bulan lain tidak masuk periode");
check(formatDuration(0.5) === "30 menit" && formatDuration(26) === "1 hari 2 jam" && formatDuration(null) === "–", "format durasi");

console.log("\n== per program");
const programs = computeProgramRows({
  offerings: [
    { id: "o1", code: "OF-1", title: "Angkatan 1", courseTitle: "Rehabilitasi Mangrove", status: "published" },
    { id: "o2", code: "OF-2", title: "Kosong", courseTitle: null, status: "published" },
    { id: "o3", code: "OF-3", title: "Angkatan Lama", courseTitle: "Angkatan Lama", status: "completed" },
  ],
  applications: [
    { offeringCode: "OF-1", status: "approved", created_at: "2026-11-02T00:00:00Z", decision_at: "2026-11-03T00:00:00Z" },
    { offeringCode: "OF-1", status: "pending", created_at: "2026-11-20T00:00:00Z", decision_at: null },
    { offeringCode: "OF-1", status: "approved", created_at: "2026-10-01T00:00:00Z", decision_at: "2026-10-02T00:00:00Z" },
  ],
  enrolments: [
    { offeringId: "o1", enrolment_status: "enrolled", completion_status: "completed" },
    { offeringId: "o1", enrolment_status: "enrolled", completion_status: "in-progress" },
    { offeringId: "o1", enrolment_status: "withdrawn", completion_status: "in-progress" },
    { offeringId: "o3", enrolment_status: "enrolled", completion_status: "completed" },
  ],
  completions: [
    { offeringId: "o1", status: "approved", decided_at: "2026-11-15T00:00:00Z" },
    { offeringId: "o3", status: "approved", decided_at: "2026-09-01T00:00:00Z" },
    { offeringId: "o3", status: "remedial", decided_at: "2026-11-01T00:00:00Z" },
  ],
  fromIso: period.fromIso, toIso: period.toIso,
});
const p1 = programs.find((r) => r.code === "OF-1");
check(p1.title === "Rehabilitasi Mangrove — Angkatan 1", "judul course dan angkatan");
check(p1.applied === 2 && p1.approved === 1 && p1.passed === 1, `dalam periode: 2 pendaftar, 1 disetujui, 1 lulus (${p1.applied}/${p1.approved}/${p1.passed})`);
check(p1.learningNow === 1 && p1.enrolledTotal === 2 && p1.passedTotal === 1 && p1.passRatePct === 50, "saat ini: 1 belajar, 2 peserta (yang mundur tidak dihitung), kelulusan 50%");
const p3 = programs.find((r) => r.code === "OF-3");
check(p3 && p3.passed === 0 && p3.passedTotal === 1 && p3.passRatePct === 100, "program lama tetap tampil; remedial tidak dihitung lulus");
check(!programs.some((r) => r.code === "OF-2"), "program tanpa pendaftar dan peserta tidak ditampilkan");
check(programs[0].code === "OF-1", "urut dari pendaftar terbanyak");

console.log("\n== pemakaian Knowledge Hub");
const usage = computeKnowledgeUsage([
  { id: "1", title: "B", type: "policy_brief", status: "published", views: 10, downloads: 2 },
  { id: "2", title: "A", type: "journal_article", status: "published", views: 3, downloads: 9 },
  { id: "3", title: "C", type: "tool", status: "archived", views: 0, downloads: 0 },
], 2);
check(usage.totals.resources === 3 && usage.totals.views === 13 && usage.totals.downloads === 11, "total semua resource");
check(usage.top.map((r) => r.id).join() === "2,1", "peringkat menurut dilihat + diunduh (12 > 12 diputus unduhan), dibatasi 2");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

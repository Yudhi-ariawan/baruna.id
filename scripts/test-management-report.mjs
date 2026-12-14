// Unit test (no database): management report helpers (src/lib/reports/management-report.ts,
// CATATAN_PERBAIKAN 2cq). Run: npm run test:management-report
import { reportPeriod, summarize, reportCsv, jakartaMonth, REPORT_METRICS, PROGRAM_METRIC_DOMAINS, offeringIdentifiers } from "../src/lib/reports/management-report.ts";

let ok = 0, bad = 0;
const check = (c, l, x = "") => { c ? ok++ : bad++; console.log(c ? "  ok  " : "  FAIL", l, c ? "" : x); };

console.log("\n== periode");
const p = reportPeriod("2026-10-15", "2026-12-01");
check(!("error" in p) && p.months.join() === "2026-10,2026-11,2026-12", "bulan dalam periode: Okt, Nov, Des", JSON.stringify(p));
check(p.fromIso === "2026-10-14T17:00:00.000Z" && p.toIso === "2026-12-01T16:59:59.999Z", "batas hari menurut WIB");
check(reportPeriod("2026-12-01", "2026-11-01").error === "period_reversed", "tanggal terbalik ditolak");
check(reportPeriod("2026-02-30", "2026-03-01").error === "period_invalid", "tanggal yang tidak ada ditolak");
check(reportPeriod("1 Des", "2026-12-01").error === "period_invalid", "format salah ditolak");
check(reportPeriod("2020-01-01", "2026-12-01").error === "period_too_long", "lebih dari 3 tahun ditolak");
const y = reportPeriod("2025-11-01", "2026-02-10");
check(y.months.join() === "2025-11,2025-12,2026-01,2026-02", "melewati pergantian tahun");

console.log("\n== bulan menurut WIB");
check(jakartaMonth("2026-11-30T17:30:00Z") === "2026-12", "30 Nov 17:30 UTC = 1 Des WIB");
check(jakartaMonth("2026-11-30T16:59:00Z") === "2026-11", "30 Nov 16:59 UTC = 30 Nov WIB");

console.log("\n== penghitungan");
const rows = summarize({
  enrol_applied: ["2026-10-20T01:00:00Z", "2026-11-05T01:00:00Z", "2026-11-30T17:30:00Z", "2026-10-14T16:59:59Z", "bukan-tanggal"],
  tn_submitted: ["2026-12-01T10:00:00Z"],
}, p);
const ea = rows.find((r) => r.key === "enrol_applied");
check(ea.total === 3, `di luar periode dan tanggal rusak tidak dihitung (${ea.total})`);
check(ea.byMonth["2026-10"] === 1 && ea.byMonth["2026-11"] === 1 && ea.byMonth["2026-12"] === 1, "per bulan menurut WIB", JSON.stringify(ea.byMonth));
check(rows.length === REPORT_METRICS.length && rows.find((r) => r.key === "kr_approved").total === 0, "indikator tanpa data tetap tampil dengan 0");

console.log("\n== CSV");
const csv = reportCsv({ from: "2026-10-15", to: "2026-12-01", months: p.months, rows, generatedAt: "2026-12-01T05:00:00Z" });
const lines = csv.replace(/^﻿/, "").split("\r\n");
check(csv.startsWith("﻿"), "diawali BOM agar Excel membaca UTF-8");
// Header: judul, periode, program (2dz), dibuat, baris kosong; then the column titles.
check(lines[2] === "Program,Semua program", "kepala CSV menyebut program (tanpa filter: Semua program)", lines[2]);
check(lines[5] === "Bidang,Indikator,Total 2026-10-15 s.d. 2026-12-01,Okt 2026,Nov 2026,Des 2026,Keterangan", "judul kolom", lines[5]);
check(lines.some((l) => l.startsWith("Academy,Pendaftaran peserta masuk,3,1,1,1,")), "baris pendaftaran berisi total dan per bulan");
check(lines.length === 6 + REPORT_METRICS.length + 1, `satu baris per indikator (${lines.length})`);
const evil = reportCsv({ from: "a", to: "b", months: [], generatedAt: "x",
  rows: [{ ...REPORT_METRICS[0], label: '=HYPERLINK("http://jahat")', note: "isi, dengan koma", total: 1, byMonth: {} }] });
check(evil.includes(`"'=HYPERLINK(""http://jahat"")"`), "isi berawalan = tidak dijalankan Excel sebagai rumus", evil.split("\r\n")[5]);
check(evil.includes('"isi, dengan koma"'), "koma di dalam isi diberi tanda kutip");

console.log("\n== filter satu program (CATATAN 2dz)");
const pp = reportPeriod("2026-12-01", "2026-12-31");
const onlyAcademy = summarize({ enrol_applied: ["2026-12-03T02:00:00Z"], tn_submitted: ["2026-12-04T02:00:00Z"] }, pp, PROGRAM_METRIC_DOMAINS);
check(onlyAcademy.length > 0 && onlyAcademy.every((r) => r.domain === "academy"), "satu program: hanya indikator Academy (yang lain tidak terkait program)");
check(onlyAcademy.find((r) => r.key === "enrol_applied").total === 1 && !onlyAcademy.some((r) => r.key === "tn_submitted"), "permintaan pelatihan tidak ikut di laporan per program");
check(summarize({}, pp).length === REPORT_METRICS.length, "tanpa filter program: semua indikator tetap ada");
check(offeringIdentifiers({ code: "of-aza-open-2026", title: "AZA Open 2026" }).join("|") === "of-aza-open-2026|AZA Open 2026", "pendaftaran dicocokkan dengan kode dan judul program (pendaftaran lama memakai judul)");
check(offeringIdentifiers({ code: "of-x", title: 'Judul "aneh"' }).join("|") === "of-x", "judul bertanda kutip tidak dipakai di filter daftar (aman)");
const csvProg = reportCsv({ from: "2026-12-01", to: "2026-12-31", months: pp.months, rows: onlyAcademy, generatedAt: "2026-12-14T00:00:00Z", program: { code: "of-aza-open-2026", title: "AZA Open 2026" } });
check(csvProg.includes("Program,AZA Open 2026 (of-aza-open-2026)"), "CSV mencantumkan program yang disaring");

console.log(`\n${ok} lulus, ${bad} gagal`);
process.exit(bad ? 1 : 0);

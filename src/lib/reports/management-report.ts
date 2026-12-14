// Management report (Slide 8 and 14 "pelaporan dan analytics"; kurikulum 3.4;
// Feature Gap Matrix A11; CATATAN_PERBAIKAN 2cq). Pure helpers shared by the server
// function and the page: period checks, Jakarta month buckets, and the CSV export.
// Tested without a database by scripts/test-management-report.mjs.

export type ReportDomain = "academy" | "training" | "knowledge" | "experts";

/** One counted series; `timestamps` are the events inside the period. */
export type ReportMetricDef = { key: string; domain: ReportDomain; label: string; note: string };

export const REPORT_METRICS: ReportMetricDef[] = [
  { key: "enrol_applied", domain: "academy", label: "Pendaftaran peserta masuk", note: "Pengajuan pendaftaran course, modul, dan program yang dikirim peserta" },
  { key: "enrol_approved", domain: "academy", label: "Pendaftaran disetujui", note: "Keputusan setuju atas pendaftaran (log audit)" },
  { key: "enrol_rejected", domain: "academy", label: "Pendaftaran ditolak", note: "Keputusan tolak atas pendaftaran (log audit)" },
  { key: "enrol_revision", domain: "academy", label: "Pendaftaran diminta perbaikan", note: "Permintaan perbaikan pendaftaran (log audit)" },
  { key: "completion_approved", domain: "academy", label: "Kelulusan disetujui", note: "Persetujuan kelulusan Course Offering" },
  { key: "completion_remedial", domain: "academy", label: "Kelulusan diminta remedial", note: "Keputusan remedial pada Persetujuan Kelulusan" },
  { key: "certificates_issued", domain: "academy", label: "Sertifikat terbit", note: "Sertifikat berstatus terbit, menurut tanggal terbit" },
  { key: "tn_submitted", domain: "training", label: "Permintaan pelatihan masuk", note: "Request a Training yang dikirim pemohon" },
  { key: "tn_approved", domain: "training", label: "Permintaan pelatihan disetujui", note: "Keputusan setuju (lewat TNA)" },
  { key: "tn_closed", domain: "training", label: "Permintaan pelatihan ditutup/ditolak", note: "Keputusan tolak atau penutupan dengan alasan" },
  { key: "tna_approved", domain: "training", label: "TNA disetujui", note: "Training Needs Analysis yang disetujui Approver/Admin" },
  { key: "kr_submitted", domain: "knowledge", label: "Publikasi diajukan", note: "Pengajuan publikasi Knowledge Hub" },
  { key: "kr_approved", domain: "knowledge", label: "Publikasi disetujui", note: "Pengajuan publikasi yang disetujui (persetujuan ulang setelah revisi tidak dihitung lagi)" },
  { key: "module_submitted", domain: "knowledge", label: "Modul diajukan trainer", note: "Pengajuan modul pelatihan" },
  { key: "module_approved", domain: "knowledge", label: "Modul disetujui", note: "Pengajuan modul yang disetujui (persetujuan ulang setelah revisi tidak dihitung lagi)" },
  { key: "expert_submitted", domain: "experts", label: "Pendaftaran expert masuk", note: "Pengajuan menjadi expert" },
  { key: "expert_approved", domain: "experts", label: "Expert disetujui", note: "Pengajuan expert (pendaftaran atau pembaruan profil) yang disetujui" },
  { key: "service_submitted", domain: "experts", label: "Permintaan layanan expert masuk", note: "Permintaan Penugasan Expert yang dikirim pemohon" },
  { key: "service_completed", domain: "experts", label: "Permintaan layanan selesai", note: "Penugasan expert yang ditandai selesai" },
];

export const DOMAIN_LABEL: Record<ReportDomain, string> = {
  academy: "Academy",
  training: "Permintaan Pelatihan",
  knowledge: "Knowledge Hub dan Modul",
  experts: "Experts",
};

export const MAX_REPORT_DAYS = 3 * 366;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Period as Jakarta calendar days, inclusive. Returns an error code instead of throwing. */
export function reportPeriod(from: string, to: string): { fromIso: string; toIso: string; months: string[] } | { error: string } {
  if (!YMD.test(from) || !YMD.test(to)) return { error: "period_invalid" };
  const start = Date.parse(`${from}T00:00:00+07:00`);
  const end = Date.parse(`${to}T23:59:59.999+07:00`);
  if (Number.isNaN(start) || Number.isNaN(end) || new Date(`${from}T00:00:00Z`).toISOString().slice(0, 10) !== from
      || new Date(`${to}T00:00:00Z`).toISOString().slice(0, 10) !== to) return { error: "period_invalid" };
  if (end < start) return { error: "period_reversed" };
  if ((end - start) / 86_400_000 > MAX_REPORT_DAYS) return { error: "period_too_long" };
  const months: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  const last = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    months.push(key);
    if (key >= last) break;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return { fromIso: new Date(start).toISOString(), toIso: new Date(end).toISOString(), months };
}

/** Month of a timestamp in Asia/Jakarta (YYYY-MM). */
export function jakartaMonth(iso: string): string {
  return new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 7);
}

export type ReportRow = ReportMetricDef & { total: number; byMonth: Record<string, number> };

/** A Course Offering chosen in the report's programme filter (kurikulum 3.4, CATATAN 2dz). */
export type ReportProgram = { code: string; title: string };

export type ManagementReport = {
  from: string;
  to: string;
  months: string[];
  rows: ReportRow[];
  generatedAt: string;
  /** Set when the report is filtered to one programme: then only Academy rows are present. */
  program?: ReportProgram | null;
};

/** Indicators that belong to one Course Offering; the others are not counted per programme. */
export const PROGRAM_METRIC_DOMAINS: ReportDomain[] = ["academy"];

/**
 * Values that may name an offering in course_enrollment_applications.course_id and in the
 * enrolment audit log: its code, and its title for applications made before 2as. Values
 * with quotes or backslashes are left out (they cannot be passed safely in a list filter).
 */
export function offeringIdentifiers(program: ReportProgram): string[] {
  return [...new Set([program.code, program.title])].filter((v) => v && !/["\\]/.test(v));
}

/** Totals and per-month counts. Timestamps outside the period are ignored (defensive). */
export function summarize(
  series: Record<string, string[]>,
  period: { fromIso: string; toIso: string; months: string[] },
  domains: ReportDomain[] | null = null,
): ReportRow[] {
  const lo = Date.parse(period.fromIso), hi = Date.parse(period.toIso);
  return REPORT_METRICS.filter((def) => !domains || domains.includes(def.domain)).map((def) => {
    const byMonth: Record<string, number> = Object.fromEntries(period.months.map((m) => [m, 0]));
    let total = 0;
    for (const ts of series[def.key] ?? []) {
      const t = Date.parse(ts);
      if (Number.isNaN(t) || t < lo || t > hi) continue;
      total += 1;
      const month = jakartaMonth(ts);
      if (month in byMonth) byMonth[month] += 1;
    }
    return { ...def, total, byMonth };
  });
}

const MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const monthLabel = (key: string) => `${MONTHS_ID[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

/** A cell that a spreadsheet must not run as a formula, quoted for CSV. */
function csvCell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Any table as CSV for Excel (UTF-8 BOM, CRLF, formula-safe cells). */
export function csvTable(lines: Array<Array<string | number>>): string {
  return "﻿" + lines.map((cells) => cells.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Starts a browser download of a CSV text. */
export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** CSV with a header block, one row per metric and one column per month. */
export function reportCsv(report: ManagementReport): string {
  const head = ["Bidang", "Indikator", `Total ${report.from} s.d. ${report.to}`, ...report.months.map(monthLabel), "Keterangan"];
  const lines = [
    [`Laporan Manajemen BARUNA`],
    [`Periode`, `${report.from} s.d. ${report.to} (WIB)`],
    [`Program`, report.program ? `${report.program.title} (${report.program.code})` : "Semua program"],
    [`Dibuat`, report.generatedAt],
    [],
    head,
    ...report.rows.map((r) => [DOMAIN_LABEL[r.domain], r.label, r.total, ...report.months.map((m) => r.byMonth[m] ?? 0), r.note]),
  ];
  return csvTable(lines);
}

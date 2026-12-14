import { Fragment } from "react";
import { DOMAIN_LABEL, monthLabel, type ManagementReport, type ReportDomain } from "@/lib/reports/management-report";

/** One row per indicator, grouped by domain; total for the period, then one column per month. */
export function ReportTable({ report }: { report: ManagementReport }) {
  // A programme filter leaves only Academy rows: domains without rows are not shown.
  const domains = (Object.keys(DOMAIN_LABEL) as ReportDomain[]).filter((d) => report.rows.some((r) => r.domain === d));
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-white">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="sticky left-0 bg-muted/40 px-3 py-2 text-left">Indikator</th>
            <th className="px-3 py-2 text-right">Total</th>
            {report.months.map((m) => (
              <th key={m} className="whitespace-nowrap px-3 py-2 text-right font-medium">{monthLabel(m)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {domains.map((d) => (
            <Fragment key={d}>
              <tr className="border-t border-border bg-sky-50/60">
                <td colSpan={2 + report.months.length} className="sticky left-0 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-navy">
                  {DOMAIN_LABEL[d]}
                </td>
              </tr>
              {report.rows.filter((r) => r.domain === d).map((r) => (
                <tr key={r.key} className="border-t border-border/60">
                  <td className="sticky left-0 bg-white px-3 py-2">
                    <div className="font-medium text-navy">{r.label}</div>
                    <div className="text-xs text-muted-foreground">{r.note}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-display text-base font-bold tabular-nums text-navy">{r.total.toLocaleString("id-ID")}</td>
                  {report.months.map((m) => (
                    <td key={m} className={`px-3 py-2 text-right tabular-nums ${r.byMonth[m] ? "text-navy" : "text-muted-foreground/60"}`}>
                      {(r.byMonth[m] ?? 0).toLocaleString("id-ID")}
                    </td>
                  ))}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

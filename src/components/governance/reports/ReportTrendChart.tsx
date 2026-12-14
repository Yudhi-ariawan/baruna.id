import { CartesianGrid, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { monthLabel, type ManagementReport } from "@/lib/reports/management-report";

// Monthly trend of four headline indicators (dataviz: change over time = line chart,
// one axis, <= 4 series with legend + end labels, tooltip, table view = the table below).
// Categorical slots 1-4 of the validated reference palette (light), in fixed order.
const SERIES = [
  { key: "enrol_applied", label: "Pendaftaran masuk", color: "#257de0" },
  { key: "completion_approved", label: "Kelulusan disetujui", color: "#f47230" },
  { key: "tn_submitted", label: "Permintaan pelatihan masuk", color: "#00b894" },
  { key: "kr_approved", label: "Publikasi disetujui", color: "#f2a600" },
] as const;
const INK = "#191919", INK_2 = "#666666", GRID = "#e7e7e7", AXIS = "#c2c2c2";

export function ReportTrendChart({ report }: { report: ManagementReport }) {
  if (report.months.length < 2) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-white p-4 text-center text-xs text-muted-foreground">
        Grafik tren tampil bila periode mencakup minimal dua bulan. Angka periode ini ada di tabel di bawah.
      </p>
    );
  }
  const byKey = new Map(report.rows.map((r) => [r.key, r]));
  // With a programme filter only the Academy lines exist.
  const series = SERIES.filter((s) => byKey.has(s.key));
  const data = report.months.map((m) => ({
    month: monthLabel(m),
    ...Object.fromEntries(series.map((s) => [s.key, byKey.get(s.key)?.byMonth[m] ?? 0])),
  }));
  const last = data.length - 1;

  return (
    <figure className="rounded-xl border border-border bg-white p-4">
      <figcaption className="mb-2 text-sm font-semibold" style={{ color: INK }}>
        Tren per bulan
        <span className="ml-2 text-xs font-normal" style={{ color: INK_2 }}>jumlah kejadian, menurut bulan (WIB)</span>
      </figcaption>
      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 40, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="month" tick={{ fill: INK_2, fontSize: 12 }} axisLine={{ stroke: AXIS }} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: INK_2, fontSize: 12 }} axisLine={false} tickLine={false} width={32} />
            <Tooltip
              cursor={{ stroke: AXIS, strokeWidth: 1 }}
              contentStyle={{ borderRadius: 8, border: "1px solid rgba(11,11,11,0.10)", fontSize: 12, color: INK }}
              labelStyle={{ fontWeight: 600, color: INK }}
            />
            <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: INK_2 }} />
            {series.map((s) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2}
                dot={{ r: 4, strokeWidth: 2, stroke: "#ffffff", fill: s.color }} activeDot={{ r: 5, stroke: "#ffffff", strokeWidth: 2 }}
                isAnimationActive={false}>
                {/* Selective direct label: only the latest month's value. */}
                <LabelList dataKey={s.key} content={(p) => {
                  const { x, y, value, index } = p as { x?: number; y?: number; value?: number; index?: number };
                  if (index !== last || x === undefined || y === undefined) return null;
                  return <text x={x + 8} y={y + 4} fontSize={11} fill={INK_2}>{value}</text>;
                }} />
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

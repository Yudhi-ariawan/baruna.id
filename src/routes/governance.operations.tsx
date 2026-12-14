// Dashboard Operator (kurikulum 3.4 hari 4; Slide 22-24 dan 46, lajur Admin Console /
// Operator; CATATAN_PERBAIKAN 2ea): today's work queues, sessions without attendance, and
// participants to follow up, with a CSV export. Read only; refreshes every 30 s like the
// other console queues.
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CalendarX, ClipboardCheck, Download, RefreshCw, UserRoundSearch } from "lucide-react";
import { getOperatorDashboard } from "@/lib/governance/operator-dashboard.functions";
import { FOLLOW_UP_LABEL, OPERATOR_LATE_DAYS, REVISION_FOLLOW_UP_DAYS, operatorCsvLines, type FollowUpReason } from "@/lib/governance/operator-dashboard";
import { REMINDER_RULES } from "@/lib/notifications/learning-reminders";
import { csvTable, downloadCsv } from "@/lib/reports/management-report";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { Pager } from "@/components/governance/Pager";
import { usePagedList } from "@/lib/governance/usePagedList";

export const Route = createFileRoute("/governance/operations")({
  head: () => ({ meta: [{ title: "Dashboard Operator — Konsol Kurasi BARUNA" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: OperatorDashboardPage,
});

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
const timeFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const fmtDate = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "–");
const REASON_TONE: Record<FollowUpReason, string> = {
  remedial: "bg-red-50 text-red-700",
  not_started: "bg-amber-50 text-amber-800",
  inactive: "bg-slate-100 text-slate-700",
};

function OperatorDashboardPage() {
  const fn = useServerFn(getOperatorDashboard);
  // Every 2 minutes instead of the Konsol default of 30 seconds: this page reads all open
  // enrolments, so a tab left open all day must stay light on Supabase (CATATAN 2eb).
  const q = useQuery({ queryKey: ["governance", "operator-dashboard"], queryFn: () => fn(), staleTime: 15_000, refetchInterval: 120_000 });
  const [reason, setReason] = useState<FollowUpReason | "all">("all");
  const d = q.data;
  const followUps = (d?.followUps ?? []).filter((f) => reason === "all" || f.reason === reason);
  const paged = usePagedList(followUps, reason);

  const exportCsv = () => {
    if (d) downloadCsv(`dashboard-operator_${d.generatedAt.slice(0, 10)}.csv`, csvTable(operatorCsvLines(d, timeFmt.format(new Date(d.generatedAt)))));
  };
  const totalAction = d ? d.queues.filter((x) => x.owner !== "Peserta").reduce((s, x) => s + x.count, 0) : 0;
  const totalLate = d ? d.queues.reduce((s, x) => s + x.late, 0) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-navy">
            <ClipboardCheck className="h-6 w-6 text-marine" /> Dashboard Operator
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Pekerjaan yang menunggu hari ini, sesi yang kehadirannya belum dicatat, dan peserta yang perlu ditindaklanjuti
            (Slide 22–24 dan 46, lajur Admin Console / Operator). Angka diperbarui otomatis setiap 30 detik.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void q.refetch()} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold hover:bg-muted">
            <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Segarkan
          </button>
          <button type="button" onClick={exportCsv} disabled={!d}
            className="inline-flex items-center gap-1.5 rounded-xl bg-marine px-3 py-2 text-xs font-semibold text-white hover:bg-navy disabled:opacity-50">
            <Download className="h-3.5 w-3.5" /> Unduh CSV
          </button>
        </div>
      </div>

      {q.isLoading ? <LoadingSkeleton /> : q.isError ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{q.error instanceof Error ? q.error.message : String(q.error)}</p>
      ) : d ? (
        <>
          <p className="text-xs text-muted-foreground">
            Diperbarui {timeFmt.format(new Date(d.generatedAt))} WIB. {totalAction} pekerjaan menunggu tim
            {totalLate ? <>, <b className="text-red-700">{totalLate} di antaranya terlambat</b></> : null}.
          </p>

          {/* Work queues */}
          <section className="space-y-3">
            <h2 className="font-display text-lg font-bold text-navy">Antrean pekerjaan</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {d.queues.map((x) => (
                <Link key={x.key} to={x.to}
                  className={`group flex flex-col rounded-2xl border bg-white p-4 transition hover:border-marine ${x.late ? "border-red-200" : "border-border"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-navy">{x.label}</p>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{x.owner}</span>
                  </div>
                  <p className={`mt-2 font-display text-3xl font-bold tabular-nums ${x.count ? "text-navy" : "text-muted-foreground/60"}`}>{x.count}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    {x.oldestDays !== null ? <span>Terlama {x.oldestDays} hari</span> : <span>Tidak ada yang menunggu</span>}
                    {x.late ? (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700">
                        {x.late} lewat {x.key === "enrolmentRevisions" ? REVISION_FOLLOW_UP_DAYS : OPERATOR_LATE_DAYS} hari
                      </span>
                    ) : null}
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-marine">
                    Buka <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ))}
            </div>
          </section>

          {/* Attendance */}
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-navy">
              <CalendarX className="h-5 w-5 text-marine" /> Kehadiran belum dicatat
            </h2>
            {d.attendance.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-white p-4 text-center text-xs text-muted-foreground">
                Semua sesi dalam 30 hari terakhir sudah dicatat kehadirannya.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-white">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Program dan sesi</th>
                      <th className="px-3 py-2 text-left">Tanggal</th>
                      <th className="px-3 py-2 text-right">Tercatat</th>
                      <th className="px-3 py-2 text-right">Belum dicatat</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {d.attendance.map((s) => (
                      <tr key={s.id} className="border-t border-border/60">
                        <td className="px-3 py-2">
                          <div className="font-medium text-navy">{s.title}</div>
                          <div className="text-xs text-muted-foreground">{s.offeringTitle} · <span className="font-mono">{s.offeringCode}</span></div>
                        </td>
                        <td className="px-3 py-2 text-xs">{fmtDate(s.startsAt)} <span className="text-muted-foreground">({s.daysAgo} hari lalu)</span></td>
                        <td className="px-3 py-2 text-right tabular-nums">{s.recorded}/{s.enrolled}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-amber-700">{s.missing}</td>
                        <td className="px-3 py-2 text-right">
                          <Link to="/governance/attendance" className="text-xs font-semibold text-marine hover:underline">Catat</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Follow-ups */}
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-navy">
              <UserRoundSearch className="h-5 w-5 text-marine" /> Peserta perlu ditindaklanjuti
            </h2>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Alasan tindak lanjut">
              {(["all", "remedial", "not_started", "inactive"] as const).map((k) => {
                const n = k === "all" ? d.followUps.length : d.followUps.filter((f) => f.reason === k).length;
                return (
                  <button key={k} type="button" role="tab" aria-selected={reason === k} onClick={() => setReason(k)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${reason === k ? "border-marine bg-marine text-white" : "border-border bg-white text-navy hover:bg-muted"}`}>
                    {k === "all" ? "Semua" : FOLLOW_UP_LABEL[k]} ({n})
                  </button>
                );
              })}
            </div>
            {followUps.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-white p-4 text-center text-xs text-muted-foreground">Tidak ada peserta yang perlu ditindaklanjuti.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-white">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Peserta</th>
                      <th className="px-3 py-2 text-left">Program</th>
                      <th className="px-3 py-2 text-left">Alasan</th>
                      <th className="px-3 py-2 text-right">Sejak</th>
                      <th className="px-3 py-2 text-left">Aktivitas terakhir</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.pageItems.map((f) => (
                      <tr key={`${f.enrolmentId}-${f.reason}`} className="border-t border-border/60 align-top">
                        <td className="px-3 py-2">
                          <div className="font-medium text-navy">{f.name}</div>
                          <div className="text-xs text-muted-foreground">{f.email}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="text-navy">{f.offeringTitle}</div>
                          <div className="font-mono text-xs text-muted-foreground">{f.offeringCode}</div>
                        </td>
                        <td className="px-3 py-2">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${REASON_TONE[f.reason]}`}>{FOLLOW_UP_LABEL[f.reason]}</span>
                          {f.note ? <p className="mt-1 max-w-xs text-xs text-muted-foreground">{f.note}</p> : null}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{f.days} hari</td>
                        <td className="px-3 py-2 text-xs">{fmtDate(f.lastActivityAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pager {...paged} />
            <p className="text-xs text-muted-foreground">
              Aturan sama dengan pengingat belajar di lonceng peserta: <b>belum mulai</b> bila belum ada aktivitas {REMINDER_RULES.notStartedDays} hari
              sejak terdaftar, <b>tidak aktif</b> bila tidak ada aktivitas {REMINDER_RULES.inactiveDays} hari. Peserta yang sudah selesai, sedang
              menunggu atau sudah mendapat persetujuan kelulusan, dan kelas yang sudah ditutup tidak ditampilkan; peserta remedial selalu ditampilkan.
              Berlaku untuk Course Offering (modul mandiri dan Full Training belum termasuk).
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}

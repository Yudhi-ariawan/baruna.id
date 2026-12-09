// Konsol → Pemantauan Progres: jadwal buka-tutup kuis akhir modul terpilih (WIB).
// PB-ACA-04 "Kelola Jadwal & Materi" (Admin Console / Operator), migrasi 20261209030000.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, TimerReset, Trash2 } from "lucide-react";
import { extendModuleQuizTime, getModuleQuizSchedule, setModuleQuizSchedule } from "@/lib/admin/quiz-schedule.functions";
import { formatWib, isoToWibInput, wibInputToIso } from "@/lib/learning/quiz-session";

export function QuizSchedulePanel({ courseId }: { courseId: string }) {
  const getFn = useServerFn(getModuleQuizSchedule);
  const setFn = useServerFn(setModuleQuizSchedule);
  const qc = useQueryClient();
  const key = ["governance", "quiz-schedule", courseId];
  const query = useQuery({ queryKey: key, queryFn: () => getFn({ data: { courseId } }), staleTime: 30_000 });
  const [opens, setOpens] = useState("");
  const [closes, setCloses] = useState("");
  const [busy, setBusy] = useState(false);
  const [extra, setExtra] = useState("10");
  const extendFn = useServerFn(extendModuleQuizTime);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setOpens(isoToWibInput(query.data?.schedule?.opensAt ?? null));
    setCloses(isoToWibInput(query.data?.schedule?.closesAt ?? null));
  }, [query.data]);

  if (query.data && !query.data.isModule) return null;

  const save = async (clear: boolean) => {
    setMessage(null);
    const opensAt = clear || !opens ? null : wibInputToIso(opens);
    const closesAt = clear || !closes ? null : wibInputToIso(closes);
    if (!clear && opens && !opensAt) return setMessage({ ok: false, text: "Jam buka tidak valid." });
    if (!clear && closes && !closesAt) return setMessage({ ok: false, text: "Jam tutup tidak valid." });
    if (opensAt && closesAt && Date.parse(closesAt) <= Date.parse(opensAt)) {
      return setMessage({ ok: false, text: "Jam tutup harus sesudah jam buka." });
    }
    setBusy(true);
    try {
      const saved = await setFn({ data: { courseId, opensAt, closesAt } });
      setMessage({ ok: true, text: saved ? "Jadwal tersimpan." : "Jadwal dihapus: kuis bisa dimulai kapan saja." });
      await qc.invalidateQueries({ queryKey: key });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Jadwal gagal disimpan." });
    } finally {
      setBusy(false);
    }
  };

  // Gangguan di tengah tes: beri semua yang sedang mengerjakan tambahan waktu (migrasi 20261209040000).
  const extend = async () => {
    const m = Number(extra);
    if (!Number.isInteger(m) || m < 1 || m > 180) return setMessage({ ok: false, text: "Tambahan waktu harus 1–180 menit." });
    const closesNote = query.data?.schedule?.closesAt
      ? ` Jam tutup ikut mundur menjadi ${formatWib(new Date(Date.parse(query.data.schedule.closesAt) + m * 60_000).toISOString())}.`
      : "";
    if (!window.confirm(`Tambah ${m} menit untuk semua peserta yang sedang mengerjakan kuis ini?${closesNote}`)) return;
    setMessage(null);
    setBusy(true);
    try {
      const r = await extendFn({ data: { courseId, minutes: m, expectedClosesAt: query.data?.schedule?.closesAt ?? null } });
      setMessage({
        ok: true,
        text: `Waktu ditambah ${m} menit untuk ${r.openSessions} peserta yang sedang mengerjakan.` +
          (r.schedule?.closesAt ? ` Jam tutup sekarang ${formatWib(r.schedule.closesAt)}.` : "") +
          " Layar peserta menyesuaikan dalam ±30 detik.",
      });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Waktu gagal ditambah." });
    } finally {
      setBusy(false);
      await qc.invalidateQueries({ queryKey: key });
    }
  };

  const current = query.data?.schedule;
  const input = "rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs";
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-soft">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarClock className="h-4 w-4 text-marine" />
        <p className="text-xs font-bold text-navy">Jadwal kuis akhir (WIB)</p>
        <p className="text-[11px] text-muted-foreground">
          {current
            ? `Berlaku: ${current.opensAt ? `buka ${formatWib(current.opensAt)}` : "buka kapan saja"} · ${current.closesAt ? `tutup ${formatWib(current.closesAt)}` : "tanpa jam tutup"}`
            : "Belum ada jadwal: peserta yang disetujui bisa memulai kapan saja."}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[11px] font-semibold text-muted-foreground">
          Jam buka
          <input type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} className={`mt-1 block ${input}`} />
        </label>
        <label className="text-[11px] font-semibold text-muted-foreground">
          Jam tutup
          <input type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} className={`mt-1 block ${input}`} />
        </label>
        <button onClick={() => void save(false)} disabled={busy || query.isLoading}
          className="rounded-xl bg-navy px-4 py-2 text-xs font-bold text-white hover:bg-navy/90 disabled:opacity-60">
          {busy ? "Menyimpan…" : "Simpan jadwal"}
        </button>
        {current && (
          <button onClick={() => void save(true)} disabled={busy}
            className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted disabled:opacity-60">
            <Trash2 className="h-3.5 w-3.5" /> Hapus jadwal
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5">
        <label className="text-[11px] font-semibold text-amber-900">
          Tambah waktu (menit)
          <input type="number" min={1} max={180} value={extra} onChange={(e) => setExtra(e.target.value)} className={`mt-1 block w-24 ${input}`} />
        </label>
        <button onClick={() => void extend()} disabled={busy || query.isLoading}
          className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60">
          <TimerReset className="h-3.5 w-3.5" /> Tambah waktu semua peserta
        </button>
        <p className="min-w-[14rem] flex-1 text-[11px] leading-relaxed text-amber-900">
          Untuk gangguan di tengah tes (internet, listrik, server). Semua yang sedang mengerjakan mendapat tambahan waktu yang sama,
          dan jam tutup ikut mundur.
        </p>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Jam diisi dalam WIB. Sebelum jam buka, peserta melihat hitung mundur dan belum bisa memulai. Di jam tutup, semua kuis yang
        masih dikerjakan berakhir bersamaan dan jawaban terkirim otomatis; peserta yang mulai terlambat hanya mendapat sisa waktu.
        Memundurkan jam tutup juga berlaku untuk peserta yang sudah mulai (batas waktu pribadi dari trainer tetap berlaku; untuk
        menambah keduanya, pakai Tambah waktu).
      </p>
      {query.isError && <p className="text-xs text-destructive">{query.error instanceof Error ? query.error.message : "Jadwal gagal dimuat."}</p>}
      {message && <p className={`text-xs ${message.ok ? "text-emerald-700" : "text-destructive"}`}>{message.text}</p>}
    </div>
  );
}

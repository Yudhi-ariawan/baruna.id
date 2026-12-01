"""Builds dokumen/UAT/LEMBAR_UAT.xlsx from the scenario tables in dokumen/UAT/SKENARIO_UAT.md
(Feature Gap Matrix A16, CATATAN_PERBAIKAN 2ct). The markdown is the only source of the
scenarios, so the sheet is rebuilt after every change:

    python scripts/uat/build_uat_workbook.py

Sheets: Petunjuk (how to fill, example rows), Skenario (one row per scenario, yellow
columns filled by testers), Cacat (defect record), Rekap (formulas only).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "dokumen" / "UAT" / "SKENARIO_UAT.md"
TARGET = ROOT / "dokumen" / "UAT" / "LEMBAR_UAT.xlsx"

FONT = "Arial"
HEAD_FILL = PatternFill("solid", fgColor="1F3A5F")
INPUT_FILL = PatternFill("solid", fgColor="FFF2CC")  # yellow: testers fill these
GROUP_FILL = PatternFill("solid", fgColor="DCE9F5")
THIN = Side(style="thin", color="C9CED6")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")

RESULTS = ["Lulus", "Gagal", "Terhambat"]
PRIORITIES = ["Kritis", "Tinggi", "Sedang"]
SEVERITIES = ["Kritis", "Tinggi", "Sedang", "Rendah"]
STATUSES = ["Baru", "Diperbaiki", "Diverifikasi", "Ditolak"]
DEFECT_ROWS = 200


def parse_scenarios(text: str) -> list[dict]:
    rows, group = [], ""
    for line in text.splitlines():
        heading = re.match(r"^## ([A-G])\. (.+)$", line)
        if heading:
            group = f"{heading.group(1)}. {heading.group(2).strip()}"
            continue
        if not line.startswith("| UAT-"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) != 8:
            raise SystemExit(f"Baris skenario harus 8 kolom: {line[:60]}…")
        sid, role, prio, title, pre, steps, expected, slide = cells
        if prio not in PRIORITIES:
            raise SystemExit(f"{sid}: prioritas '{prio}' tidak dikenal")
        plain = lambda s: re.sub(r"\*\*(.+?)\*\*", r"\1", s)  # noqa: E731
        rows.append({
            "id": sid, "group": group, "role": role, "priority": prio, "title": title,
            "pre": plain(pre), "steps": re.sub(r" (?=\d+\) )", "\n", plain(steps)),
            "expected": plain(expected), "slide": slide,
        })
    ids = [r["id"] for r in rows]
    if len(ids) != len(set(ids)):
        raise SystemExit("ID skenario ganda")
    return rows


def header(ws, titles: list[str], widths: list[int], inputs: set[int] = frozenset()):
    for i, (t, w) in enumerate(zip(titles, widths), start=1):
        c = ws.cell(row=1, column=i, value=t)
        c.font = Font(name=FONT, bold=True, color="FFFFFF")
        c.fill = HEAD_FILL if i not in inputs else PatternFill("solid", fgColor="B8860B")
        c.alignment = Alignment(wrap_text=True, vertical="center")
        c.border = BOX
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.row_dimensions[1].height = 32
    ws.freeze_panes = "B2"


def build(scenarios: list[dict]) -> Workbook:
    wb = Workbook()
    n = len(scenarios)
    last = n + 1

    # ------------------------------------------------------------- Skenario
    sk = wb.active
    sk.title = "Skenario"
    cols = ["ID", "Kelompok", "Peran", "Prioritas", "Skenario", "Prasyarat", "Langkah", "Hasil yang diharapkan", "Slide",
            "Hasil", "Penguji", "Tanggal uji", "Catatan penguji", "ID Cacat"]
    header(sk, cols, [11, 18, 18, 10, 28, 30, 48, 42, 8, 12, 16, 13, 32, 12], inputs={10, 11, 12, 13, 14})
    for r, s in enumerate(scenarios, start=2):
        values = [s["id"], s["group"], s["role"], s["priority"], s["title"], s["pre"], s["steps"], s["expected"], s["slide"]]
        for c, v in enumerate(values, start=1):
            cell = sk.cell(row=r, column=c, value=v)
            cell.font = Font(name=FONT, size=10, bold=(c == 1))
            cell.alignment = WRAP
            cell.border = BOX
        for c in range(10, 15):
            cell = sk.cell(row=r, column=c)
            cell.fill = INPUT_FILL
            cell.font = Font(name=FONT, size=10)
            cell.alignment = WRAP
            cell.border = BOX
        sk.cell(row=r, column=12).number_format = "dd/mm/yyyy"
    dv = DataValidation(type="list", formula1=f'"{",".join(RESULTS)}"', allow_blank=True,
                        error="Pilih Lulus, Gagal, atau Terhambat", errorTitle="Hasil tidak dikenal")
    sk.add_data_validation(dv)
    dv.add(f"J2:J{last}")
    dvd = DataValidation(type="date", operator="greaterThan", formula1="DATE(2026,1,1)", allow_blank=True,
                         error="Isi tanggal, misalnya 05/02/2027")
    sk.add_data_validation(dvd)
    dvd.add(f"L2:L{last}")
    sk.auto_filter.ref = f"A1:N{last}"

    # ---------------------------------------------------------------- Cacat
    ca = wb.create_sheet("Cacat")
    ccols = ["ID Cacat", "ID Skenario", "Tanggal ditemukan", "Pelapor", "Tingkat", "Judul singkat", "Yang terjadi",
             "Langkah mengulangi", "Bukti (nama file tangkapan layar)", "Status", "Catatan perbaikan (commit / CATATAN)", "Tanggal uji ulang"]
    header(ca, ccols, [11, 12, 13, 16, 10, 28, 40, 40, 24, 13, 34, 13], inputs=set(range(1, 13)))
    for r in range(2, DEFECT_ROWS + 2):
        for c in range(1, 13):
            cell = ca.cell(row=r, column=c)
            cell.fill = INPUT_FILL
            cell.font = Font(name=FONT, size=10)
            cell.alignment = WRAP
            cell.border = BOX
        ca.cell(row=r, column=3).number_format = "dd/mm/yyyy"
        ca.cell(row=r, column=12).number_format = "dd/mm/yyyy"
    end = DEFECT_ROWS + 1
    for col, values, msg in (("E", SEVERITIES, "Pilih tingkat cacat"), ("J", STATUSES, "Pilih status cacat")):
        v = DataValidation(type="list", formula1=f'"{",".join(values)}"', allow_blank=True, error=msg)
        ca.add_data_validation(v)
        v.add(f"{col}2:{col}{end}")
    vs = DataValidation(type="list", formula1=f"=Skenario!$A$2:$A${last}", allow_blank=True, error="ID skenario tidak ada di sheet Skenario")
    ca.add_data_validation(vs)
    vs.add(f"B2:B{end}")
    ca.auto_filter.ref = f"A1:L{end}"

    # ---------------------------------------------------------------- Rekap
    rk = wb.create_sheet("Rekap")
    rk.column_dimensions["A"].width = 34
    for col in "BCDEFG":
        rk.column_dimensions[col].width = 13
    bold = Font(name=FONT, bold=True)
    norm = Font(name=FONT)

    def put(cell: str, value, font=norm, fmt: str | None = None, fill=None):
        c = rk[cell]
        c.value = value
        c.font = font
        c.border = BOX
        if fmt:
            c.number_format = fmt
        if fill:
            c.fill = fill

    rk["A1"].value = "Rekap UAT BARUNA (dihitung otomatis dari sheet Skenario dan Cacat; jangan diisi manual)"
    rk["A1"].font = Font(name=FONT, bold=True, size=12)
    P, R = f"Skenario!$D$2:$D${last}", f"Skenario!$J$2:$J${last}"
    for i, t in enumerate(["Prioritas", "Jumlah", "Lulus", "Gagal", "Terhambat", "Belum diuji", "% Lulus"]):
        put(f"{get_column_letter(i + 1)}3", t, bold, fill=GROUP_FILL)
    for i, p in enumerate(PRIORITIES + ["Total"]):
        r = 4 + i
        put(f"A{r}", p, bold if p == "Total" else norm)
        if p == "Total":
            for col in "BCDEF":
                put(f"{col}{r}", f"=SUM({col}4:{col}{r - 1})", bold)
        else:
            put(f"B{r}", f'=COUNTIF({P},"{p}")')
            for col, res in zip("CDE", RESULTS):
                put(f"{col}{r}", f'=COUNTIFS({P},"{p}",{R},"{res}")')
            put(f"F{r}", f"=B{r}-C{r}-D{r}-E{r}")
        put(f"G{r}", f'=IF(B{r}=0,"-",C{r}/B{r})', bold if p == "Total" else norm, fmt="0%")

    S, St = f"Cacat!$E$2:$E${end}", f"Cacat!$J$2:$J${end}"
    for i, t in enumerate(["Tingkat cacat", "Tercatat", "Masih terbuka", "Diverifikasi", "Ditolak"]):
        put(f"{get_column_letter(i + 1)}10", t, bold, fill=GROUP_FILL)
    for i, s in enumerate(SEVERITIES):
        r = 11 + i
        put(f"A{r}", s)
        put(f"B{r}", f'=COUNTIF({S},"{s}")')
        put(f"C{r}", f'=COUNTIFS({S},"{s}",{St},"Baru")+COUNTIFS({S},"{s}",{St},"Diperbaiki")')
        put(f"D{r}", f'=COUNTIFS({S},"{s}",{St},"Diverifikasi")')
        put(f"E{r}", f'=COUNTIFS({S},"{s}",{St},"Ditolak")')
    put("A15", "Cacat tanpa tingkat atau status", norm)
    put("B15", f'=COUNTIF(Cacat!$A$2:$A${end},"<>")-SUM(B11:B14)')
    put("C15", f'=COUNTIF(Cacat!$A$2:$A${end},"<>")-COUNTIF({St},"<>")')

    put("A18", "Syarat lulus (usulan, ditetapkan mentor)", bold, fill=GROUP_FILL)
    put("B18", "Status", bold, fill=GROUP_FILL)
    put("A19", "Ambang skenario Tinggi yang lulus")
    put("B19", 0.9, fmt="0%", fill=INPUT_FILL)
    rk["C19"].value = "Asumsi: usulan RENCANA_UAT.md bagian 4; ubah bila mentor menetapkan lain"
    rk["C19"].font = Font(name=FONT, italic=True, size=9, color="666666")
    put("A20", "Semua skenario Kritis lulus")
    put("B20", '=IF(AND(B4>0,C4=B4),"Terpenuhi","Belum")')
    put("A21", "Skenario Tinggi lulus ≥ ambang")
    put("B21", '=IF(B5=0,"Terpenuhi",IF(C5/B5>=B19,"Terpenuhi","Belum"))')
    put("A22", "Tidak ada cacat Kritis/Tinggi terbuka")
    put("B22", '=IF(C11+C12=0,"Terpenuhi","Belum")')
    put("A23", "Semua cacat punya tingkat dan status")
    put("B23", '=IF(AND(B15=0,C15=0),"Terpenuhi","Belum")')
    put("A25", "KESIMPULAN", bold)
    put("B25", '=IF(AND(B20="Terpenuhi",B21="Terpenuhi",B22="Terpenuhi",B23="Terpenuhi"),"MEMENUHI SYARAT LULUS","BELUM MEMENUHI SYARAT")', bold)
    rk.merge_cells("B25:E25")

    put("A28", "Per kelompok", bold, fill=GROUP_FILL)
    for i, t in enumerate(["Jumlah", "Lulus", "Gagal", "Terhambat"]):
        put(f"{get_column_letter(i + 2)}28", t, bold, fill=GROUP_FILL)
    G = f"Skenario!$B$2:$B${last}"
    for i, g in enumerate(dict.fromkeys(s["group"] for s in scenarios)):
        r = 29 + i
        put(f"A{r}", g)
        put(f"B{r}", f'=COUNTIF({G},"{g}")')
        for col, res in zip("CDE", RESULTS):
            put(f"{col}{r}", f'=COUNTIFS({G},"{g}",{R},"{res}")')

    # ------------------------------------------------------------- Petunjuk
    pt = wb.create_sheet("Petunjuk", 0)
    pt.column_dimensions["A"].width = 26
    pt.column_dimensions["B"].width = 100
    lines = [
        ("Lembar UAT BARUNA", None),
        ("Sumber", "dokumen/UAT/SKENARIO_UAT.md (jangan mengubah skenario di sini; ubah dokumennya lalu buat ulang lembar ini)"),
        ("Rencana dan aturan", "dokumen/UAT/RENCANA_UAT.md: syarat mulai, syarat lulus, tingkat cacat, template Berita Acara"),
        ("Yang diisi penguji", "Hanya sel berwarna KUNING: sheet Skenario kolom Hasil s.d. ID Cacat, dan seluruh sheet Cacat. Sheet Rekap terhitung otomatis."),
        ("Hasil", "Lulus = sesuai 'Hasil yang diharapkan'. Gagal = tidak sesuai (wajib dicatat di sheet Cacat). Terhambat = tidak bisa dijalankan (prasyarat belum ada, akun bermasalah)."),
        ("Tingkat cacat", "Kritis = alur inti tidak bisa diselesaikan / data salah atau bocor. Tinggi = bisa selesai dengan jalan memutar / hasil keliru. Sedang = mengganggu tapi tidak salah. Rendah = kosmetik."),
        ("Status cacat", "Baru (dicatat penguji) → Diperbaiki (diisi pengembang, dengan catatan perbaikan) → Diverifikasi (penguji menguji ulang dan sesuai). Ditolak = bukan cacat (disepakati bersama)."),
        ("Nomor cacat", "CACAT-001, CACAT-002, dst. Tulis nomornya juga di kolom 'ID Cacat' pada skenario yang gagal."),
        ("Tangkapan layar", "Simpan di folder bersama dengan nama nomor cacat, misalnya CACAT-001.png, lalu tulis nama filenya di kolom Bukti."),
        ("", None),
        ("Contoh isian sheet Skenario", None),
        ("ID / Hasil / Penguji", "UAT-B02 / Gagal / Rina (Peserta)"),
        ("Tanggal uji / Catatan / ID Cacat", "05/02/2027 / PDF 8 MB ditolak padahal batasnya 10 MB / CACAT-001"),
        ("Contoh isian sheet Cacat", None),
        ("ID / Skenario / Tingkat", "CACAT-001 / UAT-B02 / Tinggi"),
        ("Judul / Yang terjadi", "Dokumen 8 MB ditolak / Muncul pesan 'Berkas terlalu besar' untuk PDF 8 MB"),
        ("Langkah mengulangi", "1) Masuk sebagai peserta. 2) Daftar program Uji Dokumen. 3) Unggah PDF 8 MB."),
        ("Status / Catatan perbaikan", "Diperbaiki / commit abc1234, CATATAN_PERBAIKAN 2xx: batas dibaca dari MB, bukan MiB"),
    ]
    for r, (a, b) in enumerate(lines, start=1):
        ca_ = pt.cell(row=r, column=1, value=a)
        cb = pt.cell(row=r, column=2, value=b)
        heading = b is None and a
        ca_.font = Font(name=FONT, bold=True, size=14 if r == 1 else 10)
        cb.font = Font(name=FONT, size=10)
        cb.alignment = Alignment(wrap_text=True, vertical="top")
        ca_.alignment = Alignment(wrap_text=True, vertical="top")
        if heading and r > 1:
            ca_.fill = GROUP_FILL
            pt.cell(row=r, column=2).fill = GROUP_FILL
    pt["A20"].value = f"Jumlah skenario: {n}"
    pt["A20"].font = Font(name=FONT, italic=True, size=9)

    wb.calculation.fullCalcOnLoad = True  # Excel computes the Rekap formulas when the file opens
    return wb


def main() -> None:
    scenarios = parse_scenarios(SOURCE.read_text(encoding="utf-8"))
    wb = build(scenarios)
    wb.save(TARGET)
    by = {p: sum(1 for s in scenarios if s["priority"] == p) for p in PRIORITIES}
    print(f"{TARGET.relative_to(ROOT)}: {len(scenarios)} skenario {by}")


if __name__ == "__main__":
    sys.exit(main())

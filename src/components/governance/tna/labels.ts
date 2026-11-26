import type { TnaPriority, TnaProgramBrief, TnaRecommendation, TnaStatus } from "@/lib/governance/tna.functions";

export const TNA_STATUS_LABEL: Record<TnaStatus, string> = {
  draft: "Draf",
  submitted: "Menunggu persetujuan",
  returned: "Dikembalikan ke penyusun",
  approved: "Disetujui",
  withdrawn: "Ditarik",
};

export const TNA_STATUS_STYLE: Record<TnaStatus, string> = {
  draft: "bg-muted text-foreground/70",
  submitted: "bg-badge-workshop/15 text-badge-workshop",
  returned: "bg-destructive/15 text-destructive",
  approved: "bg-marine/15 text-marine",
  withdrawn: "bg-muted text-foreground/60",
};

export const RECOMMENDATION_LABEL: Record<TnaRecommendation, string> = {
  existing_offering: "Arahkan ke Course Offering yang sudah ada",
  new_master_course: "Buat program baru (draf Master Course)",
  close: "Tidak layak ditindaklanjuti (permintaan ditutup)",
};

export const RECOMMENDATION_SHORT: Record<TnaRecommendation, string> = {
  existing_offering: "Program yang ada",
  new_master_course: "Program baru",
  close: "Tidak layak",
};

export const PRIORITY_LABEL: Record<TnaPriority, string> = { high: "Tinggi", medium: "Sedang", low: "Rendah" };

/** Request a Training status, as the console shows it next to a request in a TNA. */
export const REQUEST_STATUS_LABEL: Record<string, string> = {
  pending: "Menunggu cek kelengkapan / reviewer",
  under_review: "Sedang direview",
  decision_pending: "Review substansi selesai",
  approved: "Disetujui",
  rejected: "Ditutup",
  withdrawn: "Ditarik pemohon",
  archived: "Diarsipkan",
};

export const PROGRAM_STAGE_LABEL: Record<TnaProgramBrief["stage"], string> = {
  preparing: "Draf sedang disusun di Program Academy",
  in_review: "Draf diajukan, menunggu persetujuan Master Course",
  approved: "Master Course disetujui",
  stopped: "Draf ditolak atau ditarik",
};

export const tnaField = "mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-marine/30 disabled:bg-muted/40";

// Unit test: refresh otomatis selama menunggu keputusan (CATATAN 2dv).
// src/lib/live/refresh-while-waiting.ts dan aturan "sedang menunggu" tiap alur.
// Run: npm run test:live-refresh
import { refreshWhileWaiting, WAITING_REFRESH_MS } from "../src/lib/live/refresh-while-waiting.ts";
import { waitingOnBilling } from "../src/lib/academy/billing.ts";
import { isExpertApplicationWaiting } from "../src/lib/experts/application.types.ts";
import { WAITING_ON_TEAM_SERVICE_STATUSES } from "../src/lib/experts/portal-services.types.ts";
import { hasWaitingContribution } from "../src/lib/knowledge-hub/contribution-waiting.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const interval = (opts, data) => opts.refetchInterval({ state: { data } });

// ---- the helper
const cert = refreshWhileWaiting((c) => c.status === "pending_review");
check(WAITING_REFRESH_MS === 15_000, "selang cek ulang 15 detik");
check(cert.refetchOnWindowFocus === true, "cek ulang juga saat jendela kembali difokuskan");
check(interval(cert, { status: "pending_review" }) === 15_000, "sertifikat menunggu persetujuan: cek ulang tiap 15 detik");
check(interval(cert, { status: "approved" }) === false, "sertifikat terbit: berhenti mengecek");
check(interval(cert, { status: "data_fix" }) === false, "menunggu perbaikan oleh peserta sendiri: tidak mengecek");
check(interval(cert, undefined) === false, "data belum dimuat: tidak mengecek");
const broken = refreshWhileWaiting(() => { throw new Error("bentuk data lain"); });
check(interval(broken, { x: 1 }) === false, "aturan yang galat tidak membuat halaman mengecek terus");

// ---- payments
const bill = (status) => ({ status });
check(waitingOnBilling([bill("paid")]), "bukti bayar sedang diverifikasi: menunggu");
check(!waitingOnBilling([bill("verified")]) && !waitingOnBilling([bill("pending")]) && !waitingOnBilling([bill("rejected")]), "lunas / belum bayar / ditolak: tidak menunggu staf");
check(waitingOnBilling([], true) && !waitingOnBilling([], false), "tagihan belum terbit: menunggu hanya bila kursus memang berbayar");
check(waitingOnBilling([bill("cancelled")], true), "tagihan dibatalkan dan belum ada pengganti: menunggu");

// ---- expert / trainer applications and trainer modules
check(isExpertApplicationWaiting({ draftStatus: "submitted", reviewStatus: null }), "lamaran terkirim, belum ditinjau: menunggu");
check(["pending", "under_review", "decision_pending"].every((r) => isExpertApplicationWaiting({ draftStatus: "submitted", reviewStatus: r })), "pending / under_review / decision_pending: menunggu");
check(!["approved", "rejected", "revision_requested"].some((r) => isExpertApplicationWaiting({ draftStatus: "submitted", reviewStatus: r })), "disetujui / ditolak / minta perbaikan: tidak menunggu");
check(!isExpertApplicationWaiting({ draftStatus: "draft", reviewStatus: null }), "draf yang belum dikirim: tidak menunggu");

// ---- expert service requests
check(["submitted", "under_review", "expert_matching", "assignment_review", "expert_contacted"].every((s) => WAITING_ON_TEAM_SERVICE_STATUSES.has(s)), "permintaan layanan yang dipegang tim/expert: menunggu");
check(!["information_requested", "confirmed", "scheduled", "completed", "declined", "cancelled", "draft"].some((s) => WAITING_ON_TEAM_SERVICE_STATUSES.has(s)), "giliran pemohon atau sudah selesai: tidak menunggu");

// ---- Knowledge Hub contributions
check(hasWaitingContribution([{ status: "published" }, { status: "under_review" }]), "ada kiriman Knowledge Hub yang sedang dikurasi: menunggu");
check(hasWaitingContribution([{ status: "approved" }]), "disetujui tetapi belum terbit: menunggu");
check(!hasWaitingContribution([{ status: "published" }, { status: "draft" }, { status: "revision_requested" }, { status: "rejected" }]), "terbit / draf / minta perbaikan / ditolak: tidak menunggu");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

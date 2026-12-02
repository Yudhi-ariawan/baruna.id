// ============================================================================
// Video interaktif modul — pemeriksaan server untuk kuis akhir (server only).
// ============================================================================

/**
 * Untuk gradePublishedModuleQuiz: kuis akhir modul bervideo interaktif baru boleh
 * dinilai setelah videonya selesai. Sebelum migrasi dijalankan, tidak menghalangi.
 */
export async function assertVideoDoneBeforeQuiz(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  userId: string,
  moduleId: string,
): Promise<void> {
  const { data, error } = await supabaseAdmin.rpc("module_video_quiz_ready", { _uid: userId, _module_id: moduleId });
  if (error) {
    if (/Could not find the function|schema cache/.test(String(error.message))) return;
    throw new Error(`Gagal memeriksa video modul: ${error.message}`);
  }
  if (data !== true) {
    throw new Error("Tonton video pembelajaran sampai selesai (termasuk kuis sela) sebelum mengerjakan kuis akhir.");
  }
}

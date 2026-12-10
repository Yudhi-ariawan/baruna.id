// Live test (migrasi 20261202010000): aturan video interaktif di database.
// Membuat dua modul sementara + peserta sementara, memanggil fungsi database seperti
// server function memanggilnya (service role + id peserta), lalu menghapus semuanya.
// Waktu berlalu disimulasikan dengan memundurkan last_seen_at.
// Run: npm run test:interactive-video-live
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const stamp = Date.now(), PASSWORD = `Tdd-${Math.random().toString(36).slice(2)}-Aa1!`;
const users = [], modules = [];
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

async function persona(label) {
  const email = `tdd-video-${label}-${stamp}@example.test`;
  const { data: u, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true,
    user_metadata: { display_name: `TDD ${label}`, organization: "KKP", job_title: "Staf", phone: "+6281234567890" } });
  if (error) throw new Error(error.message);
  users.push(u.user.id);
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error: se } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (se) throw new Error(se.message);
  return { id: u.user.id, c };
}
async function moduleWith(author, videoPath, onWrong, duration, checkpoints) {
  const { data, error } = await svc.from("module_registry").insert({
    source_type: "external_submission", created_by: author.id, original_contributor_id: author.id,
    title: `TDD Video Interaktif ${stamp}`, summary: "uji", estimated_learning_hours: 1, language: "English",
    verification_status: "governance_verified", visibility: "public", current_status: "published",
    publication_date: new Date().toISOString(),
    metadata: {
      attached_resources: [{ type: "Learning video (optional but strongly encouraged)", path: videoPath, bucket: "module-attachments" }],
      video_interactive: { video_path: videoPath, duration_seconds: duration, on_wrong: onWrong, subtitles: [] },
      video_checkpoints: checkpoints,
    },
  }).select("id, metadata").single();
  if (error) throw new Error(`module_registry: ${error.message}`);
  modules.push(data.id);
  return data;
}
async function approve(p, moduleId) {
  const { error } = await svc.from("course_enrollment_applications").insert({ user_id: p.id, course_id: moduleId, course_title: "TDD Video", status: "approved" });
  if (error) throw new Error(`course_enrollment_applications: ${error.message}`);
}
const rpc = async (fn, args) => {
  const { data, error } = await svc.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};
const rpcErr = async (fn, args) => {
  const { error } = await svc.rpc(fn, args);
  return error?.message ?? "";
};
async function ageSeconds(p, moduleId, seconds) {
  const { error } = await svc.from("module_video_progress")
    .update({ last_seen_at: new Date(Date.now() - seconds * 1000).toISOString() })
    .eq("user_id", p.id).eq("module_id", moduleId);
  if (error) throw new Error(`age: ${error.message}`);
}
const session = (p, m) => rpc("module_video_session", { _uid: p.id, _module_id: m });
const beat = (p, m, key, pos) => rpc("module_video_heartbeat", { _uid: p.id, _module_id: m, _video_key: key, _position: pos });
const question = (p, m, key, cp) => rpc("module_video_question", { _uid: p.id, _module_id: m, _video_key: key, _checkpoint_id: cp });
const answer = (p, m, key, cp, attempt, choices) =>
  rpc("module_video_answer", { _uid: p.id, _module_id: m, _video_key: key, _checkpoint_id: cp, _attempt: attempt, _choices: choices });
// Jawaban benar per teks soal (soal dan pilihan tampil teracak).
const RIGHT = { "What is a ship?": "Vessel", "Back of a ship?": "Stern", "Front of a ship?": "Bow", "Daily rise of sea level?": "Tide" };
const rightChoices = (qq) => qq.questions.map((x) => x.options.indexOf(RIGHT[x.question]));
const firstWrong = (qq) => qq.questions.map((x, i) => (i === 0 ? x.options.findIndex((o) => o !== RIGHT[x.question]) : x.options.indexOf(RIGHT[x.question])));

const OPTS1 = ["Vessel", "Harbour", "Net", "Crew"];
const OPTS2 = ["Bow", "Stern", "Port", "Starboard"];
const OPTSB = ["Tide", "Wave", "Current", "Swell"];

try {
  const author = await persona("author");
  const learner = await persona("learner");
  const learner2 = await persona("learner2");
  const outsider = await persona("outsider");
  const pathA = `users/${author.id}/modules/tdd/${stamp}-a.mp4`;
  const pathB = `users/${author.id}/modules/tdd/${stamp}-b.mp4`;

  console.log("Bucket dan kunci jawaban");
  const { data: bucket } = await svc.storage.getBucket("module-attachments");
  check(bucket?.file_size_limit === 52428800, `batas bucket module-attachments 50 MB (${bucket?.file_size_limit})`);
  check(bucket?.allowed_mime_types?.includes("text/vtt") && bucket?.allowed_mime_types?.includes("video/mp4"), "bucket menerima text/vtt dan tetap menerima video/mp4");

  const A = await moduleWith(author, pathA, "rewind", 120, [
    // Bentuk baru: 2 soal di satu titik.
    { id: "cp1", at: 30, questions: [
      { id: "a1", question: "What is a ship?", options: OPTS1, correctAnswer: 0 },
      { id: "a2", question: "Back of a ship?", options: ["Bow", "Stern", "Deck", "Hull"], correctAnswer: 1 },
    ] },
    // Bentuk lama (2 Des): satu soal langsung di titik, tetap harus berjalan.
    { id: "cp2", at: 90, question: "Front of a ship?", options: OPTS2, correctAnswer: 0 },
  ]);
  const B = await moduleWith(author, pathB, "retry", 300, [
    { id: "cpB", at: 200, questions: [{ id: "b1", question: "Daily rise of sea level?", options: OPTSB, correctAnswer: 0 }] },
  ]);
  const stored = A.metadata.video_checkpoints;
  check(stored.length === 2 && stored.every((c) => !("correctAnswer" in c)) && stored[0].questions.every((x) => !("correctAnswer" in x)), "kunci jawaban dibuang dari module_registry.metadata (bentuk baru dan lama)");
  const { data: keyRow } = await svc.from("module_video_answer_keys").select("checkpoints").eq("module_id", A.id).single();
  const keyOf = (id, qi) => keyRow?.checkpoints?.find((k) => k.id === id && Number(k.q ?? 0) === qi)?.correctAnswer;
  check(keyRow?.checkpoints?.length === 3 && keyOf("cp1", 0) === 0 && keyOf("cp1", 1) === 1 && keyOf("cp2", 0) === 0, "kunci jawaban tersimpan per soal di module_video_answer_keys (3 soal)");
  const pub = await rpc("_kr_module_public_metadata", { _m: { title: "x", video_checkpoints: [1], video_interactive: {} } });
  check(!("video_checkpoints" in pub) && !("video_interactive" in pub) && pub.title === "x", "salinan Knowledge Hub tidak membawa rancangan video");

  await approve(learner, A.id); await approve(learner, B.id); await approve(learner2, A.id); await approve(learner2, B.id);

  console.log("Hak akses");
  check(/module_access_denied/.test(await rpcErr("module_video_session", { _uid: outsider.id, _module_id: A.id })), "bukan peserta ditolak");
  const s0 = await session(learner, A.id);
  check(s0.enabled === true && s0.videoKey === pathA && s0.duration === 120 && s0.furthest === 0, "peserta disetujui membuka sesi (durasi 120, posisi 0)");
  check(s0.checkpoints.length === 2 && s0.checkpoints.every((c) => !("question" in c) && !("questions" in c) && !("correct" in c)), "keadaan sesi tanpa soal dan tanpa kunci");
  check(s0.checkpoints[0].questionCount === 2 && s0.checkpoints[1].questionCount === 1, "keadaan sesi memuat jumlah soal per titik (penanda di video: 2 dan 1)");

  console.log("Tidak bisa dipercepat / dilompati");
  let st = await beat(learner, A.id, pathA, 100);
  check(st.furthest <= 5, `melompat ke 100 detik langsung: diakui hanya ${st.furthest} detik`);
  await ageSeconds(learner, A.id, 40);
  st = await beat(learner, A.id, pathA, 45);
  check(st.furthest === 30, `40 detik kemudian di posisi 45: berhenti di titik kuis 30 (${st.furthest})`);
  check(/video_changed/.test(await rpcErr("module_video_heartbeat", { _uid: learner.id, _module_id: A.id, _video_key: "users/x/lain.mp4", _position: 10 })), "kunci video lama ditolak (video_changed)");

  console.log("Kuis sela");
  check(/checkpoint_not_reached/.test(await rpcErr("module_video_question", { _uid: learner.id, _module_id: A.id, _video_key: pathA, _checkpoint_id: "cp2" })), "soal titik 2 belum boleh dilihat");
  let q = await question(learner, A.id, pathA, "cp1");
  check(q.attempt === 0 && q.questions.length === 2 && q.questions.every((x) => x.options.length === 4 && !("correct" in x)) && [...q.questions.find((x) => x.question === "What is a ship?").options].sort().join() === [...OPTS1].sort().join(), "titik 1: 2 soal tanpa kunci, pilihan lengkap");
  const q2 = await question(learner, A.id, pathA, "cp1");
  check(JSON.stringify(q2.questions) === JSON.stringify(q.questions), "urutan soal dan pilihan tetap selama percobaan sama");
  check(/invalid_choice/.test(await rpcErr("module_video_answer", { _uid: learner.id, _module_id: A.id, _video_key: pathA, _checkpoint_id: "cp1", _attempt: 0, _choices: [0] })), "jawaban harus untuk semua soal di titik itu");
  let r = await answer(learner, A.id, pathA, "cp1", 0, firstWrong(q));
  check(r.wrongCount === 1 && r.total === 2, "satu dari dua soal salah: dilaporkan 1 dari 2 salah");
  check(r.correct === false && r.rewindTo === 0 && r.state.furthest === 0, "jawaban salah (aturan mundur): kembali ke 0");
  check(/checkpoint_not_reached|stale_question/.test(await rpcErr("module_video_answer", { _uid: learner.id, _module_id: A.id, _video_key: pathA, _checkpoint_id: "cp1", _attempt: 0, _choices: [0, 0] })), "setelah mundur, jawaban ulang ditolak sampai menonton lagi");
  check(/checkpoint_not_reached/.test(await rpcErr("module_video_question", { _uid: learner.id, _module_id: A.id, _video_key: pathA, _checkpoint_id: "cp1" })), "setelah mundur, soal belum boleh dilihat lagi");
  await ageSeconds(learner, A.id, 35);
  await beat(learner, A.id, pathA, 30);
  q = await question(learner, A.id, pathA, "cp1");
  check(q.attempt === 1, "setelah menonton ulang: percobaan ke-2");
  r = await answer(learner, A.id, pathA, "cp1", 1, rightChoices(q));
  check(r.correct === true && r.state.checkpoints.find((c) => c.id === "cp1").passed, "jawaban benar: titik 1 lulus");
  r = await answer(learner, A.id, pathA, "cp1", 1, [3, 3]);
  check(r.correct === true && r.alreadyPassed === true, "titik yang sudah lulus tidak ditanyakan lagi");

  console.log("Progres di server (lanjut di perangkat lain)");
  await ageSeconds(learner, A.id, 30);
  st = await beat(learner, A.id, pathA, 60);
  const s1 = await session(learner, A.id);
  check(s1.furthest === 60 && s1.resumeAt === 60 && s1.checkpoints.find((c) => c.id === "cp1").passed, "sesi baru: lanjut dari 60 detik, titik 1 tetap lulus");
  await ageSeconds(learner, A.id, 100);
  st = await beat(learner, A.id, pathA, 120);
  check(st.furthest === 90 && st.completed === false, "berhenti di titik 2, belum selesai");
  q = await question(learner, A.id, pathA, "cp2");
  r = await answer(learner, A.id, pathA, "cp2", 0, rightChoices(q));
  check(r.correct && r.state.completed === false, "titik 2 lulus, video belum selesai (belum sampai akhir)");
  check((await rpc("module_video_quiz_ready", { _uid: learner.id, _module_id: A.id })) === false, "kuis akhir masih terkunci");
  await ageSeconds(learner, A.id, 31);
  st = await beat(learner, A.id, pathA, 120);
  check(st.furthest === 120 && st.completed === true, "sampai akhir: video selesai");
  check((await rpc("module_video_quiz_ready", { _uid: learner.id, _module_id: A.id })) === true, "kuis akhir terbuka setelah video selesai");
  check((await rpc("module_video_quiz_ready", { _uid: learner2.id, _module_id: A.id })) === false, "peserta lain yang belum menonton: kuis akhir terkunci");
  check((await rpc("module_video_quiz_ready", { _uid: author.id, _module_id: A.id })) === true, "penulis modul (pratinjau) tidak dikunci");

  console.log("Batas jeda dan sesi baru");
  await session(learner2, B.id);
  await ageSeconds(learner2, B.id, 3600);
  st = await beat(learner2, B.id, pathB, 250);
  check(st.furthest === 122, `jeda 1 jam: diakui paling banyak 120+2 detik (${st.furthest})`);
  await ageSeconds(learner2, B.id, 3600);
  await session(learner2, B.id);
  st = await beat(learner2, B.id, pathB, 250);
  check(st.furthest <= 125, `membuka sesi baru tidak menghitung waktu sejak kunjungan lalu (${st.furthest})`);

  console.log("Aturan coba lagi + pengacakan");
  await ageSeconds(learner2, B.id, 120);
  st = await beat(learner2, B.id, pathB, 250);
  check(st.furthest === 200, `berhenti di titik kuis 200 (${st.furthest})`);
  const orders = new Set();
  for (let i = 0; i < 6; i++) {
    q = await question(learner2, B.id, pathB, "cpB");
    orders.add(q.questions[0].options.join("|"));
    r = await answer(learner2, B.id, pathB, "cpB", q.attempt, firstWrong(q));
    if (r.correct || r.rewindTo !== null) break;
  }
  check(r.correct === false && r.rewindTo === null && r.state.furthest === 200, "aturan coba lagi: salah tidak memundurkan video");
  check(/stale_question/.test(await rpcErr("module_video_answer", { _uid: learner2.id, _module_id: B.id, _video_key: pathB, _checkpoint_id: "cpB", _attempt: 0, _choices: [0] })), "jawaban untuk percobaan lama (tab lain / klik ganda) ditolak (stale_question)");
  check(orders.size > 1, `urutan pilihan diacak ulang per percobaan (${orders.size} urutan berbeda dari 6 percobaan)`);
  const qL1 = await question(learner, B.id, pathB, "cpB").catch(() => null);
  check(qL1 === null, "peserta lain belum sampai titik: soal tidak diberikan");

  console.log("Video diganti");
  const newPath = `users/${author.id}/modules/tdd/${stamp}-b2.mp4`;
  const meta = { ...B.metadata, video_interactive: { ...B.metadata.video_interactive, video_path: newPath } };
  const upd = await svc.from("module_registry").update({ metadata: meta }).eq("id", B.id);
  if (upd.error) throw new Error(upd.error.message);
  const sNew = await session(learner2, B.id);
  check(sNew.videoKey === newPath && sNew.furthest === 0, "video baru: progres mulai dari awal");
  const { data: keyB } = await svc.from("module_video_answer_keys").select("checkpoints").eq("module_id", B.id).single();
  check(keyB?.checkpoints?.[0]?.correctAnswer === 0, "kunci jawaban tetap ada setelah metadata diperbarui tanpa kunci");

  console.log("Hak langsung dari browser");
  const { data: own } = await learner.c.from("module_video_progress").select("user_id, module_id");
  const { count: otherRows } = await svc.from("module_video_progress").select("user_id", { count: "exact", head: true }).eq("user_id", learner2.id);
  check(own?.length >= 1 && own.every((x) => x.user_id === learner.id) && otherRows >= 1, `peserta hanya membaca progres miliknya (${own?.length} baris; baris peserta lain ${otherRows} tidak terlihat)`);
  const { error: upErr } = await learner.c.from("module_video_progress").update({ furthest_seconds: 9999 }).eq("user_id", learner.id);
  const { data: after } = await svc.from("module_video_progress").select("furthest_seconds").eq("user_id", learner.id).eq("module_id", A.id).single();
  check(Boolean(upErr) && after.furthest_seconds === 120, "peserta tidak bisa mengubah progres langsung");
  const { error: rpcDirect } = await learner.c.rpc("module_video_heartbeat", { _uid: learner.id, _module_id: A.id, _video_key: pathA, _position: 1 });
  check(Boolean(rpcDirect), "fungsi database tidak bisa dipanggil langsung dari browser");
  const { error: keyRead } = await learner.c.from("module_video_answer_keys").select("*");
  check(Boolean(keyRead), "kunci jawaban tidak bisa dibaca peserta");

  console.log("Balapan (dua tab / klik ganda) dan beban");
  await session(learner2, A.id);
  await ageSeconds(learner2, A.id, 40);
  const beats = await Promise.allSettled(Array.from({ length: 20 }, () => beat(learner2, A.id, pathA, 45)));
  const { data: p2 } = await svc.from("module_video_progress").select("furthest_seconds").eq("user_id", learner2.id).eq("module_id", A.id).single();
  check(beats.every((b) => b.status === "fulfilled") && Number(p2.furthest_seconds) === 30, `20 laporan posisi bersamaan: semua diterima, posisi tetap berhenti di titik kuis (${p2.furthest_seconds})`);
  q = await question(learner2, A.id, pathA, "cp1");
  const wrong = firstWrong(q);
  const races = await Promise.allSettled(Array.from({ length: 5 }, () => answer(learner2, A.id, pathA, "cp1", 0, wrong)));
  const accepted = races.filter((x) => x.status === "fulfilled");
  const { data: st2 } = await svc.from("module_video_checkpoint_state").select("wrong_attempts").eq("user_id", learner2.id).eq("module_id", A.id).eq("checkpoint_id", "cp1").single();
  check(accepted.length === 1 && st2.wrong_attempts === 1, `5 jawaban salah bersamaan: hanya 1 diproses, percobaan dihitung sekali (${accepted.length} diterima, ${st2.wrong_attempts} percobaan)`);
  const t0 = Date.now();
  const load = await Promise.allSettled(Array.from({ length: 60 }, (_, i) => beat(i % 2 ? learner2 : learner, i % 2 ? B.id : A.id, i % 2 ? newPath : pathA, 10)));
  const ms = Date.now() - t0;
  check(load.every((b) => b.status === "fulfilled"), `60 laporan posisi serentak tanpa error (${ms} ms total, ~${Math.round(ms / 60)} ms rata-rata bila berurutan)`);

  console.log("Pemeriksa lampiran (50 MB, video milik sendiri)");
  const big = await rpcErr("_assert_module_attachments", { _payload: { attachments: [{ fileName: "v.mp4", fileSize: 60 * 1024 * 1024, path: `users/${author.id}/modules/x/v.mp4` }] }, _uid: author.id, _submit: true });
  const ok45 = await rpcErr("_assert_module_attachments", { _payload: { attachments: [{ fileName: "v.mp4", fileSize: 45 * 1024 * 1024, path: `users/${author.id}/modules/x/v.mp4` }] }, _uid: author.id, _submit: true });
  const foreign = await rpcErr("_assert_module_attachments", { _payload: { metadata: { video_interactive: { video_path: `users/${learner.id}/modules/x/v.mp4` } } }, _uid: author.id, _submit: false });
  if (/permission denied/.test(big)) {
    console.log("  (lewati: _assert_module_attachments tidak dapat dipanggil service role)");
  } else {
    check(/attachment_too_large/.test(big) && ok45 === "", "60 MB ditolak, 45 MB diterima");
    check(/attachment_not_owned/.test(foreign), "video interaktif milik akun lain ditolak");
  }

  console.log("Video interaktif YouTube (migrasi 20261210010000)");
  const ytKey = "youtube:dQw4w9WgXcQ";
  const ytOk = await rpcErr("_assert_module_attachments", { _payload: { metadata: { video_interactive: { video_path: ytKey, subtitles: [] } } }, _uid: author.id, _submit: true });
  const ytSubs = await rpcErr("_assert_module_attachments", { _payload: { metadata: { video_interactive: { video_path: ytKey, subtitles: [{ path: `users/${author.id}/s.vtt`, label: "en" }] } } }, _uid: author.id, _submit: true });
  const ytBad = await rpcErr("_assert_module_attachments", { _payload: { metadata: { video_interactive: { video_path: "youtube:../../x" } } }, _uid: author.id, _submit: false });
  if (!/permission denied/.test(ytOk)) {
    check(ytOk === "", `kunci youtube:<id> diterima pemeriksa lampiran (${ytOk || "ok"})`);
    check(/attachment_not_owned/.test(ytSubs), "YouTube dengan subtitle unggahan ditolak database");
    check(/attachment_not_owned/.test(ytBad), "kunci youtube: yang tidak sah tetap diperlakukan sebagai berkas milik orang lain");
  }
  const Y = await moduleWith(author, ytKey, "rewind", 120, [
    { id: "cpY", at: 40, questions: [{ id: "y1", question: "What is a ship?", options: OPTS1, correctAnswer: 0 }] },
  ]);
  const ytLearner = await persona("ytlearner");
  await approve(ytLearner, Y.id);
  const sy = await session(ytLearner, Y.id);
  check(sy.enabled === true && sy.videoKey === ytKey && sy.duration === 120 && sy.checkpoints.length === 1, "sesi video YouTube terbuka dengan kunci youtube:<id>, durasi, dan 1 titik kuis");
  let sty = await beat(ytLearner, Y.id, ytKey, 110);
  check(sty.furthest <= 5, `YouTube: melompat ke 110 detik langsung diakui hanya ${sty.furthest} detik (aturan sama dengan berkas)`);
  await ageSeconds(ytLearner, Y.id, 60);
  sty = await beat(ytLearner, Y.id, ytKey, 60);
  check(Number(sty.furthest) === 40, `YouTube: menonton 60 detik berhenti di titik kuis 40 detik (${sty.furthest})`);
  check(/video_not_interactive|module_access_denied|false/.test(String(await rpc("module_video_quiz_ready", { _uid: ytLearner.id, _module_id: Y.id }))), "YouTube: kuis akhir belum terbuka sebelum video selesai");
  const qy = await question(ytLearner, Y.id, ytKey, "cpY");
  const ry = await answer(ytLearner, Y.id, ytKey, "cpY", 0, rightChoices(qy));
  check(ry.correct === true, "YouTube: kuis sela dijawab benar");
  await ageSeconds(ytLearner, Y.id, 100);
  sty = await beat(ytLearner, Y.id, ytKey, 120);
  check(sty.completed === true && (await rpc("module_video_quiz_ready", { _uid: ytLearner.id, _module_id: Y.id })) === true, "YouTube: ditonton sampai akhir -> selesai, kuis akhir terbuka");
  check(/video_changed/.test(await rpcErr("module_video_heartbeat", { _uid: ytLearner.id, _module_id: Y.id, _video_key: "youtube:AAAAAAAAAAA", _position: 10 })), "YouTube: kunci video lain ditolak (video diganti trainer)");
} catch (err) {
  failed++;
  console.error("  FAIL (error)", err.message);
} finally {
  if (modules.length) await svc.from("module_registry").delete().in("id", modules);
  if (users.length) {
    await svc.from("course_enrollment_applications").delete().in("user_id", users);
    for (const id of users) {
      const { error } = await svc.auth.admin.deleteUser(id);
      if (error) await svc.auth.admin.deleteUser(id);
    }
  }
  const { count } = await svc.from("module_video_progress").select("user_id", { count: "exact", head: true }).in("user_id", users.length ? users : ["00000000-0000-0000-0000-000000000000"]);
  console.log(`  (bersih: ${modules.length} modul dan ${users.length} akun uji dihapus; sisa progres ${count ?? 0})`);
}

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

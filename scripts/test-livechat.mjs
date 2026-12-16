// Unit test: Chat dengan petugas lewat Crisp (CATATAN 2ej). Fake window/document, no network.
// Run: npm run test:livechat
let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };

// Fake browser: localStorage, <head>, script lookup.
const store = new Map();
const scripts = [];
const fakeDoc = {
  head: { appendChild: (el) => scripts.push(el) },
  createElement: () => ({}),
  querySelector: (sel) => scripts.find((s) => sel === `script[src="${s.src}"]`) ?? null,
};
const fakeWin = {
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
};
globalThis.window = fakeWin;
globalThis.document = fakeDoc;

const m = await import("../src/lib/livechat/crisp.ts");
const ID = "1A2B3C4D-1111-2222-3333-444455556666";
const cmds = () => (Array.isArray(fakeWin.$crisp) ? fakeWin.$crisp : []);
const has = (cmd) => cmds().some((c) => JSON.stringify(c) === JSON.stringify(cmd));
const count = (cmd) => cmds().filter((c) => JSON.stringify(c) === JSON.stringify(cmd)).length;

console.log("== Pengaturan");
check(m.crispWebsiteId(ID) === ID.toLowerCase(), "Website ID yang sah diterima");
check(["", "  ", "abc", "1a2b3c4d-1111-2222-3333", `${ID}"><script>`, null, 42].every((v) => m.crispWebsiteId(v) === null),
  "kosong, salah bentuk, atau berisi tanda kutip/HTML ditolak (fitur mati)");
check(m.liveChatEnabled() === false, "tanpa VITE_CRISP_WEBSITE_ID: chat petugas tidak tampil");
check(m.loadCrisp("id", null, fakeWin, fakeDoc, null) === false && scripts.length === 0 && fakeWin.$crisp === undefined,
  "tanpa ID: skrip Crisp tidak dimuat sama sekali");

console.log("== Memuat dan membuka");
check(m.liveChatStarted() === false, "belum pernah chat: Crisp tidak dimuat saat halaman dibuka");
check(m.loadCrisp("id", null, fakeWin, fakeDoc, ID) === true && scripts.length === 1 && scripts[0].src === m.CRISP_SCRIPT_URL && scripts[0].async,
  "dengan ID: satu skrip Crisp resmi dimuat async");
check(fakeWin.CRISP_WEBSITE_ID === ID.toLowerCase() && fakeWin.CRISP_RUNTIME_CONFIG?.locale === "id", "Website ID dan bahasa (id) diteruskan");
check(has(["do", "chat:hide"]) && has(["safe", true]), "tombol bulat bawaan Crisp disembunyikan (BARUNA cukup satu tombol bulat)");
m.loadCrisp("id", null, fakeWin, fakeDoc, ID);
check(scripts.length === 1, "dipanggil berulang: skrip tidak dimuat dua kali");
check(m.openLiveChat("id", null, fakeWin, fakeDoc, ID) && has(["do", "chat:show"]) && has(["do", "chat:open"]), "Chat dengan petugas: kotak chat tampil dan terbuka");
check(m.liveChatStarted() === true, "sudah pernah chat: halaman berikutnya memuat Crisp agar balasan petugas sampai");
const closed = cmds().find((c) => c[0] === "on" && c[1] === "chat:closed");
const before = count(["do", "chat:hide"]);
closed?.[2]();
check(count(["do", "chat:hide"]) === before + 1, "kotak chat ditutup: Crisp disembunyikan lagi");

console.log("== Halaman kuis dan pesan masuk");
const onMsg = cmds().find((c) => c[0] === "on" && c[1] === "message:received")?.[2];
m.hideLiveChat(fakeWin);
check(has(["do", "chat:close"]), "halaman belajar/kuis: kotak chat ditutup dan disembunyikan");
let opens = count(["do", "chat:open"]);
onMsg?.();
check(count(["do", "chat:open"]) === opens, "pesan petugas masuk saat di halaman kuis: kotak chat tidak terbuka");
m.allowLiveChat();
onMsg?.();
check(count(["do", "chat:open"]) === opens + 1, "pesan petugas masuk di halaman biasa: kotak chat terbuka");

console.log("== Komputer bersama (pergantian akun)");
const resets = () => count(["do", "session:reset"]);
let r = resets();
m.syncCrispOwner("user-a", fakeWin);
check(resets() === r && store.get("baruna:livechat-owner") === "user-a", "pengunjung chat lalu masuk akun: percakapan dipertahankan (orang yang sama)");
m.syncCrispOwner("user-a", fakeWin);
check(resets() === r, "akun yang sama di halaman berikutnya: tidak di-reset");
m.syncCrispOwner(null, fakeWin);
check(resets() === r + 1 && !m.liveChatStarted(), "keluar akun: sesi Crisp di-reset, percakapan tidak terlihat orang berikutnya");
m.syncCrispOwner("user-b", fakeWin);
check(resets() === r + 1, "dari belum login ke akun B: tidak di-reset");
m.syncCrispOwner("user-c", fakeWin);
check(resets() === r + 2, "akun B ke akun C di browser yang sama: sesi di-reset");

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

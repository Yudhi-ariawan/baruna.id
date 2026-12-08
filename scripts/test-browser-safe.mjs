// Unit test: src/lib/browser-safe.ts (uploads and copy buttons over plain http, CATATAN 2dk).
// Run: npm run test:browser-safe
import { randomId } from "../src/lib/browser-safe.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

console.log("Dengan crypto.randomUUID (HTTPS/localhost)");
check(V4.test(randomId()), "UUID v4 yang sah");

console.log("Tanpa crypto.randomUUID (http lewat alamat jaringan)");
const real = globalThis.crypto;
Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: (a) => real.getRandomValues(a) } });
try {
  const ids = Array.from({ length: 5000 }, () => randomId());
  check(ids.every((id) => V4.test(id)), "5.000 id cadangan semuanya UUID v4 yang sah (versi 4, varian RFC 4122)");
  check(new Set(ids).size === ids.length, "tidak ada id kembar");
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { randomUUID: () => { throw new Error("SecurityError"); }, getRandomValues: (a) => real.getRandomValues(a) } });
  check(V4.test(randomId()), "randomUUID yang melempar galat juga jatuh ke cara cadangan");
} finally {
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: real });
}

console.log(`\n${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);

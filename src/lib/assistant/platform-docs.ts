// Asisten BARUNA (CATATAN 2ef): fixed sources about the platform itself, so questions such
// as "Apa itu BARUNA?" or "Bagaimana cara mendaftar?" are answered from the About and Help
// pages instead of a random published item. The texts come from those pages
// (about.tsx, src/data/helpFaq.ts); update them together.
// Relative ".ts" import so the unit test (plain node) can load it.
import { HELP_FAQS_EN, HELP_FAQS_ID } from "../../data/helpFaq.ts";
import type { SourceDoc } from "./retrieval";

const ABOUT_BODY = [
  "BARUNA (Indonesia's Marine and Fisheries Knowledge & Capacity Building Network) adalah jejaring pengetahuan dan pengembangan kapasitas kelautan dan perikanan Indonesia.",
  "BARUNA menghubungkan orang, pengetahuan, dan peluang untuk memperkuat kapasitas dan mendorong pembangunan kelautan dan perikanan yang berkelanjutan.",
  "BARUNA connects people, knowledge, and opportunities to strengthen capacity and drive sustainable marine and fisheries development.",
  "Layanan BARUNA: Academy (program pelatihan dan modul mandiri), Knowledge Hub (publikasi, riset, dan praktik baik), Experts (direktori pakar dan trainer), Fellowship & Exchange, Community, Events, dan Partnership.",
  "Nilai BARUNA: Build Capacity, Advance Knowledge, Reach Globally, Unite Communities, Nurture Sustainability, Accelerate Impact.",
  "Peta jalan: 2026 Foundation, 2027 Learning, 2028 Network, 2029 International, 2030 Global Hub.",
].join(" ");

export const PLATFORM_DOCS: SourceDoc[] = [
  {
    key: "platform-about", kind: "page", title: "Apa itu BARUNA? Tentang BARUNA (About BARUNA)", url: "/about",
    tags: ["tentang", "profil", "about", "platform", "visi", "misi"], body: ABOUT_BODY,
  },
  ...HELP_FAQS_ID.map((f, i) => ({
    key: `platform-faq-${i}`, kind: "page" as const, title: f.q, url: "/help",
    tags: ["bantuan", "faq", "help", ...(f.keywords ?? [])], body: `${f.a} (English: ${HELP_FAQS_EN[i]?.q ?? ""} ${HELP_FAQS_EN[i]?.a ?? ""})`,
  })),
];

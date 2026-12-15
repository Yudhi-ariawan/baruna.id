// Asisten BARUNA (CATATAN 2ef, 2eg): fixed sources about the platform itself, so questions
// such as "Apa itu BARUNA?", "Bagaimana cara mendaftar?" or "Bagaimana alur Request a
// Training?" are answered from the About page and the Panduan Layanan BARUNA
// (/help/panduan/<id>), which follow the business process that actually runs.
// Update those texts, not this file. Relative ".ts" imports so the unit test (plain node)
// can load it.
import { GUIDE_EN } from "../../data/helpGuide.en.ts";
import { GUIDE_ID } from "../../data/helpGuide.id.ts";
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
  // Indonesian text (the model answers in the question's language); English title and
  // keywords as tags so English questions find the same topic.
  ...GUIDE_ID.map((t) => {
    const en = GUIDE_EN.find((x) => x.id === t.id);
    return {
      key: `guide-${t.id}`, kind: "page" as const, title: `Panduan: ${t.title}`, url: `/help/panduan/${t.id}`,
      tags: ["panduan", "guide", "bantuan", "help", ...t.keywords, ...(en ? [en.title, ...en.keywords] : [])],
      body: t.paragraphs.join(" "),
    };
  }),
];

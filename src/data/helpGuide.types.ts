// Panduan Layanan BARUNA (CATATAN 2eg): one topic of /help/panduan/<id>, also an
// Asisten BARUNA source. The Indonesian and English lists use the same ids and order.
export type GuideTopic = {
  id: string;
  group: string;
  title: string;
  keywords: string[];
  paragraphs: string[];
  link?: { to: string; label: string };
};

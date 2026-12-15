// Panduan Layanan BARUNA (CATATAN 2eg): sidebar sections, topics grouped as in the guide.
import type { SidebarSection } from "@/components/baruna/page/Sidebar";
import type { GuideTopic } from "@/data/helpGuide.types";

export function guideSections(topics: GuideTopic[], activeId?: string): SidebarSection[] {
  const groups: SidebarSection[] = [];
  for (const t of topics) {
    let g = groups.find((x) => x.label === t.group);
    if (!g) groups.push((g = { label: t.group, items: [] }));
    g.items.push({ label: t.title, to: `/help/panduan/${t.id}`, active: t.id === activeId });
  }
  return groups;
}

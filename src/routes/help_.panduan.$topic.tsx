// Panduan Layanan BARUNA, satu topik per halaman (CATATAN 2eg). Isi di src/data/helpGuide.*.ts;
// halaman ini juga menjadi tujuan sitasi Asisten BARUNA.
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowRight, BookOpen, HelpCircle, Mail } from "lucide-react";
import { PageShell } from "@/components/baruna/page/PageShell";
import { guideSections } from "@/components/baruna/help/guide-sections";
import { GUIDE_EN } from "@/data/helpGuide.en";
import { GUIDE_ID } from "@/data/helpGuide.id";
import { useLanguage } from "@/lib/i18n";

export const Route = createFileRoute("/help_/panduan/$topic")({
  loader: ({ params }) => {
    if (!GUIDE_ID.some((t) => t.id === params.topic)) throw notFound();
    return null;
  },
  head: ({ params }) => {
    const t = GUIDE_ID.find((x) => x.id === params.topic);
    return { meta: [{ title: `${t?.title ?? "Panduan"} — Panduan Layanan BARUNA` }, { name: "description", content: t?.paragraphs[0]?.slice(0, 160) ?? "" }] };
  },
  component: GuideTopicPage,
});

function GuideTopicPage() {
  const { topic } = Route.useParams();
  const { language } = useLanguage();
  const isId = language === "id";
  const topics = isId ? GUIDE_ID : GUIDE_EN;
  const index = topics.findIndex((t) => t.id === topic);
  const t = topics[index];
  if (!t) return null;
  const next = topics[index + 1];

  return (
    <PageShell
      sidebar={{
        icon: HelpCircle,
        title: isId ? "Panduan Layanan" : "Service Guide",
        subtitle: isId ? "Cara memakai layanan BARUNA sesuai alur resminya." : "How to use BARUNA services, following their official flows.",
        sections: [{ items: [{ label: isId ? "Bantuan & FAQ" : "Help & FAQ", to: "/help" }] }, ...guideSections(topics, t.id)],
      }}
      cta={{ icon: Mail, title: isId ? "Masih butuh bantuan?" : "Still stuck?", description: isId ? "Tanyakan ke Asisten BARUNA atau hubungi tim dukungan." : "Ask the BARUNA Assistant or contact the support team.", button: isId ? "Bantuan" : "Help", href: "/help" }}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-marine">
        {isId ? "Panduan Layanan" : "Service Guide"} · {t.group}
      </p>
      <h1 className="mt-1 font-display text-2xl font-extrabold text-navy sm:text-3xl">{t.title}</h1>
      <div className="mt-5 space-y-4 rounded-2xl border border-border bg-card p-6 shadow-soft">
        {t.paragraphs.map((p) => (
          <p key={p} className="text-sm leading-relaxed text-foreground/85">{p}</p>
        ))}
        {t.link && (
          <Link to={t.link.to} className="inline-flex items-center gap-1.5 rounded-lg bg-marine px-3.5 py-2 text-sm font-semibold text-white hover:bg-marine/90">
            <BookOpen className="h-4 w-4" /> {t.link.label}
          </Link>
        )}
      </div>
      {next && (
        <Link to="/help/panduan/$topic" params={{ topic: next.id }}
          className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-sm shadow-soft hover:border-marine/50">
          <span>
            <span className="block text-xs text-muted-foreground">{isId ? "Topik berikutnya" : "Next topic"}</span>
            <span className="font-semibold text-navy">{next.title}</span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-marine" />
        </Link>
      )}
    </PageShell>
  );
}

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText, ShieldCheck, Truck } from 'lucide-react';
import JsonLd from './JsonLd';
import { buildBreadcrumbSchema } from '@/lib/seo';

export interface LegalSection {
  id: string;
  heading: string;
  body: ReactNode;
}

const LEGAL_LINKS = [
  { href: '/privacy-policy', label: 'Privacy Policy', Icon: ShieldCheck },
  { href: '/terms-of-service', label: 'Terms of Service', Icon: FileText },
  { href: '/delivery-refund-policy', label: 'Delivery & Refund Policy', Icon: Truck }
];

export default function LegalPage({
  eyebrow = 'Legal',
  title,
  intro,
  path,
  lastUpdated = '1 January 2027',
  sections
}: {
  eyebrow?: string;
  title: string;
  intro: ReactNode;
  path: string;
  lastUpdated?: string;
  sections: LegalSection[];
}) {
  return (
    <div className="px-4 py-16">
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: title, path }
        ])}
      />
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-12 relative">
          <div
            className="orb orb-3 animate-float"
            style={{ top: '-50px', left: '50%', transform: 'translateX(-50%)' }}
          />
          <span className="section-label">{eyebrow}</span>
          <h1 className="section-title">{title}</h1>
          <p className="text-secondary mt-4 max-w-2xl mx-auto leading-relaxed">{intro}</p>
          <p className="inline-flex items-center gap-2 mt-5 text-[11px] uppercase tracking-wider text-muted glass rounded-full px-3.5 py-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
            Last updated: {lastUpdated}
          </p>
        </div>

        <div className="grid lg:grid-cols-[230px_minmax(0,1fr)] gap-6 items-start">
          <aside className="hidden lg:block lg:sticky lg:top-24 space-y-3">
            <nav aria-label="On this page" className="glass rounded-2xl p-4">
              <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-muted mb-3">On this page</p>
              <ol className="space-y-1.5 text-[13px]">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="flex gap-2 text-secondary hover:text-[var(--accent)] transition-colors leading-snug"
                    >
                      <span className="text-muted tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                      <span>{s.heading}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            <nav aria-label="Policies" className="glass rounded-2xl p-4">
              <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-muted mb-3">Policies</p>
              <ul className="space-y-2 text-[13px]">
                {LEGAL_LINKS.map(({ href, label, Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={href === path ? 'page' : undefined}
                      className={`flex items-center gap-2 transition-colors ${
                        href === path
                          ? 'text-[var(--accent)] font-semibold'
                          : 'text-secondary hover:text-[var(--accent)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>

          <article className="glass-strong rounded-3xl p-6 sm:p-8 md:p-10 space-y-8">
            {sections.map((section, i) => (
              <section key={section.id} id={section.id} className="scroll-mt-28">
                <h2 className="font-display text-xl md:text-2xl font-bold text-primary mb-3 flex items-baseline gap-2">
                  <span className="text-[var(--accent)] text-sm font-semibold tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {section.heading}
                </h2>
                <div className="space-y-3 text-sm md:text-[15px] text-secondary leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5 [&_li]:pl-0.5 [&_a]:text-[var(--accent)] [&_a]:underline [&_a]:underline-offset-2 [&_strong]:text-primary">
                  {section.body}
                </div>
              </section>
            ))}

            <div className="pt-6 border-t border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-muted">
              <Link href="/" className="inline-flex items-center gap-1.5 hover:text-[var(--accent)] transition-colors">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to home
              </Link>
              <div className="flex flex-wrap gap-x-4 gap-y-1 lg:hidden">
                {LEGAL_LINKS.filter((l) => l.href !== path).map(({ href, label }) => (
                  <Link
                    key={href}
                    href={href}
                    className="hover:text-[var(--accent)] transition-colors underline underline-offset-2"
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}

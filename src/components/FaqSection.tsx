import { HelpCircle } from 'lucide-react';
import JsonLd from '@/components/JsonLd';
import { buildFaqSchema, type FaqItem } from '@/lib/seo';

interface FaqSectionProps {
  id?: string;
  label?: string;
  titlePre: string;
  titleAccent: string;
  intro?: string;
  faqs: FaqItem[];
}

export default function FaqSection({
  id = 'faq',
  label = 'Quick Answers',
  titlePre,
  titleAccent,
  intro,
  faqs
}: FaqSectionProps) {
  if (!faqs.length) return null;

  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="px-4 py-20">
      <JsonLd data={buildFaqSchema(faqs)} />
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-12">
          <span className="section-label">{label}</span>
          <h2 id={`${id}-heading`} className="section-title mb-4">
            {titlePre} <span className="gradient-text">{titleAccent}</span>
          </h2>
          {intro && <p className="text-secondary max-w-2xl mx-auto">{intro}</p>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {faqs.map((faq) => (
            <article key={faq.question} className="glass-strong rounded-3xl p-6 space-y-2.5">
              <h3 className="font-display text-lg font-semibold text-primary flex items-start gap-2.5 leading-snug">
                <HelpCircle className="w-5 h-5 text-[var(--accent)] mt-0.5 flex-shrink-0" aria-hidden="true" />
                <span>{faq.question}</span>
              </h3>
              <p className="text-sm text-secondary leading-relaxed pl-7">{faq.answer}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

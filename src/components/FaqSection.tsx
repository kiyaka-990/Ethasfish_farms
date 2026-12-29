import JsonLd from '@/components/JsonLd';
import FaqAccordion from '@/components/FaqAccordion';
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

        <FaqAccordion idPrefix={id} faqs={faqs} />
      </div>
    </section>
  );
}

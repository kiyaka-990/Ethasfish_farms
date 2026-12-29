'use client';
import { useState } from 'react';
import { HelpCircle, Plus } from 'lucide-react';
import type { FaqItem } from '@/lib/seo';

interface FaqAccordionProps {
  idPrefix: string;
  faqs: FaqItem[];
}

// Single-open accordion: keeps the FAQ compact while still exposing every
// answer to crawlers (all answers stay in the DOM, collapsed via CSS grid).
export default function FaqAccordion({ idPrefix, faqs }: FaqAccordionProps) {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="max-w-4xl mx-auto space-y-3">
      {faqs.map((faq, i) => {
        const isOpen = open === i;
        const buttonId = `${idPrefix}-faq-q-${i}`;
        const panelId = `${idPrefix}-faq-a-${i}`;
        return (
          <article
            key={faq.question}
            className={`glass-strong rounded-2xl overflow-hidden transition-colors duration-300 ${
              isOpen ? 'ring-1 ring-[var(--accent)]/50' : ''
            }`}
          >
            <h3>
              <button
                type="button"
                id={buttonId}
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? null : i)}
                className="w-full flex items-center justify-between gap-4 text-left px-5 sm:px-6 py-4 sm:py-5 hover:bg-[var(--surface)]/60 transition-colors"
              >
                <span className="font-display text-base sm:text-lg font-semibold text-primary leading-snug flex items-start gap-2.5">
                  <HelpCircle className="w-5 h-5 text-[var(--accent)] mt-0.5 flex-shrink-0" aria-hidden="true" />
                  <span>{faq.question}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 ${
                    isOpen
                      ? 'bg-[var(--accent)] text-white rotate-45'
                      : 'glass-soft text-secondary'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                </span>
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className={`grid transition-[grid-template-rows] duration-300 ease-out ${
                isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
              }`}
            >
              <div className="overflow-hidden">
                <div className="px-5 sm:px-6 pb-5">
                  <p className="text-sm text-secondary leading-relaxed pl-[1.875rem]">{faq.answer}</p>
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

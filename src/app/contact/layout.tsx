import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Contact Ethasfish Farms · Kisumu, Kenya',
  description:
    'Contact Ethasfish Farms in Othany East, Seme, Kisumu County via WhatsApp (+254 712 696427), phone (+254 737 548998), or email for fresh Nile tilapia, fingerlings, floating fish feeds, wholesale orders, and tilapia & catfish aquaculture consultancy.',
  path: '/contact',
  keywords: [
    'contact Ethasfish Farms',
    'buy wholesale tilapia Kisumu',
    'wholesale fish supplier Kenya',
    'order tilapia fingerlings WhatsApp Kenya',
    'aquaculture consultancy quote Kenya'
  ]
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}

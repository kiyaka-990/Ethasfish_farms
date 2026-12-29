import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Checkout · M-Pesa Order',
  description: 'Complete your Ethasfish Farms order securely via M-Pesa Paybill 4998292 — instant STK push or manual Paybill payment.',
  path: '/order',
  noIndex: true
});

export default function OrderLayout({ children }: { children: React.ReactNode }) {
  return children;
}

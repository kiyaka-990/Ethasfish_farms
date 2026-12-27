import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Checkout · M-Pesa Order',
  description: 'Complete your Ethasfish Farms order securely via M-Pesa STK push.',
  path: '/order',
  noIndex: true
});

export default function OrderLayout({ children }: { children: React.ReactNode }) {
  return children;
}

import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Track Your Fish Order · Live Delivery',
  description:
    'Track your Ethasfish Farms order in real time — from M-Pesa payment confirmation and fresh harvest preparation to live rider delivery across Kisumu and Kenya.',
  path: '/track',
  keywords: ['track fish order Kisumu', 'Ethasfish Farms delivery tracking', 'M-Pesa fish order status']
});

export default function TrackLayout({ children }: { children: React.ReactNode }) {
  return children;
}

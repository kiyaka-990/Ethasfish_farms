import type { MetadataRoute } from 'next';
import { CANONICAL_ORIGIN } from '@/lib/seo';

const DISALLOWED_PATHS = [
  '/admin',
  '/admin/',
  '/api/',
  '/account',
  '/driver',
  '/order',
  '/receipt',
  '/sign-in',
  '/sign-up'
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: 'Googlebot',
        allow: '/',
        disallow: DISALLOWED_PATHS
      },
      {
        userAgent: '*',
        allow: '/',
        disallow: DISALLOWED_PATHS
      }
    ],
    sitemap: `${CANONICAL_ORIGIN}/sitemap.xml`,
    host: CANONICAL_ORIGIN
  };
}

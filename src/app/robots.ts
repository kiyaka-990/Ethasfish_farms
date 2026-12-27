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

const SEARCH_AND_AEO_BOTS = [
  'Googlebot',
  'Google-Extended',
  'Bingbot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'ClaudeBot',
  'Applebot',
  '*'
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: SEARCH_AND_AEO_BOTS.map((userAgent) => ({
      userAgent,
      allow: '/',
      disallow: DISALLOWED_PATHS
    })),
    sitemap: `${CANONICAL_ORIGIN}/sitemap.xml`,
    host: CANONICAL_ORIGIN
  };
}

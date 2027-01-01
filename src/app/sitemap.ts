import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { getAllPosts } from '@/lib/blog';
import { CANONICAL_ORIGIN } from '@/lib/seo';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  let latestProductUpdate = now;

  try {
    const latest = await prisma.product.findFirst({
      where: { active: true },
      orderBy: { updatedAt: 'desc' },
      select: { updatedAt: true }
    });
    if (latest?.updatedAt) latestProductUpdate = latest.updatedAt;
  } catch {
    // Fall back to build/request timestamp if database is unreachable during build
  }

  const posts = getAllPosts();
  const latestPostUpdate = posts.reduce<Date | null>((latest, post) => {
    const date = new Date(`${post.dateModified}T00:00:00.000Z`);
    return !latest || date > latest ? date : latest;
  }, null);

  return [
    {
      url: `${CANONICAL_ORIGIN}/`,
      lastModified: latestProductUpdate,
      changeFrequency: 'daily',
      priority: 1.0
    },
    {
      url: `${CANONICAL_ORIGIN}/shop`,
      lastModified: latestProductUpdate,
      changeFrequency: 'daily',
      priority: 0.95
    },
    {
      url: `${CANONICAL_ORIGIN}/services`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.9
    },
    {
      url: `${CANONICAL_ORIGIN}/farm`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.85
    },
    {
      url: `${CANONICAL_ORIGIN}/contact`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.75
    },
    {
      url: `${CANONICAL_ORIGIN}/blog`,
      lastModified: latestPostUpdate ?? now,
      changeFrequency: 'weekly',
      priority: 0.85
    },
    ...posts.map((post) => ({
      url: `${CANONICAL_ORIGIN}/blog/${post.slug}`,
      lastModified: new Date(`${post.dateModified}T00:00:00.000Z`),
      changeFrequency: 'monthly' as const,
      priority: 0.8
    })),
    {
      url: `${CANONICAL_ORIGIN}/track`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5
    },
    {
      url: `${CANONICAL_ORIGIN}/delivery-refund-policy`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.5
    },
    {
      url: `${CANONICAL_ORIGIN}/privacy-policy`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.35
    },
    {
      url: `${CANONICAL_ORIGIN}/terms-of-service`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.35
    }
  ];
}

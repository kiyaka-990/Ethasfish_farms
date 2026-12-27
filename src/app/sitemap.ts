import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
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
      url: `${CANONICAL_ORIGIN}/track`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5
    }
  ];
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen, Phone } from 'lucide-react';
import JsonLd from '@/components/JsonLd';
import BlogCard from '@/components/BlogCard';
import { getAllPosts } from '@/lib/blog';
import {
  BUSINESS_INFO,
  CANONICAL_ORIGIN,
  SITE_NAME,
  buildBreadcrumbSchema,
  buildPageMetadata
} from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Fish Farming & Tilapia Guides for Kenya',
  description:
    'Tilapia prices in Kenya, certified fingerlings, fish feed and how to start a fish farm — practical guides from Ethasfish Farms in Kisumu, Kenya.',
  path: '/blog',
  keywords: [
    'tilapia price in Kenya',
    'fish farming Kenya guide',
    'tilapia fingerlings Kisumu',
    'tilapia farming cost Kenya',
    'how to start fish farming in Kenya'
  ]
});

export default function BlogIndexPage() {
  const posts = getAllPosts();

  const blogSchema = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    '@id': `${CANONICAL_ORIGIN}/blog#blog`,
    name: 'Ethasfish Farms Guides',
    description:
      'Practical guides on tilapia prices, certified fingerlings, floating fish feed and fish farming in Kenya.',
    url: `${CANONICAL_ORIGIN}/blog`,
    inLanguage: 'en-KE',
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: CANONICAL_ORIGIN,
      logo: { '@type': 'ImageObject', url: BUSINESS_INFO.logo }
    },
    blogPost: posts.map((post) => ({
      '@type': 'BlogPosting',
      '@id': `${CANONICAL_ORIGIN}/blog/${post.slug}#article`,
      headline: post.title,
      description: post.metaDescription,
      url: `${CANONICAL_ORIGIN}/blog/${post.slug}`,
      datePublished: post.datePublished,
      dateModified: post.dateModified,
      image: `${CANONICAL_ORIGIN}/blog/${post.slug}/opengraph-image`,
      author: { '@type': 'Organization', name: SITE_NAME, url: CANONICAL_ORIGIN },
      publisher: { '@type': 'Organization', name: SITE_NAME, url: CANONICAL_ORIGIN }
    }))
  };

  return (
    <div className="relative px-4 py-14 md:py-20 overflow-hidden">
      <JsonLd data={blogSchema} />
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Guides', path: '/blog' }
        ])}
      />
      <div className="orb orb-1 animate-float" />
      <div className="orb orb-2 animate-float-delay" />

      <div className="relative max-w-6xl mx-auto">
        <div className="text-center mb-14">
          <span className="section-label">Guides &amp; Insights</span>
          <h1 className="section-title mb-5">
            Tilapia &amp; fish farming <span className="gradient-text">guides for Kenya</span>
          </h1>
          <p className="text-secondary max-w-2xl mx-auto">
            Straight answers on tilapia prices, certified fingerlings, fish feed and starting a profitable
            fish farm — written from our own Lake Victoria cages and hatchery in Seme, Kisumu County.
          </p>
        </div>

        {posts.length > 0 ? (
          <div className="grid sm:grid-cols-2 gap-6">
            {posts.map((post) => (
              <BlogCard key={post.slug} post={post} headingLevel="h2" />
            ))}
          </div>
        ) : (
          <p className="text-center text-secondary">New guides are on the way — check back soon.</p>
        )}

        <div className="mt-16 glass-strong rounded-3xl p-8 md:p-10 text-center">
          <span className="badge mb-4">
            <BookOpen className="w-3.5 h-3.5" /> Farm-direct from Kisumu
          </span>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-primary mb-3">
            Ready to order fresh tilapia, fingerlings or feed?
          </h2>
          <p className="text-secondary max-w-xl mx-auto mb-7">
            Buy whole tilapia, boneless fillets, certified fingerlings and 25% crude protein floating feed
            online with M-Pesa, or message us on WhatsApp for wholesale and consultancy quotes.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/shop" className="btn-primary">
              Shop the range <ArrowRight className="w-4 h-4" />
            </Link>
            <a href="tel:+254712696427" className="btn-glass">
              <Phone className="w-4 h-4" /> +254 712 696427
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

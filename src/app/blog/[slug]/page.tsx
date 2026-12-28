import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, CalendarDays, Clock } from 'lucide-react';
import JsonLd from '@/components/JsonLd';
import Markdown from '@/components/Markdown';
import BlogCard from '@/components/BlogCard';
import { formatBlogDate, getAllPosts, getPostBySlug } from '@/lib/blog';
import {
  BUSINESS_INFO,
  CANONICAL_ORIGIN,
  SITE_NAME,
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildPageMetadata
} from '@/lib/seo';

export const dynamicParams = false;

export function generateStaticParams() {
  return getAllPosts().map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) return { title: 'Guide not found' };

  const url = `${CANONICAL_ORIGIN}/blog/${post.slug}`;
  const base = buildPageMetadata({
    title: post.metaTitle,
    description: post.metaDescription,
    path: `/blog/${post.slug}`,
    keywords: [post.primaryKeyword, ...post.secondaryKeywords].filter(Boolean),
    absoluteTitle: true
  });

  const ogImage = {
    url: `/blog/${post.slug}/opengraph-image`,
    width: 1200,
    height: 630,
    alt: post.title
  };

  return {
    ...base,
    openGraph: {
      title: post.metaTitle,
      description: post.metaDescription,
      url,
      siteName: SITE_NAME,
      locale: 'en_KE',
      type: 'article',
      publishedTime: post.datePublished,
      modifiedTime: post.dateModified,
      authors: [SITE_NAME],
      section: post.category,
      tags: [post.primaryKeyword, ...post.secondaryKeywords].filter(Boolean),
      images: [ogImage]
    },
    twitter: {
      card: 'summary_large_image',
      title: post.metaTitle,
      description: post.metaDescription,
      images: [ogImage.url]
    }
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  if (!post) notFound();

  const url = `${CANONICAL_ORIGIN}/blog/${post.slug}`;
  const related = getAllPosts()
    .filter((item) => item.slug !== post.slug)
    .slice(0, 3);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    headline: post.title,
    name: post.metaTitle,
    description: post.metaDescription,
    image: [`${url}/opengraph-image`],
    datePublished: post.datePublished,
    dateModified: post.dateModified,
    inLanguage: 'en-KE',
    articleSection: post.category,
    keywords: [post.primaryKeyword, ...post.secondaryKeywords].filter(Boolean).join(', '),
    wordCount: post.wordCount,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    author: { '@type': 'Organization', name: SITE_NAME, url: CANONICAL_ORIGIN },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: CANONICAL_ORIGIN,
      logo: { '@type': 'ImageObject', url: BUSINESS_INFO.logo }
    }
  };

  return (
    <article className="px-4 py-10 md:py-14">
      <JsonLd data={articleSchema} />
      {post.faqs.length > 0 && <JsonLd data={buildFaqSchema(post.faqs)} />}
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Guides', path: '/blog' },
          { name: post.title, path: `/blog/${post.slug}` }
        ])}
      />

      <div className="max-w-4xl mx-auto">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted mb-6">
          <Link href="/" className="hover:text-[var(--accent)] transition-colors">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/blog" className="hover:text-[var(--accent)] transition-colors">Guides</Link>
          <span aria-hidden="true">/</span>
          <span className="text-secondary">{post.category}</span>
        </nav>

        <span className="badge mb-4">{post.category}</span>
        <h1 className="font-display text-3xl md:text-5xl font-bold tracking-tight text-primary leading-[1.12]">
          {post.title}
        </h1>
        <p className="mt-5 text-lg text-secondary leading-relaxed">{post.metaDescription}</p>

        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 text-[var(--accent)]" />
            <time dateTime={post.datePublished}>{formatBlogDate(post.datePublished)}</time>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[var(--accent)]" />
            {post.readingMinutes} min read
          </span>
          <span>
            By <strong className="font-semibold text-primary">Ethasfish Farms</strong>, Kisumu County
          </span>
        </div>
      </div>

      <div className="max-w-5xl mx-auto mt-8 mb-10">
        <div className="relative h-52 md:h-80 rounded-3xl overflow-hidden glass">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url('${post.image}')` }}
            role="img"
            aria-label={post.imageAlt}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/5 to-transparent" />
        </div>
      </div>

      <div className="max-w-3xl mx-auto">
        <Markdown content={post.content} />

        <aside className="mt-14 glass-strong rounded-3xl p-8 text-center">
          <span className="section-label">Ready when you are</span>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-primary mb-3">
            Order fresh tilapia, fingerlings or feed
          </h2>
          <p className="text-secondary text-sm max-w-lg mx-auto mb-6">
            Farm-direct from our Lake Victoria cages and hatchery in Othany East, Seme, Kisumu County.
            Pay with M-Pesa online or send us a WhatsApp message for wholesale and consultancy quotes.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/shop" className="btn-primary">
              Shop the range <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href="https://wa.me/254712696427"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-glass"
            >
              WhatsApp +254 712 696427
            </a>
          </div>
        </aside>
      </div>

      {related.length > 0 && (
        <section className="max-w-6xl mx-auto mt-20">
          <div className="text-center mb-10">
            <span className="section-label">Keep Reading</span>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-primary">
              More guides from the farm
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {related.map((item) => (
              <BlogCard key={item.slug} post={item} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

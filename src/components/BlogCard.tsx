import Link from 'next/link';
import { ArrowRight, Clock } from 'lucide-react';
import type { BlogPostMeta } from '@/lib/blog';
import { formatBlogDate } from '@/lib/blog';

export default function BlogCard({
  post,
  headingLevel = 'h3'
}: {
  post: BlogPostMeta;
  headingLevel?: 'h2' | 'h3';
}) {
  const Heading = headingLevel;
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group flex flex-col glass-card-interactive rounded-3xl overflow-hidden h-full"
    >
      <div className="relative h-44 overflow-hidden flex-shrink-0">
        <div
          className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-110"
          style={{ backgroundImage: `url('${post.image}')` }}
          role="img"
          aria-label={post.imageAlt}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
        <span className="absolute top-3 left-3 badge !bg-black/35 !border-white/25 !text-white backdrop-blur-md">
          {post.category}
        </span>
      </div>
      <div className="flex flex-col flex-1 p-6">
        <Heading className="font-display text-xl font-bold text-primary leading-snug mb-2 group-hover:text-[var(--accent)] transition-colors">
          {post.title}
        </Heading>
        <p className="text-sm text-secondary leading-relaxed mb-4 line-clamp-3">{post.metaDescription}</p>
        <div className="mt-auto flex items-center justify-between gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
            {post.readingMinutes} min read
          </span>
          <time dateTime={post.datePublished}>{formatBlogDate(post.datePublished)}</time>
        </div>
        <div className="mt-4 inline-flex items-center gap-1 text-sm text-[var(--accent)] font-semibold">
          Read guide
          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1" />
        </div>
      </div>
    </Link>
  );
}

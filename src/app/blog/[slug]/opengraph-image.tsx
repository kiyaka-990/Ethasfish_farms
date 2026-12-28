import { ImageResponse } from 'next/og';
import { getPostBySlug } from '@/lib/blog';

export const alt = 'Ethasfish Farms guide';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  const title = post?.title ?? 'Ethasfish Farms Guides';
  const category = post?.category ?? 'Guides';
  const reading = post ? `${post.readingMinutes} min read` : 'Ethasfish Farms';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #040C1A 0%, #0B1F3A 52%, #1C6EA8 100%)',
          color: '#EAF2FB',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 22px',
              borderRadius: '999px',
              background: 'rgba(127, 194, 232, 0.16)',
              border: '1px solid rgba(127, 194, 232, 0.4)',
              fontSize: '22px',
              fontWeight: 600,
              color: '#AEDCF5'
            }}
          >
            {category}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 600, color: '#7FC2E8' }}>
            www.ethasfishfarms.com
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '22px', maxWidth: '1000px' }}>
          <div
            style={{
              fontSize: title.length > 62 ? '54px' : '64px',
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: '#FFFFFF'
            }}
          >
            {title}
          </div>
          <div style={{ fontSize: '28px', fontWeight: 600, color: '#AEDCF5' }}>
            Ethasfish Farms - Lake Victoria, Kisumu County, Kenya
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          {[reading, 'Tilapia Prices', 'Fingerlings', 'Fish Feeds'].map((tag) => (
            <div
              key={tag}
              style={{
                padding: '12px 22px',
                borderRadius: '14px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.18)',
                fontSize: '20px',
                fontWeight: 600,
                color: '#FFFFFF'
              }}
            >
              {tag}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}

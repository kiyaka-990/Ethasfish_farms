/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Guides are plain Markdown files in content/blog read with fs at build /
  // request time. Make sure they are traced into the serverless bundles of the
  // routes that read them (home page, /blog, article pages, sitemap, OG images).
  outputFileTracingIncludes: {
    '/': ['./content/blog/**/*'],
    '/blog': ['./content/blog/**/*'],
    '/blog/[slug]': ['./content/blog/**/*'],
    '/blog/[slug]/opengraph-image': ['./content/blog/**/*'],
    '/sitemap.xml': ['./content/blog/**/*']
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com' }
    ]
  },
  // The real auth pages are /sign-in and /sign-up (Clerk's catch-all routes).
  // /login and /admin/login are the intuitive URLs people actually type or
  // bookmark - /admin/login especially used to be a real page before Clerk
  // replaced the hand-rolled admin auth, so old links/bookmarks to it still
  // need to land somewhere instead of a 404.
  async redirects() {
    return [
      // Canonicalize apex domain -> www.ethasfishfarms.com with a permanent
      // redirect so Google indexes a single canonical host without duplicates.
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'ethasfishfarms.com' }],
        destination: 'https://www.ethasfishfarms.com/:path*',
        permanent: true
      },
      { source: '/login', destination: '/sign-in', permanent: true },
      { source: '/signin', destination: '/sign-in', permanent: true },
      { source: '/admin/login', destination: '/sign-in', permanent: true },
      { source: '/register', destination: '/sign-up', permanent: true },
      { source: '/signup', destination: '/sign-up', permanent: true }
    ];
  },
  async headers() {
    const noIndexHeader = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    return [
      { source: '/admin/:path*', headers: noIndexHeader },
      { source: '/api/:path*', headers: noIndexHeader },
      { source: '/account/:path*', headers: noIndexHeader },
      { source: '/driver/:path*', headers: noIndexHeader },
      { source: '/receipt', headers: noIndexHeader },
      { source: '/order', headers: noIndexHeader },
      { source: '/sign-in/:path*', headers: noIndexHeader },
      { source: '/sign-up/:path*', headers: noIndexHeader }
    ];
  }
};

export default nextConfig;

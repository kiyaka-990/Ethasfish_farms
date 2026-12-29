// Next.js 16 renamed middleware.ts -> proxy.ts (same capabilities).
// Gate on Clerk session only here; the actual role check (admin vs
// sales_manager, staff vs customer) happens server-side in the
// relevant layout, where we can safely query Postgres.
import { NextResponse } from 'next/server';
import type { NextFetchEvent, NextRequest } from 'next/server';

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);

type ProxyHandler = (req: NextRequest, event: NextFetchEvent) => Promise<Response | undefined | void> | Response | undefined | void;

async function buildProxy(): Promise<ProxyHandler> {
  if (!CLERK_ENABLED) {
    // Clerk not provisioned yet - fail open locally rather than breaking
    // the whole site, but still block /admin so nothing is left exposed.
    return async (req) => {
      if (req.nextUrl.pathname.startsWith('/admin')) {
        return NextResponse.redirect(new URL('/sign-in', req.url));
      }
      return NextResponse.next();
    };
  }
  const { clerkMiddleware, createRouteMatcher } = await import('@clerk/nextjs/server');
  const isProtectedRoute = createRouteMatcher(['/admin(.*)', '/account(.*)']);
  return clerkMiddleware(async (clerkAuth, req) => {
    if (isProtectedRoute(req)) {
      // Without an explicit unauthenticatedUrl, Clerk falls back to its own
      // hosted Account Portal (the raw *.accounts.dev domain, unbranded) -
      // this keeps a signed-out visitor on our own branded /sign-in instead.
      const signInUrl = new URL('/sign-in', req.url);
      signInUrl.searchParams.set('redirect_url', req.url);
      await clerkAuth.protect({ unauthenticatedUrl: signInUrl.toString() });
    }
    return NextResponse.next();
  }) as unknown as ProxyHandler;
}

const proxyPromise = buildProxy();

export async function proxy(req: NextRequest, event: NextFetchEvent) {
  const handler = await proxyPromise;
  return handler(req, event);
}

export const config = {
  // Run Clerk ONLY on auth-protected routes. Public pages (/, /shop, /services,
  // /farm, /contact, /track) and public APIs must bypass the middleware:
  // while the app uses a Clerk *development* instance (pk_test_...), every
  // HTML request without a dev-browser cookie gets a 307 handshake redirect
  // loop to *.clerk.accounts.dev whose response carries
  // `X-Robots-Tag: noindex, nofollow`. Crawlers don't keep cookies, so
  // Googlebot/Bingbot/AI crawlers were stuck in that loop and Google reported
  // "Excluded by 'noindex' tag" instead of seeing the index,follow page.
  matcher: [
    '/admin(.*)',
    '/account(.*)',
    '/driver(.*)',
    '/api/admin(.*)',
    '/api/driver(.*)',
    // Storefront navbar calls this to decide whether to show the Staff Portal
    // shortcut; needs Clerk middleware so auth() can resolve the session.
    '/api/me(.*)'
  ]
};

export const proxyConfig = config;

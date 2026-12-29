import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import { Toaster } from 'react-hot-toast';
import './globals.css';
import SiteChrome from '@/components/SiteChrome';
import AccessibilityProvider from '@/components/AccessibilityProvider';
import AccessibilityMenu from '@/components/AccessibilityMenu';
import ScrollProgressBar from '@/components/ScrollProgressBar';
import CursorGlow from '@/components/CursorGlow';
import AppClerkProvider from '@/components/AppClerkProvider';
import JsonLd from '@/components/JsonLd';
import {
  BUSINESS_INFO,
  CANONICAL_ORIGIN,
  DEFAULT_KEYWORDS,
  SITE_NAME,
  buildOrganizationSchema
} from '@/lib/seo';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', display: 'swap', weight: ['500','600','700'] });

export const metadata: Metadata = {
  metadataBase: new URL(CANONICAL_ORIGIN),
  title: {
    default: 'Ethasfish Farms — Fresh Nile Tilapia, Fingerlings & Aquaculture in Kenya',
    template: '%s · Ethasfish Farms'
  },
  description: BUSINESS_INFO.description,
  keywords: DEFAULT_KEYWORDS,
  authors: [{ name: SITE_NAME, url: CANONICAL_ORIGIN }],
  applicationName: SITE_NAME,
  category: 'Aquaculture & Fresh Seafood',
  creator: SITE_NAME,
  publisher: SITE_NAME,
  formatDetection: {
    telephone: true,
    email: true,
    address: true
  },
  other: {
    'geo.region': 'KE-17',
    'geo.placename': 'Othany East, Seme, Kisumu County, Kenya',
    'geo.position': `${BUSINESS_INFO.geo.latitude};${BUSINESS_INFO.geo.longitude}`,
    ICBM: `${BUSINESS_INFO.geo.latitude}, ${BUSINESS_INFO.geo.longitude}`
  },
  verification: {
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
      ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
      : {}),
    ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
      ? { other: { 'msvalidate.01': process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } }
      : {})
  },
  alternates: {
    canonical: '/'
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1
    }
  },
  icons: {
    // Google Search ignores SVG favicons and looks for ICO/PNG at least 48x48,
    // plus a crawlable /favicon.ico at the root.
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon-48.png', type: 'image/png', sizes: '48x48' },
      { url: '/icon-96.png', type: 'image/png', sizes: '96x96' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' }
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' }]
  },
  manifest: '/site.webmanifest',
  openGraph: {
    title: 'Ethasfish Farms — Fresh Nile Tilapia, Fingerlings & Aquaculture in Kenya',
    description: BUSINESS_INFO.description,
    url: CANONICAL_ORIGIN,
    siteName: SITE_NAME,
    locale: 'en_KE',
    type: 'website',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Ethasfish Farms — Fresh Nile Tilapia, Fingerlings & Aquaculture in Kenya'
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ethasfish Farms — Fresh Nile Tilapia, Fingerlings & Aquaculture in Kenya',
    description: BUSINESS_INFO.description,
    images: ['/twitter-image']
  }
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F3F7FC' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1F3A' }
  ],
  width: 'device-width',
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <body className="min-h-screen flex flex-col">
        <JsonLd data={buildOrganizationSchema()} />
        <AccessibilityProvider>
          <AppClerkProvider>
            <a href="#main" className="skip-link">Skip to main content</a>
            <ScrollProgressBar />
            <CursorGlow />
            <SiteChrome>{children}</SiteChrome>
            <AccessibilityMenu />
            <Toaster position="bottom-center" toastOptions={{
              style: { background: 'var(--surface-strong)', color: 'var(--text-primary)', border: '1px solid var(--border-color)', backdropFilter: 'blur(20px)', borderRadius: '12px', fontSize: '14px' }
            }} />
          </AppClerkProvider>
        </AccessibilityProvider>
      </body>
    </html>
  );
}

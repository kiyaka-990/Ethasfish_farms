import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import ShopGrid from '@/components/ShopGrid';
import JsonLd from '@/components/JsonLd';
import FaqSection from '@/components/FaqSection';
import {
  SHOP_FAQS,
  buildBreadcrumbSchema,
  buildPageMetadata,
  buildProductCatalogSchema
} from '@/lib/seo';

const CATEGORY_SEO: Record<string, { title: string; heading: string; description: string }> = {
  whole: {
    title: 'Buy Whole Nile Tilapia Online in Kenya',
    heading: 'Whole Lake Victoria Nile Tilapia',
    description:
      'Order fresh gutted and scaled whole Nile Tilapia from Lake Victoria cages in Kisumu. Hormone-free, zero-plastic packed, M-Pesa checkout & fast delivery.'
  },
  fillet: {
    title: 'Buy Boneless Tilapia Fillets Online in Kenya',
    heading: 'Boneless Lake Victoria Tilapia Fillets',
    description:
      'Shop fresh boneless Nile Tilapia fillets (~150g per fillet) from Ethasfish Farms Kisumu. Ready for pan, grill, or oven with secure M-Pesa payment.'
  },
  fingerling: {
    title: 'Buy Certified Nile Tilapia Fingerlings in Kenya',
    heading: 'Certified Disease-Free Fish Fingerlings',
    description:
      'Order 3–5cm disease-free Nile Tilapia fingerlings in batches of 100, 500, and 1,000+ from our Kisumu hatchery, with stocking support for tilapia and catfish farms in Kenya.'
  },
  feed: {
    title: 'Buy Floating Fish Feeds (25% Protein) in Kenya',
    heading: 'High-Protein Floating Fish Feeds',
    description:
      'Shop 25% crude protein starter, grower, and finisher floating fish feed pellets in 25kg and 50kg bags for Nile tilapia and freshwater aquaculture in Kenya.'
  },
  consultancy: {
    title: 'Aquaculture Consultancy for Tilapia & Catfish in Kenya',
    heading: 'Aquaculture Consultancy & Farm Setup',
    description:
      'Book end-to-end fish farming consultancy in Kenya: site assessment, pond & Lake Victoria cage design, tilapia & catfish stocking, and water quality training.'
  }
};

export async function generateMetadata({
  searchParams
}: {
  searchParams: Promise<{ type?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const cat = sp.type ? CATEGORY_SEO[sp.type] : undefined;
  return buildPageMetadata({
    title: cat?.title || 'Shop Fresh Tilapia, Fingerlings, Fish Feeds & Consultancy',
    description:
      cat?.description ||
      'Buy fresh whole Nile Tilapia, boneless fillets, certified 3–5cm fingerlings, 25% crude protein floating fish feeds, and tilapia & catfish aquaculture consultancy online in Kenya with M-Pesa.',
    path: '/shop',
    keywords: [
      'buy tilapia online Kenya',
      'tilapia prices Kenya',
      'tilapia fingerlings price Kenya',
      'catfish fingerlings guidance Kenya',
      'floating fish feed prices Kenya'
    ]
  });
}

async function getProducts(type?: string) {
  return prisma.product.findMany({
    where: { active: true, ...(type ? { type } : {}) },
    include: { variants: { where: { active: true }, orderBy: { sortOrder: 'asc' } } },
    orderBy: { sortOrder: 'asc' }
  });
}

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const sp = await searchParams;
  const products = await getProducts(sp.type).catch(() => []);

  const activeCategory = sp.type ? CATEGORY_SEO[sp.type] : undefined;

  return (
    <div className="px-4 py-16">
      <JsonLd data={buildProductCatalogSchema(products as any)} />
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Shop', path: '/shop' }
        ])}
      />
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <span className="section-label">Our Shop</span>
          <h1 className="section-title">Fresh from the <span className="gradient-text">lake</span></h1>
          <p className="text-secondary mt-4 max-w-md mx-auto">
            Fish, fingerlings, feed, and consultancy — pay with M-Pesa, or request a quote.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mb-10">
          {[
            { v: '', l: 'All' },
            { v: 'whole', l: 'Whole Fish' },
            { v: 'fillet', l: 'Fillets' },
            { v: 'fingerling', l: 'Fingerlings' },
            { v: 'feed', l: 'Fish Feed' },
            { v: 'consultancy', l: 'Consultancy' }
          ].map(f => {
            const active = (sp.type || '') === f.v;
            return (
              <a key={f.v} href={f.v ? `/shop?type=${f.v}` : '/shop'}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition ${active ? 'bg-gradient-to-br from-[#3B93CE] to-[#1C6EA8] text-white shadow-lg' : 'glass-soft hover:bg-[var(--surface-strong)]'}`}>
                {f.l}
              </a>
            );
          })}
        </div>

        <h2 className="font-display text-2xl md:text-3xl font-bold text-primary text-center mb-6">
          {activeCategory?.heading || 'Fresh Tilapia, Fingerlings, Fish Feeds & Aquaculture Products'}
        </h2>

        {products.length === 0 ? (
          <div className="glass rounded-3xl p-16 text-center text-muted">
            No products in this category. <a href="/shop" className="text-[var(--accent)] hover:underline">View all</a>
          </div>
        ) : (
          <ShopGrid products={products as any} />
        )}
      </div>

      <FaqSection
        id="shop-faq"
        titlePre="Ordering &amp; pricing"
        titleAccent="FAQ"
        intro="Clear answers on fresh tilapia sizes, fingerling batches, floating fish feeds for tilapia and catfish farms, M-Pesa checkout, and delivery across Kenya."
        faqs={SHOP_FAQS}
      />
    </div>
  );
}

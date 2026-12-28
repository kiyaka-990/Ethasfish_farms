import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Fish, Leaf, Award, Truck, Shield, Sparkles, GraduationCap, Wheat, Microscope, Bell } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getSiteContent } from '@/lib/content';
import ProductCard from '@/components/ProductCard';
import BlogCard from '@/components/BlogCard';
import { getAllPosts } from '@/lib/blog';
import HeroCarousel, { DEFAULT_HERO_SLIDES } from '@/components/HeroCarousel';
import Reveal from '@/components/Reveal';
import NewsletterSignup from '@/components/NewsletterSignup';
import JsonLd from '@/components/JsonLd';
import FaqSection from '@/components/FaqSection';
import { HOME_FAQS, buildPageMetadata, buildProductCatalogSchema } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Ethasfish Farms — Fresh Nile Tilapia, Fingerlings & Aquaculture in Kenya',
  absoluteTitle: true,
  description:
    'Order fresh Lake Victoria Nile Tilapia online in Kenya with M-Pesa. Hormone-free whole fish & fillets from Othany East, Seme, Kisumu, plus certified fingerlings, 25% protein floating fish feeds, and tilapia & catfish aquaculture consultancy.',
  path: '/'
});

// Rendered per request, not baked at build time: the hero (edited from
// Admin > Site Content) and the product list must reflect CMS/DB changes
// immediately, otherwise edits only go live on the next rebuild/redeploy.
export const dynamic = 'force-dynamic';

async function getProducts() {
  return prisma.product.findMany({
    where: { active: true },
    include: { variants: { where: { active: true }, orderBy: { sortOrder: 'asc' } } },
    orderBy: { sortOrder: 'asc' }
  });
}

export default async function HomePage() {
  const [products, hero] = await Promise.all([
    getProducts().catch(() => []),
    getSiteContent('home.hero', { slides: DEFAULT_HERO_SLIDES })
  ]);
  const guides = getAllPosts().slice(0, 3);

  return (
    <div className="relative">
      <JsonLd data={buildProductCatalogSchema(products as any)} />
      <HeroCarousel slides={hero.slides} />

      {/* TRUST STRIP */}
      <section className="px-4 py-12 mt-12">
        <Reveal>
          <div className="max-w-6xl mx-auto glass rounded-3xl p-6 flex flex-wrap items-center justify-around gap-6">
            {[
              { Icon: Fish, label: 'Lake Victoria Cages' },
              { Icon: Leaf, label: 'Hormone & Chemical Free' },
              { Icon: Award, label: 'Premium 7–10 Month Reared' },
              { Icon: Truck, label: 'Same-day Kisumu Delivery' },
              { Icon: Shield, label: 'M-Pesa Secure Payment' }
            ].map(({ Icon, label }) => (
              <div key={label} className="flex items-center gap-2 text-sm group">
                <div className="w-9 h-9 rounded-xl glass-soft flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
                  <Icon className="w-4 h-4 text-[var(--accent)]" />
                </div>
                <span className="text-secondary">{label}</span>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* PRODUCTS */}
      <section className="px-4 py-24" id="products">
        <div className="max-w-7xl mx-auto">
          <Reveal>
            <div className="text-center mb-16">
              <span className="section-label">Fresh from the Lake</span>
              <h2 className="section-title mb-4">Our <span className="gradient-text">Tilapia Range</span></h2>
              <p className="text-secondary max-w-xl mx-auto">From whole fish to ready-to-cook fillets — choose your size, add to cart, pay with M-Pesa.</p>
            </div>
          </Reveal>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((p: any, i: number) => (
              <Reveal key={p.id} delay={i * 80}>
                <ProductCard product={p} index={i} />
              </Reveal>
            ))}
          </div>
          <div className="text-center mt-12">
            <Link href="/shop" className="btn-glass">View All Products <ArrowRight className="w-4 h-4" /></Link>
          </div>
        </div>
      </section>

      {/* SERVICES PREVIEW */}
      <section className="px-4 py-24">
        <div className="max-w-6xl mx-auto">
          <Reveal>
            <div className="text-center mb-16">
              <span className="section-label">Beyond Fish</span>
              <h2 className="section-title mb-4">Full <span className="gradient-text">aquaculture</span> support</h2>
            </div>
          </Reveal>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { Icon: Microscope, title: 'Hatchery & Fingerlings', desc: 'Disease-free Nile Tilapia fingerlings from our certified hatchery.', img: 'https://images.unsplash.com/photo-1769771861175-2cdcdf5108db?w=600&q=80', href: '/shop?type=fingerling' },
              { Icon: Wheat, title: 'Quality Fish Feeds', desc: 'High-protein 25% crude protein floating pellets for every growth stage.', img: 'https://images.unsplash.com/photo-1731552466988-26d1dbeff4ee?w=600&q=80', href: '/shop?type=feed' },
              { Icon: GraduationCap, title: 'Aquaculture Consultancy', desc: 'Expert advice on pond design, stocking, feeding, and harvest.', img: 'https://images.unsplash.com/photo-1758535012952-67e5f5f133e7?w=600&q=80', href: '/shop?type=consultancy' }
            ].map(({ Icon, title, desc, img, href }, i) => (
              <Reveal key={title} delay={i * 100}>
                <Link href={href} className="group block glass-card-interactive rounded-3xl overflow-hidden">
                  <div className="relative h-48 overflow-hidden">
                    <div className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-110" style={{ backgroundImage: `url('${img}')` }} />
                    <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-primary)]/70 to-transparent" />
                    <div className="absolute bottom-3 left-3 w-12 h-12 rounded-2xl glass-strong flex items-center justify-center transition-transform duration-300 group-hover:scale-110">
                      <Icon className="w-5 h-5 text-[var(--accent)]" />
                    </div>
                  </div>
                  <div className="p-6">
                    <h3 className="font-display text-lg font-semibold text-primary mb-2">{title}</h3>
                    <p className="text-sm text-secondary leading-relaxed">{desc}</p>
                    <div className="mt-4 inline-flex items-center gap-1 text-sm text-[var(--accent)] font-medium">
                      Learn more <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1" />
                    </div>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* WHY US */}
      <section className="px-4 py-24">
        <div className="max-w-6xl mx-auto">
          <Reveal>
            <div className="text-center mb-16">
              <span className="section-label">Why Ethasfish</span>
              <h2 className="section-title">Quality you can <span className="gradient-text">taste</span></h2>
            </div>
          </Reveal>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { Icon: Fish, title: '7–10 Month Patient Rearing', desc: 'Slow, natural growth gives our tilapia firmer texture and superior flavour.' },
              { Icon: Leaf, title: '25% Crude Protein Feed', desc: 'High-quality feed in greened water achieves 100g growth in 3 months.' },
              { Icon: Award, title: 'Lake Victoria Offshore Cages', desc: 'Natural water flow and 4–6.67 fish/m² density means stress-free fish.' },
              { Icon: Shield, title: 'Zero Hormones, Zero Plastic', desc: 'No chemicals or hormones — ever. Plus zero plastic in our packaging.' },
              { Icon: Truck, title: 'Fast Local Delivery', desc: 'Same-day delivery across Kisumu County. Pay with M-Pesa.' },
              { Icon: Sparkles, title: 'Lean Protein Powerhouse', desc: 'Rich in selenium, potassium, phosphorus, and B12 — only 96 cal/100g.' }
            ].map(({ Icon, title, desc }, i) => (
              <Reveal key={title} delay={i * 60}>
                <div className="glass-card-interactive rounded-3xl p-6 h-full">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[var(--accent-soft)]/30 to-[var(--accent)]/10 flex items-center justify-center mb-4 transition-transform duration-300 hover:scale-110 hover:rotate-6">
                    <Icon className="w-5 h-5 text-[var(--accent)]" />
                  </div>
                  <h3 className="font-semibold text-primary mb-2">{title}</h3>
                  <p className="text-sm text-secondary leading-relaxed">{desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* GUIDES */}
      {guides.length > 0 && (
        <section className="px-4 py-24" id="guides">
          <div className="max-w-7xl mx-auto">
            <Reveal>
              <div className="text-center mb-16">
                <span className="section-label">Guides &amp; Insights</span>
                <h2 className="section-title mb-4">Tilapia &amp; fish farming <span className="gradient-text">guides for Kenya</span></h2>
                <p className="text-secondary max-w-xl mx-auto">Real prices, fingerling buying tips and practical aquaculture advice from our farm in Kisumu.</p>
              </div>
            </Reveal>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {guides.map((post, i) => (
                <Reveal key={post.slug} delay={i * 80}>
                  <BlogCard post={post} />
                </Reveal>
              ))}
            </div>
            <div className="text-center mt-12">
              <Link href="/blog" className="btn-glass">Read all guides <ArrowRight className="w-4 h-4" /></Link>
            </div>
          </div>
        </section>
      )}

      {/* STAY UPDATED */}
      <section className="px-4 py-24">
        <div className="max-w-5xl mx-auto relative">
          <div className="orb orb-3 animate-float" style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }} />
          <Reveal>
            <div className="relative glass-strong rounded-3xl p-12 md:p-16 text-center overflow-hidden">
              <div className="absolute inset-0 opacity-30 bg-gradient-to-br from-[var(--accent)]/20 via-transparent to-[var(--accent-light)]/20" />
              <div className="relative">
                <span className="badge mb-6"><Bell className="w-3 h-3" /> Stay Updated</span>
                <h2 className="section-title mb-4">Never miss a <span className="gradient-text">fresh harvest</span></h2>
                <p className="text-secondary max-w-md mx-auto mb-10">Get notified when fresh batches, new fingerling stock, or seasonal offers drop — no spam, just the good stuff.</p>
                <NewsletterSignup />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ANSWER-FIRST FAQ FOR AEO */}
      <FaqSection
        id="home-faq"
        titlePre="Frequently asked"
        titleAccent="questions"
        intro="Direct answers about buying fresh Lake Victoria Nile tilapia, certified fingerlings, floating fish feeds, and tilapia & catfish aquaculture in Kenya."
        faqs={HOME_FAQS}
      />
    </div>
  );
}

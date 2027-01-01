import type { Metadata } from 'next';

export const CANONICAL_ORIGIN = 'https://www.ethasfishfarms.com';

export function getSiteUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !/localhost|127\.0\.0\.1/i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  return CANONICAL_ORIGIN;
}

export const SITE_URL = getSiteUrl();
export const SITE_NAME = 'Ethasfish Farms';

export const BUSINESS_INFO = {
  name: 'Ethasfish Farms',
  alternateName: [
    'Ethas Fish Farm',
    'Ethas Farms',
    'Ethasfish',
    'Ethas Fish Farms',
    'Ethasfish Farms Kenya'
  ],
  url: CANONICAL_ORIGIN,
  logo: `${CANONICAL_ORIGIN}/icon-512.png`,
  ogImage: `${CANONICAL_ORIGIN}/opengraph-image`,
  description:
    'Ethasfish Farms (also known as Ethas Fish Farm or Ethas Farms) is a Lake Victoria aquaculture farm in Othany East, Seme, Kisumu County, Kenya. We supply fresh hormone-free Nile Tilapia, certified disease-free fingerlings, 25% crude protein floating fish feeds, and tilapia & African catfish consultancy across Kisumu, Kakamega, Western Kenya, and Nairobi with M-Pesa ordering.',
  email: 'info@ethasfarms.co.ke',
  phonePrimary: '+254737548998',
  phoneSecondary: '+254712696427',
  whatsappNumber: '254712696427',
  address: {
    streetAddress: 'Othany East, Seme Sub-County',
    addressLocality: 'Kisumu',
    addressRegion: 'Kisumu County',
    addressCountry: 'KE'
  },
  geo: {
    latitude: -0.12,
    longitude: 34.55
  },
  areasServed: [
    'Kisumu County',
    'Kakamega County',
    'Vihiga County',
    'Siaya County',
    'Bungoma County',
    'Busia County',
    'Homa Bay County',
    'Migori County',
    'Kisii County',
    'Nairobi County',
    'Western Kenya',
    'Nyanza',
    'Kenya'
  ]
} as const;

export const DEFAULT_KEYWORDS = [
  'Ethasfish Farms',
  'Ethasfish Farms Nairobi',
  'Ethasfish Farms Kisumu',
  'Ethas Fish Farm',
  'Ethas Farms',
  'Ethasfish',
  'Nile tilapia Kenya',
  'fresh tilapia Nairobi',
  'fresh tilapia Kisumu',
  'buy tilapia online Kenya',
  'Lake Victoria tilapia',
  'tilapia fingerlings Kenya',
  'tilapia fingerlings Kakamega',
  'catfish fingerlings Kenya',
  'African catfish farming Kenya',
  'fish farming Kisumu',
  'fish farm Western Kenya',
  'fish hatchery Kenya',
  'floating fish feeds Kenya',
  'tilapia fish feed 25% crude protein',
  'aquaculture consultancy Kenya',
  'cage fish farming Lake Victoria',
  'pond fish farming Kenya',
  'M-Pesa fresh fish delivery Kisumu',
  'hormone-free tilapia Kenya'
];

export interface FaqItem {
  question: string;
  answer: string;
}

export function absoluteUrl(path = '/'): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return cleanPath === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}${cleanPath}`;
}

export function buildPageMetadata(opts: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  noIndex?: boolean;
  absoluteTitle?: boolean;
}): Metadata {
  const url = absoluteUrl(opts.path);
  const fullTitle = opts.absoluteTitle ? opts.title : `${opts.title} · ${SITE_NAME}`;

  return {
    title: opts.absoluteTitle ? { absolute: opts.title } : opts.title,
    description: opts.description,
    keywords: opts.keywords ? [...opts.keywords, ...DEFAULT_KEYWORDS.slice(0, 6)] : DEFAULT_KEYWORDS,
    alternates: {
      canonical: url
    },
    robots: opts.noIndex
      ? {
          index: false,
          follow: false,
          googleBot: { index: false, follow: false }
        }
      : {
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
    openGraph: {
      title: fullTitle,
      description: opts.description,
      url,
      siteName: SITE_NAME,
      locale: 'en_KE',
      type: 'website',
      images: [
        {
          url: '/opengraph-image',
          width: 1200,
          height: 630,
          alt: `${SITE_NAME} — Fresh Nile Tilapia, Fingerlings & Aquaculture in Kenya`
        }
      ]
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: opts.description,
      images: ['/twitter-image']
    }
  };
}

export const NOINDEX_ROBOTS: NonNullable<Metadata['robots']> = {
  index: false,
  follow: false,
  googleBot: {
    index: false,
    follow: false
  }
};

/* ========================= JSON-LD BUILDERS ========================= */

export function buildOrganizationSchema() {
  const sameAs = [
    process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK,
    process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM,
    process.env.NEXT_PUBLIC_SOCIAL_X,
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_URL
  ].filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u.trim())));

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['LocalBusiness', 'Organization'],
        '@id': `${CANONICAL_ORIGIN}/#organization`,
        name: BUSINESS_INFO.name,
        alternateName: [...BUSINESS_INFO.alternateName],
        url: CANONICAL_ORIGIN,
        ...(sameAs.length ? { sameAs } : {}),
        logo: {
          '@type': 'ImageObject',
          url: BUSINESS_INFO.logo,
          width: 512,
          height: 512
        },
        image: BUSINESS_INFO.ogImage,
        description: BUSINESS_INFO.description,
        slogan: 'Premium Nile Tilapia from Lake Victoria — Hormone-Free, Chemical-Free, Zero Plastic',
        telephone: BUSINESS_INFO.phonePrimary,
        email: BUSINESS_INFO.email,
        priceRange: 'KES',
        currenciesAccepted: 'KES',
        paymentAccepted: 'M-Pesa, Cash',
        hasMap: `https://maps.google.com/?q=${BUSINESS_INFO.geo.latitude},${BUSINESS_INFO.geo.longitude}`,
        address: {
          '@type': 'PostalAddress',
          ...BUSINESS_INFO.address
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: BUSINESS_INFO.geo.latitude,
          longitude: BUSINESS_INFO.geo.longitude
        },
        areaServed: BUSINESS_INFO.areasServed.map((name) => ({
          '@type': 'AdministrativeArea',
          name
        })),
        contactPoint: [
          {
            '@type': 'ContactPoint',
            telephone: BUSINESS_INFO.phonePrimary,
            contactType: 'sales',
            areaServed: 'KE',
            availableLanguage: ['English', 'Swahili']
          },
          {
            '@type': 'ContactPoint',
            telephone: BUSINESS_INFO.phoneSecondary,
            contactType: 'customer service',
            areaServed: 'KE',
            availableLanguage: ['English', 'Swahili']
          }
        ],
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
            opens: '07:00',
            closes: '18:00'
          },
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: 'Saturday',
            opens: '08:00',
            closes: '16:00'
          }
        ],
        knowsAbout: [
          'Nile Tilapia Farming in Kenya',
          'African Catfish Aquaculture in Kenya',
          'Certified Disease-Free Fish Fingerlings',
          'Lake Victoria Offshore Cage Farming',
          'Freshwater Pond Construction and Management',
          'Floating Fish Feeds (25% Crude Protein)',
          'Aquaculture Consultancy Kenya'
        ],
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Ethasfish Farms Aquaculture & Fresh Fish Catalog',
          itemListElement: [
            { '@type': 'OfferCatalog', name: 'Fresh Lake Victoria Whole & Filleted Nile Tilapia' },
            { '@type': 'OfferCatalog', name: 'Certified 3–5cm Nile Tilapia Fingerlings' },
            { '@type': 'OfferCatalog', name: '25% Crude Protein Floating Fish Feeds' },
            { '@type': 'OfferCatalog', name: 'Tilapia & African Catfish Aquaculture Consultancy' }
          ]
        }
      },
      {
        '@type': 'WebSite',
        '@id': `${CANONICAL_ORIGIN}/#website`,
        url: CANONICAL_ORIGIN,
        name: SITE_NAME,
        description: BUSINESS_INFO.description,
        inLanguage: 'en-KE',
        publisher: {
          '@id': `${CANONICAL_ORIGIN}/#organization`
        },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${CANONICAL_ORIGIN}/shop?type={search_term_string}`
          },
          'query-input': 'required name=search_term_string'
        }
      }
    ]
  };
}

export function buildBreadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path)
    }))
  };
}

export function buildFaqSchema(faqs: FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer
      }
    }))
  };
}

interface CatalogProductVariant {
  label: string;
  weight?: string;
  priceKsh: number;
  stock: number;
}

interface CatalogProduct {
  slug: string;
  name: string;
  type: string;
  description: string;
  imageUrl?: string | null;
  variants: CatalogProductVariant[];
}

const FALLBACK_CATALOG_PRODUCTS: CatalogProduct[] = [
  {
    slug: 'whole-tilapia',
    name: 'Whole Nile Tilapia (Lake Victoria)',
    type: 'whole',
    description:
      'Gutted and scaled fresh Nile Tilapia from Lake Victoria offshore cages in Kisumu. Hormone-free, chemical-free, and zero-plastic packed.',
    variants: [
      { label: '1kg', priceKsh: 380, stock: 50 }
    ]
  },
  {
    slug: 'filleted-tilapia',
    name: 'Filleted Nile Tilapia',
    type: 'fillet',
    description:
      'Boneless, cleaned Nile Tilapia fillets (~150g per fillet) ready for pan, grill, or oven.',
    variants: [
      { label: '1kg', priceKsh: 1500, stock: 60 }
    ]
  },
  {
    slug: 'tilapia-fingerlings',
    name: 'Certified Nile Tilapia Fingerlings (3–5cm)',
    type: 'fingerling',
    description:
      'Disease-free Nile Tilapia fingerlings (3–5cm) from our Kisumu hatchery for pond and Lake Victoria cage stocking, with catfish and mixed-farm stocking guidance.',
    variants: [
      { label: '100 pcs', priceKsh: 2000, stock: 5000 },
      { label: '500 pcs', priceKsh: 8500, stock: 5000 },
      { label: '1000 pcs', priceKsh: 15000, stock: 5000 }
    ]
  },
  {
    slug: 'tilapia-fish-feed',
    name: 'High-Protein Floating Fish Feed (25% Crude Protein)',
    type: 'feed',
    description:
      'Floating starter, grower, and finisher fish feed pellets formulated for Nile Tilapia and suitable for freshwater aquaculture in Kenya.',
    variants: [
      { label: 'Starter 25kg', priceKsh: 6000, stock: 200 },
      { label: 'Grower 25kg', priceKsh: 5000, stock: 200 },
      { label: 'Finisher 25kg', priceKsh: 4500, stock: 200 },
      { label: 'Bulk 50kg', priceKsh: 12000, stock: 100 }
    ]
  }
];

export function buildProductCatalogSchema(products: CatalogProduct[]) {
  const source = products.length > 0 ? products : FALLBACK_CATALOG_PRODUCTS;
  // Google's Product snippet guidelines require every Product to carry `offers`
  // (or review / aggregateRating). Quote-only items (consultancy, or products
  // whose variants have no price yet) can't be marked up as Product, otherwise
  // Search Console reports "Either offers, review, or aggregateRating should be
  // specified" and marks the whole item invalid.
  const sellable = source
    .filter((p) => p.type !== 'consultancy')
    .map((p) => ({ ...p, variants: p.variants.filter((v) => v.priceKsh > 0) }))
    .filter((p) => p.variants.length > 0);
  const priceValidUntil = `${new Date().getUTCFullYear() + 1}-12-31`;

  const shippingDetails = {
    '@type': 'OfferShippingDetails',
    shippingRate: {
      '@type': 'MonetaryAmount',
      value: 200,
      currency: 'KES'
    },
    shippingDestination: {
      '@type': 'DefinedRegion',
      addressCountry: 'KE'
    },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: {
        '@type': 'QuantitativeValue',
        minValue: 0,
        maxValue: 1,
        unitCode: 'DAY'
      },
      transitTime: {
        '@type': 'QuantitativeValue',
        minValue: 0,
        maxValue: 1,
        unitCode: 'DAY'
      }
    }
  };

  const returnPolicy = {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'KE',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: 1,
    merchantReturnLink: `${CANONICAL_ORIGIN}/delivery-refund-policy`
  };

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Ethasfish Farms Fish, Fingerlings & Aquaculture Catalog (Kenya)',
    url: `${CANONICAL_ORIGIN}/shop`,
    numberOfItems: sellable.length,
    itemListElement: sellable.map((product, index) => {
      const categoryUrl = `${CANONICAL_ORIGIN}/shop?type=${encodeURIComponent(product.type)}`;

      const variantOffers = product.variants.map((v) => ({
        '@type': 'Offer',
        name: `${product.name} — ${v.label}`,
        priceCurrency: 'KES',
        price: v.priceKsh,
        priceValidUntil,
        itemCondition: 'https://schema.org/NewCondition',
        availability:
          v.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: categoryUrl,
        seller: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        shippingDetails,
        hasMerchantReturnPolicy: returnPolicy
      }));

      // Variants are offers for the same product, not offers from multiple
      // merchants, so expose them as a plain Offer list instead of wrapping
      // them in an AggregateOffer (Google advises against AggregateOffer for
      // product variants).
      return {
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Product',
          '@id': `${CANONICAL_ORIGIN}/shop#${product.slug}`,
          name: product.name,
          description: product.description,
          sku: product.slug,
          image: product.imageUrl || BUSINESS_INFO.ogImage,
          url: categoryUrl,
          brand: {
            '@type': 'Brand',
            name: SITE_NAME
          },
          countryOfOrigin: {
            '@type': 'Country',
            name: 'Kenya'
          },
          category:
            product.type === 'fingerling'
              ? 'Aquaculture Fingerlings'
              : product.type === 'feed'
                ? 'Floating Fish Feeds'
                : 'Fresh Lake Victoria Fish',
          offers: variantOffers
        }
      };
    })
  };
}

export function buildServicesSchema() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': `${CANONICAL_ORIGIN}/services#hatchery`,
        name: 'Certified Fish Hatchery & Fingerlings Supply in Kenya',
        serviceType: 'Fish Hatchery and Fingerlings Production',
        description:
          'Disease-free 3–5cm Nile Tilapia fingerlings in batches of 100, 500, and 1,000+ from our Seme, Kisumu hatchery, plus stocking survival guidance for tilapia and catfish farmers across Kenya.',
        provider: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        areaServed: BUSINESS_INFO.areasServed.map((name) => ({
          '@type': 'AdministrativeArea',
          name
        })),
        url: `${CANONICAL_ORIGIN}/services#hatchery`,
        offers: {
          '@type': 'AggregateOffer',
          priceCurrency: 'KES',
          lowPrice: 2000,
          highPrice: 15000,
          url: `${CANONICAL_ORIGIN}/shop?type=fingerling`
        }
      },
      {
        '@type': 'Service',
        '@id': `${CANONICAL_ORIGIN}/services#feeds`,
        name: 'High-Protein Floating Fish Feeds Supply in Kenya',
        serviceType: 'Aquaculture Fish Feed Supply',
        description:
          '25% crude protein hormone-free and antibiotic-free floating starter, grower, and finisher pellets in 25kg, 50kg, and bulk bags for Nile Tilapia and freshwater catfish pond/cage farming in Kenya.',
        provider: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        areaServed: BUSINESS_INFO.areasServed.map((name) => ({
          '@type': 'AdministrativeArea',
          name
        })),
        url: `${CANONICAL_ORIGIN}/services#feeds`,
        offers: {
          '@type': 'AggregateOffer',
          priceCurrency: 'KES',
          lowPrice: 4500,
          highPrice: 12000,
          url: `${CANONICAL_ORIGIN}/shop?type=feed`
        }
      },
      {
        '@type': 'Service',
        '@id': `${CANONICAL_ORIGIN}/services#consultancy`,
        name: 'Aquaculture Consultancy for Tilapia & Catfish Farms in Kenya',
        serviceType: 'Commercial Aquaculture Consultancy',
        description:
          'End-to-end fish farming consultancy in Kenya covering site feasibility, pond and Lake Victoria cage design, tilapia and African catfish stocking density, feeding rations, water quality monitoring, and harvest market linkage.',
        provider: { '@id': `${CANONICAL_ORIGIN}/#organization` },
        areaServed: BUSINESS_INFO.areasServed.map((name) => ({
          '@type': 'AdministrativeArea',
          name
        })),
        url: `${CANONICAL_ORIGIN}/services#consultancy`
      }
    ]
  };
}

export function buildContactPageSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    name: 'Contact Ethasfish Farms Kenya',
    url: `${CANONICAL_ORIGIN}/contact`,
    description:
      'Contact Ethasfish Farms in Othany East, Seme, Kisumu County, Kenya via WhatsApp, phone, or email for fresh Nile tilapia, fingerlings, floating fish feeds, bulk hotel/restaurant supply, and tilapia & catfish aquaculture consultancy.',
    mainEntity: { '@id': `${CANONICAL_ORIGIN}/#organization` }
  };
}

/* ========================= AEO ANSWER-FIRST FAQS ========================= */

export const HOME_FAQS: FaqItem[] = [
  {
    question: 'What is Ethasfish Farms (also searched as Ethas Fish Farm or Ethas Farms)?',
    answer:
      'Ethasfish Farms (also referred to as Ethas Fish Farm or Ethas Farms, online at www.ethasfishfarms.com) is a sustainable Kenyan aquaculture business based at Othany East, Seme Sub-County, Kisumu County on the shores of Lake Victoria. We farm hormone-free Nile tilapia in offshore cages and freshwater ponds, operate a certified fingerling hatchery, supply 25% crude protein floating fish feeds, and provide tilapia and catfish aquaculture consultancy across Kisumu, Kakamega, Western Kenya, and Nairobi.'
  },
  {
    question: 'Where can I buy fresh Lake Victoria Nile tilapia online in Kenya?',
    answer:
      'You can order fresh, hormone-free Lake Victoria Nile tilapia directly online at www.ethasfishfarms.com/shop and pay securely via M-Pesa Paybill 4998292 (STK push or manual Paybill with your order number as the account). Ethasfish Farms harvests gutted whole tilapia and boneless fillets from our offshore cages in Othany East, Seme, Kisumu County, with same-day delivery across Kisumu and coordinated supply to Kakamega, Western Kenya, and Nairobi.'
  },
  {
    question: 'Does Ethasfish Farms supply fresh Lake Victoria tilapia in Nairobi and Kisumu?',
    answer:
      'Yes. Ethasfish Farms operates its Lake Victoria farm and hatchery in Othany East, Seme, Kisumu County and distributes fresh, hormone-free Nile tilapia to both Kisumu and Nairobi outlets, as well as Kakamega and Western Kenya. Order online at www.ethasfishfarms.com/shop with M-Pesa or contact +254 737 548998 / +254 712 696427 for Nairobi and wholesale hotel deliveries.'
  },
  {
    question: 'Does Ethasfish Farms supply farmers in Kakamega, Kisumu, and across Western Kenya?',
    answer:
      'Yes. From our hatchery and farm in Seme, Kisumu County, Ethasfish Farms supplies certified 3–5cm Nile tilapia fingerlings, 25% crude protein floating fish feeds, fresh tilapia, and pond/cage consultancy to farmers, cooperatives, hotels, and buyers in Kakamega, Vihiga, Siaya, Bungoma, Busia, Homa Bay, Kisumu, and Nairobi.'
  },
  {
    question: 'Does Ethasfish Farms support both tilapia and catfish farming in Kenya?',
    answer:
      'Yes. Ethasfish Farms operates a certified Nile tilapia hatchery supplying disease-free 3–5cm fingerlings and also provides end-to-end aquaculture consultancy, pond design, water quality training, and high-protein floating fish feeds for both Nile tilapia and African catfish farmers across Kenya.'
  },
  {
    question: 'How much do Nile tilapia fingerlings cost in Kenya at Ethasfish Farms?',
    answer:
      'Certified, disease-free 3–5cm Nile tilapia fingerlings from our Seme, Kisumu hatchery start at KSh 2,000 for 100 fingerlings (~KSh 20 each), KSh 8,500 for 500 fingerlings (~KSh 17 each), and KSh 15,000 for 1,000 fingerlings (~KSh 15 each), with bulk cooperative pricing and free 2-week survival guidance.'
  },
  {
    question: 'How does M-Pesa payment and delivery work for online fish orders?',
    answer:
      'Add your preferred whole tilapia, fillets, fingerlings, or fish feed bags to your cart, enter your delivery address and M-Pesa phone number at checkout, and pay via M-Pesa Paybill 4998292. You can approve the STK push prompt on your phone, or pay manually via M-Pesa → Lipa na M-Pesa → Pay Bill → Business No. 4998292 → Account No. = your order number (EF-XXXX-XXXX). Once confirmed, you receive an instant WhatsApp/SMS receipt and can track delivery live on our Track Order page.'
  }
];

export const SHOP_FAQS: FaqItem[] = [
  {
    question: 'What sizes and prices of fresh tilapia are available to order?',
    answer:
      'Fresh tilapia is sold by the kilogram: Whole gutted and scaled Nile tilapia is KSh 380 per kg (~380g per fish, about 2–3 fish per kg), and Boneless Filleted Tilapia (~150g per fillet, about 6–7 fillets per kg) is KSh 1,500 per kg. Certified 3–5cm fingerlings are KSh 2,000 for 100, KSh 8,500 for 500, and KSh 15,000 for 1,000; floating feeds are KSh 6,000 (Starter 25kg), KSh 5,000 (Grower 25kg), KSh 4,500 (Finisher 25kg), and KSh 12,000 (Bulk 50kg).'
  },
  {
    question: 'Can I order fish fingerlings and floating fish feeds in the same shop?',
    answer:
      'Yes. Use the category filters on our Shop page to order certified 3–5cm Nile tilapia fingerlings (100, 500, or 1,000+ batches) and 25% crude protein floating starter, grower, and finisher pellets in 25kg and 50kg bags, or request a tailored quote for tilapia and catfish farm consultancy.'
  },
  {
    question: 'Are Ethasfish floating fish feeds suitable for both tilapia and catfish ponds?',
    answer:
      'Our 25% crude protein floating pellets are formulated specifically for Nile tilapia starter, grower, and finisher stages and are also widely used alongside high-protein catfish feeding regimes in Kenyan pond systems. Because the pellets float, farmers can visually monitor intake and eliminate wasted feed.'
  },
  {
    question: 'How much is delivery and can I pick up from the farm?',
    answer:
      'Standard same-day delivery across Kisumu County is KSh 200. For Kakamega, Vihiga, Siaya, Bungoma, Busia, Homa Bay, Nairobi, wholesale hotel orders, or oxygenated fingerling transport across Western Kenya, message us on WhatsApp for scheduled dispatch. You can also collect orders directly at our Othany East, Seme farm Monday to Saturday.'
  },
  {
    question: 'How long does fresh tilapia stay fresh after delivery?',
    answer:
      'All fish is harvested and processed on the day of dispatch. Keep chilled tilapia refrigerated and cook within 48 hours for peak freshness, or freeze immediately upon arrival for up to 3 months without losing flavour or texture.'
  }
];

export const SERVICES_FAQS: FaqItem[] = [
  {
    question: 'How do I start a profitable tilapia or catfish farm in Kenya?',
    answer:
      'Start with a professional site and water feasibility assessment, choose the right system (freshwater earthen/lined ponds or Lake Victoria cages), stock certified disease-free fingerlings at optimal density (4–6.67 fish/m² for tilapia), and feed floating high-protein pellets on a measured ration. Ethasfish Farms guides you through every stage from design to harvest.'
  },
  {
    question: 'What is included in Ethasfish Farms aquaculture consultancy?',
    answer:
      'Our aquaculture consultancy covers site assessment and feasibility studies, pond and offshore cage engineering, tilapia and African catfish stocking density plans, feed conversion budgeting, water quality testing (temperature, pH, dissolved oxygen), biosecurity training, and harvest market linkage.'
  },
  {
    question: 'How are your hatchery fingerlings prepared for safe transport across Kenya?',
    answer:
      'We select healthy broodstock, incubate eggs in controlled hatchery tanks, grade fingerlings to uniform 3–5cm size, and condition them before oxygenated bag packaging. Every fingerling order includes free survival and acclimation guidance for the critical first two weeks after stocking.'
  },
  {
    question: 'What growth rate can farmers expect with 25% crude protein floating pellets?',
    answer:
      'In well-managed greened ponds or Lake Victoria cages with proper water quality and stocking density, Nile tilapia fed our 25% crude protein floating pellets consistently achieve up to 100g growth within the first 3 months and reach premium 450g+ market weight in 7 to 10 months.'
  },
  {
    question: 'Do you supply bulk fingerlings and feeds for cooperatives, NGOs, and schools?',
    answer:
      'Yes. Ethasfish Farms partners with aquaculture cooperatives, youth and women farming groups, schools, and commercial pond/cage farms across Kisumu, Kakamega, Vihiga, Siaya, Bungoma, Busia, Homa Bay, and nationwide with discounted bulk rates on 1,000+ fingerling batches, 50kg/bulk feed orders, and on-site technical training.'
  }
];

export const FARM_FAQS: FaqItem[] = [
  {
    question: 'Where is Ethasfish Farms located in Kenya?',
    answer:
      'Ethasfish Farms is located at Othany East in Seme Sub-County, Kisumu County, Kenya, right along the shoreline of Lake Victoria. We operate both offshore lake cages and managed freshwater production and hatchery ponds on site.'
  },
  {
    question: 'What is the difference between Lake Victoria cage farming and freshwater pond farming?',
    answer:
      'Offshore cage farming places floating net cages directly in Lake Victoria, where continuous natural water exchange keeps Nile tilapia active, clean-tasting, and firm. Freshwater pond farming gives our team tight control over greened water plankton, nursery rearing, and broodstock/fingerling production. We use both systems to guarantee year-round quality.'
  },
  {
    question: 'How long does it take to raise Nile tilapia from fingerling to harvest?',
    answer:
      'At Ethasfish Farms, 3–5cm fingerlings are reared patiently for 7 to 10 months without synthetic growth hormones. This natural grow-out timeline produces ~450g+ whole tilapia with superior meat firmness compared to rushed, chemically accelerated fish.'
  },
  {
    question: 'What are the nutrition facts for Lake Victoria Nile tilapia?',
    answer:
      'A 100g serving of Ethasfish Nile tilapia provides 26g of high-quality lean protein, 54mcg of selenium, 380mg of potassium, 204mg of phosphorus, 1.7mcg of vitamin B12, only 96 calories, and 2.3g of total fat—making it ideal for heart health, muscle recovery, and growing children.'
  },
  {
    question: 'Can farmers, students, or buyers visit Ethasfish Farms in Seme, Kisumu?',
    answer:
      'Yes. We welcome scheduled farm visits, learning tours for tilapia and catfish farmers, and direct farm-gate pickups at Othany East, Seme Monday to Friday (7:00am–6:00pm) and Saturday (8:00am–4:00pm). Contact us via WhatsApp or phone ahead of your visit to book a guided tour.'
  }
];

export const CONTACT_FAQS: FaqItem[] = [
  {
    question: 'What is the fastest way to reach Ethasfish Farms for orders or aquaculture enquiries?',
    answer:
      'The fastest way to reach our team is via WhatsApp or phone on +254 737 548998 / +254 712 696427, or email info@ethasfarms.co.ke. During business hours (Monday–Friday 7:00am–6:00pm and Saturday 8:00am–4:00pm EAT), we typically respond within 1 hour.'
  },
  {
    question: 'Do you offer wholesale tilapia supply for hotels, restaurants, and fish vendors in Kenya?',
    answer:
      'Yes. We supply consistent weekly and standing bulk orders of gutted whole tilapia and boneless tilapia fillets to hotels, restaurants, caterers, and retail outlets in Kisumu, Nairobi, and Western Kenya with volume pricing and scheduled cold-chain dispatch.'
  },
  {
    question: 'How do I request a quote for tilapia or catfish aquaculture consultancy?',
    answer:
      'Select "Consultancy" in our contact form or message us on WhatsApp with your county, water source, target species (Nile tilapia or African catfish), and planned pond or cage size. Our aquaculture specialists will prepare a tailored scope and quote.'
  },
  {
    question: 'Can I pick up fresh fish, fingerlings, or feed bags directly from your farm?',
    answer:
      'Yes. Farm-gate pickup is available at Othany East, Seme Sub-County, Kisumu County during opening hours. For live fingerling pickups, please book in advance so our hatchery team grades, conditions, and oxygen-packs your batch right before you arrive.'
  }
];

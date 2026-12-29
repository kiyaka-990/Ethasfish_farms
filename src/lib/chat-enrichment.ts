// Turns a chatbot answer into a rich payload for the storefront widget:
// live product cards (with photos, variants and add-to-cart ids), image /
// video galleries for visual questions, follow-up actions and suggestion chips.
// Everything is derived from the live catalog + Media library - nothing is
// hardcoded, so admin price/photo changes show up within the 30s bot cache.

import { getBotContext, detectGalleryRequest, productTypeFromMessage, type BotContext } from './chatbot';
import type { ChatAction, ChatGalleryItem, ChatProductCard, ChatRich } from './chat-types';

const WHATSAPP = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '254712696427';

const ACTIONS = {
  shop: (label = 'Shop now'): ChatAction => ({ label, href: '/shop', icon: 'shop', style: 'primary' }),
  services: (): ChatAction => ({ label: 'Explore services', href: '/services', icon: 'services' }),
  track: (): ChatAction => ({ label: 'Track order', href: '/track', icon: 'track' }),
  policy: (): ChatAction => ({ label: 'Delivery & refund policy', href: '/delivery-refund-policy', icon: 'policy' }),
  contact: (label = 'Contact & directions'): ChatAction => ({ label, href: '/contact', icon: 'map' }),
  farm: (): ChatAction => ({ label: 'Visit our farm page', href: '/farm', icon: 'farm' }),
  payHelp: (): ChatAction => ({ label: 'How to pay', message: 'How do I pay?', icon: 'chat' }),
  whatsapp: (text = "Hi Ethasfish Farms, I'd like some help."): ChatAction => ({
    label: 'WhatsApp us',
    href: `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`,
    icon: 'whatsapp',
    style: 'whatsapp'
  }),
  call: (): ChatAction => ({ label: 'Call +254 737 548998', href: 'tel:+254737548998', icon: 'phone' }),
  mail: (): ChatAction => ({ label: 'Email us', href: 'mailto:info@ethasfarms.co.ke', icon: 'mail' })
} satisfies Record<string, (...args: any[]) => ChatAction>;

const FISH_TYPES = ['whole', 'fillet'];
const SERVICE_TYPES = ['fingerling', 'feed', 'consultancy'];

const SUGGESTIONS: Record<string, string[]> = {
  default: ['Show me photos of your fish', 'What are the prices?', 'How do I order?', 'Do you deliver?'],
  gallery: ['What are the prices?', 'How do I order?', 'Do you deliver?', 'Talk to a human'],
  price: ['How do I order?', 'How do I pay?', 'Do you deliver?', 'Show me photos of fish'],
  catalog: ['What are the prices?', 'How do I order?', 'Show me photos of fish', 'Do you deliver?'],
  stock: ['What are the prices?', 'How do I order?', 'Do you deliver?', 'Talk to a human'],
  order: ['How do I pay?', 'Do you deliver?', 'Show me your products', 'Talk to a human'],
  payment: ['How do I order?', 'Do you deliver?', 'Track my order', 'Talk to a human'],
  delivery: ['How do I order?', 'How do I pay?', 'Where are you located?', 'Talk to a human'],
  location: ['Do you deliver?', 'Show me photos of the farm', 'How do I order?', 'Talk to a human'],
  hours: ['Do you deliver?', 'How do I order?', 'Where are you located?', 'Talk to a human'],
  contact: ['Show me your products', 'What are the prices?', 'Do you deliver?', 'How do I order?'],
  human: ['What are the prices?', 'Do you deliver?', 'How do I order?', 'Where are you located?'],
  complaint: ['Talk to a human', 'Track my order', 'Delivery & refund policy'],
  refund: ['Talk to a human', 'Track my order', 'Do you deliver?'],
  bulk: ['Show me fingerlings', 'Talk to a human', 'Do you deliver?'],
  services: ['Tell me about hatchery & fingerlings', 'Tell me about fish feeds', 'Tell me about aquaculture consultancy', 'How do I order?'],
  promotion: ['Show me your products', 'What are the prices?', 'How do I order?', 'Do you deliver?'],
  track: ['Talk to a human', 'Do you deliver?', 'How do I pay?'],
  about: ['Show me photos of the farm', 'What are the prices?', 'Do you deliver?', 'Talk to a human'],
  nutrition: ['Show me your products', 'What are the prices?', 'How do I order?'],
  menu: ['Show me photos of your fish', 'What are the prices?', 'How do I order?', 'Do you deliver?']
};

function suggestionsFor(topic: string): string[] {
  const key = topic.startsWith('faq-') || topic === 'farming' || topic === 'sustainability' ? 'about' : topic;
  return SUGGESTIONS[key] || SUGGESTIONS.default;
}

function inferTopic(message: string, intent: string): { topic: string; type?: string } {
  const m = message.toLowerCase();
  const gallery = detectGalleryRequest(message);
  if (gallery || intent === 'gallery') return { topic: 'gallery', type: gallery?.type };
  const type = productTypeFromMessage(message);
  if (intent && intent !== 'ai' && intent !== 'unknown') {
    return { topic: intent.startsWith('faq:') ? `faq-${intent.slice(4)}` : intent, type };
  }

  // Sales-agent path (intent === 'ai') or unmatched question: infer from words.
  if (/\b(?:price|prices|cost|how much|ksh|shillings?|rate|charge)\b/.test(m)) return { topic: 'price', type };
  if (/\b(?:deliver|delivery|shipping|ship|dispatch|pickup|pick up)\b/.test(m)) return { topic: 'delivery', type };
  if (/\b(?:pay|payment|mpesa|m-pesa|paybill|stk)\b/.test(m)) return { topic: 'payment', type };
  if (/\b(?:track|status|where.*order|my order)\b/.test(m)) return { topic: 'track', type };
  if (/\b(?:order|buy|purchase|checkout|cart)\b/.test(m)) return { topic: 'order', type };
  if (/\b(?:bulk|wholesale|restaurant|hotel|cooperative|co-op|reseller|supplier)\b/.test(m)) return { topic: 'bulk', type };
  if (/\b(?:refund|cancel|return policy|return|exchange)\b/.test(m)) return { topic: 'refund', type };
  if (/\b(?:promo|promotion|offer|discount|deal|sale)\b/.test(m)) return { topic: 'promotion', type };
  if (/\b(?:service|services|hatchery|feeds?|consult(?:ancy|ing)?|training|advisory)\b/.test(m)) return { topic: 'services', type };
  if (/\b(?:stock|available|in stock)\b/.test(m)) return { topic: 'stock', type };
  if (/\b(?:product|products|catalog|catalogue|sell|range|menu)\b/.test(m)) return { topic: 'catalog', type };
  if (/\b(?:hours?|open|close|closing)\b/.test(m)) return { topic: 'hours', type };
  if (/\b(?:location|where|address|directions?|find you)\b/.test(m)) return { topic: 'location', type };
  if (/\b(?:human|person|agent|whatsapp|contact|phone|call|email)\b/.test(m)) return { topic: 'contact', type };
  return { topic: 'general', type };
}

function selectProducts(ctx: BotContext, topic: string, type: string | undefined, message: string): ChatProductCard[] {
  const m = message.toLowerCase();
  const explicitType = type || productTypeFromMessage(message);
  if (explicitType) {
    const exact = ctx.products.filter(p => p.type === explicitType);
    if (exact.length) return exact;
  }

  const fishMention = /\b(?:fish|tilapia|seafood)\b/.test(m) && !/\b(?:fingerlings?|feeds?|pellets?|consult(?:ancy|ing)?)\b/.test(m);

  if (topic === 'gallery') {
    const g = detectGalleryRequest(message);
    if (g?.kind === 'farm') return [];
    if (g?.kind === 'all') return ctx.products;
    return ctx.products.filter(p => FISH_TYPES.includes(p.type) || p.type === 'fingerling');
  }
  if (['price', 'stock', 'catalog', 'minimum_order'].includes(topic)) {
    return fishMention ? ctx.products.filter(p => FISH_TYPES.includes(p.type)) : ctx.products;
  }
  if (topic === 'promotion') {
    return ctx.products.filter(p => FISH_TYPES.includes(p.type));
  }
  if (topic === 'services') {
    return ctx.products.filter(p => SERVICE_TYPES.includes(p.type));
  }
  if (topic === 'menu') return [];
  if (fishMention && ['order', 'payment', 'delivery', 'bulk', 'refund', 'track', 'general', 'about', 'farming', 'nutrition'].includes(topic)) {
    return ctx.products.filter(p => FISH_TYPES.includes(p.type));
  }
  if (topic.startsWith('faq-')) {
    if (/\b(?:fingerlings?|hatcher(?:y|ies))\b/.test(m)) return ctx.products.filter(p => p.type === 'fingerling');
    if (/\b(?:feeds?|pellets?)\b/.test(m)) return ctx.products.filter(p => p.type === 'feed');
    if (/\b(?:consult(?:ancy|ing)?|advisory)\b/.test(m)) return ctx.products.filter(p => p.type === 'consultancy');
    if (fishMention) return ctx.products.filter(p => FISH_TYPES.includes(p.type));
  }
  return [];
}

function selectGallery(ctx: BotContext, message: string, topic: string, selected: ChatProductCard[]): ChatGalleryItem[] {
  const g = detectGalleryRequest(message);
  if (!g && topic !== 'gallery') return [];
  const kind = g?.kind ?? 'fish';
  const items: ChatGalleryItem[] = [];
  const seen = new Set<string>();
  const push = (item: ChatGalleryItem) => {
    if (!item.url || seen.has(item.url)) return;
    seen.add(item.url);
    items.push(item);
  };
  const addProduct = (p: ChatProductCard) => {
    if (p.imageUrl) push({ url: p.imageUrl, kind: 'image', alt: `${p.name} — Ethasfish Farms`, caption: p.name });
    if (p.videoUrl) push({ url: p.videoUrl, kind: 'video', alt: `${p.name} video — Ethasfish Farms`, caption: `${p.name} — video` });
  };
  const addMedia = () => {
    for (const media of ctx.media) {
      const isVideo = media.kind === 'video';
      push({
        url: media.url,
        kind: isVideo ? 'video' : 'image',
        alt: media.alt || (isVideo ? 'Ethasfish Farms video' : 'Fresh Nile Tilapia from Ethasfish Farms'),
        caption: isVideo ? 'Ethasfish Farms video' : media.alt || 'Fresh Nile Tilapia — Ethasfish Farms'
      });
    }
  };

  if (kind === 'farm') {
    addMedia();
    for (const p of ctx.products) {
      if (p.videoUrl) push({ url: p.videoUrl, kind: 'video', alt: `${p.name} video — Ethasfish Farms`, caption: `${p.name} — video` });
    }
    return items;
  }

  // Lead with real Media-library photos/clips, then product images/videos.
  if (kind === 'fish' || kind === 'all') addMedia();
  const products = selected.length
    ? selected
    : ctx.products.filter(p => FISH_TYPES.includes(p.type) || p.type === 'fingerling');
  products.forEach(addProduct);
  if (kind === 'product' && g?.type === 'whole') addMedia();
  return items;
}

function buildActions(topic: string, type: string | undefined, message: string): ChatAction[] {
  const m = message.toLowerCase();
  const actions: ChatAction[] = [];
  const seen = new Set<string>();
  const add = (a: ChatAction) => {
    const key = a.label + '|' + (a.href || a.message || '');
    if (seen.has(key)) return;
    seen.add(key);
    actions.push(a);
  };

  const fishMention = /\b(?:fish|tilapia|seafood|fillet)\b/.test(m) && !/\b(?:fingerlings?|feeds?|consult(?:ancy|ing)?)\b/.test(m);
  const farmType = ['fingerling', 'feed', 'consultancy'];
  const isFarmProduct = !!type && farmType.includes(type);

  switch (topic) {
    case 'order':
      add(ACTIONS.shop());
      add(ACTIONS.payHelp());
      break;
    case 'payment':
    case 'payment_issue':
      add(ACTIONS.shop());
      add(ACTIONS.track());
      add(ACTIONS.whatsapp('Hi Ethasfish Farms, I need help with an M-Pesa payment.'));
      break;
    case 'delivery':
      add(ACTIONS.shop());
      add(ACTIONS.whatsapp("Hi Ethasfish Farms, I'd like to arrange delivery outside Kisumu County."));
      break;
    case 'location':
      add(ACTIONS.contact());
      add(ACTIONS.whatsapp('Hi Ethasfish Farms, please share directions to the farm.'));
      break;
    case 'hours':
      add(ACTIONS.contact());
      add(ACTIONS.whatsapp());
      break;
    case 'contact':
      add(ACTIONS.whatsapp());
      add(ACTIONS.call());
      add(ACTIONS.mail());
      break;
    case 'human':
    case 'complaint':
      add(ACTIONS.whatsapp(topic === 'complaint' ? 'Hi Ethasfish Farms, I need help with an order.' : undefined));
      add(ACTIONS.call());
      break;
    case 'track':
      add(ACTIONS.track());
      add(ACTIONS.whatsapp('Hi Ethasfish Farms, I need help tracking my order.'));
      break;
    case 'services':
      add(ACTIONS.services());
      add(ACTIONS.shop(isFarmProduct ? 'View pricing' : 'Shop now'));
      break;
    case 'bulk':
      add(ACTIONS.whatsapp('Hi Ethasfish Farms, I would like a bulk/wholesale quote.'));
      add(ACTIONS.services());
      break;
    case 'refund':
      add(ACTIONS.policy());
      add(ACTIONS.whatsapp('Hi Ethasfish Farms, I need help with an order.'));
      break;
    case 'promotion':
      add(ACTIONS.shop('Shop the offer'));
      break;
    case 'gallery': {
      const g = detectGalleryRequest(message);
      if (g?.kind === 'farm') {
        add(ACTIONS.contact('Plan a visit'));
        add(ACTIONS.whatsapp('Hi Ethasfish Farms, I would like to visit the farm.'));
      } else if (isFarmProduct) {
        add(ACTIONS.shop('Shop now'));
        add(ACTIONS.services());
      } else {
        add(ACTIONS.shop('Buy fresh tilapia'));
        add(ACTIONS.services());
      }
      break;
    }
    case 'price':
    case 'stock':
    case 'catalog':
    case 'minimum_order':
      add(ACTIONS.shop());
      if (isFarmProduct) add(ACTIONS.services());
      else if (fishMention || topic !== 'price') add(ACTIONS.whatsapp('Hi Ethasfish Farms, I have a question about your products.'));
      break;
    case 'about':
    case 'farming':
    case 'sustainability':
      add(ACTIONS.farm());
      add(ACTIONS.shop());
      break;
    case 'nutrition':
      add(ACTIONS.shop());
      add(ACTIONS.track());
      break;
    case 'guarantee':
    case 'international':
    case 'careers':
      add(ACTIONS.whatsapp());
      add(ACTIONS.services());
      break;
    case 'menu':
      break;
    case 'greeting':
    case 'thanks':
    case 'bye':
    case 'joke':
    case 'smalltalk':
    case 'bot_identity':
      add(ACTIONS.shop());
      break;
    default:
      add(ACTIONS.shop());
      add(ACTIONS.whatsapp());
      break;
  }
  return actions.slice(0, 4);
}

export async function buildChatEnrichment(input: { message: string; reply: string; intent?: string }): Promise<ChatRich | undefined> {
  try {
    const ctx = await getBotContext();
    const { topic, type } = inferTopic(input.message, input.intent || 'ai');
    const selected = selectProducts(ctx, topic, type, input.message);
    const gallery = selectGallery(ctx, input.message, topic, selected);
    const actions = buildActions(topic, type, input.message);
    const suggestions = suggestionsFor(topic);

    const rich: ChatRich = { topic };
    if (selected.length) rich.products = selected;
    if (gallery.length) rich.gallery = gallery;
    if (actions.length) rich.actions = actions;
    if (suggestions.length) rich.suggestions = suggestions;
    return rich;
  } catch (error) {
    console.error('Chat enrichment failed:', error);
    return undefined;
  }
}

// Kept exported for tests or future API routes that want to format a card's
// headline price the same way the widget does.
export function productPriceFrom(product: ChatProductCard): string {
  const prices = product.variants.filter(v => v.priceKsh > 0).map(v => v.priceKsh);
  return prices.length ? `From KSh ${Math.min(...prices).toLocaleString('en-KE')}` : 'Request a quote';
}

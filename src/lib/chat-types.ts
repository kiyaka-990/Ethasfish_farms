// Shared contract between the chatbot API and the storefront ChatWidget.
// `reply` stays a plain string so conversation history, logging and the
// LLM sales agent keep working exactly as before; `rich` layers structured
// product cards, media galleries and follow-up actions on top.

export interface ChatVariant {
  id: string;
  label: string;
  weight: string;
  pieces: number;
  perItem: string | null;
  priceKsh: number;
  stock: number;
}

export interface ChatProductCard {
  id: string;
  slug: string;
  name: string;
  type: string;
  description: string;
  badge: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  variants: ChatVariant[];
}

export interface ChatGalleryItem {
  url: string;
  alt: string;
  kind: 'image' | 'video';
  caption?: string;
}

export type ChatActionIcon =
  | 'shop'
  | 'whatsapp'
  | 'track'
  | 'phone'
  | 'mail'
  | 'map'
  | 'services'
  | 'policy'
  | 'chat'
  | 'images'
  | 'farm'
  | 'sparkles';

export interface ChatAction {
  label: string;
  href?: string;
  message?: string;
  icon?: ChatActionIcon;
  style?: 'primary' | 'whatsapp' | 'ghost';
}

export interface ChatRich {
  topic?: string;
  products?: ChatProductCard[];
  gallery?: ChatGalleryItem[];
  actions?: ChatAction[];
  suggestions?: string[];
}

export interface ChatApiResponse {
  reply: string;
  intent?: string;
  rich?: ChatRich;
}

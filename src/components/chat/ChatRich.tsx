'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  Fish,
  Image as ImageIcon,
  Leaf,
  Mail,
  MapPin,
  Maximize2,
  MessageCircle,
  MessageSquare,
  PackageSearch,
  Phone,
  Play,
  Plus,
  ShoppingBag,
  Sparkles,
  X
} from 'lucide-react';
import type {
  ChatAction,
  ChatActionIcon,
  ChatGalleryItem,
  ChatProductCard,
  ChatRich,
  ChatVariant
} from '@/lib/chat-types';

const WA_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '254712696427';

function ksh(n: number) {
  return `KSh ${n.toLocaleString('en-KE')}`;
}

// Image with a subtle shimmer while loading and a fish placeholder if the
// remote photo can't be fetched (slow mobile network, deleted media, etc.).
function ChatImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    if (img.complete) setStatus(img.naturalWidth > 0 ? 'loaded' : 'error');
  }, [src]);

  if (status === 'error') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[var(--accent)]/20 to-[var(--bg-secondary)]">
        <Fish className="h-8 w-8 text-[var(--accent)]/55" />
      </div>
    );
  }

  return (
    <>
      {status === 'loading' && (
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-gradient-to-br from-[var(--accent)]/15 via-[var(--surface)] to-[var(--bg-secondary)]"
        />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setStatus('loaded')}
        onError={() => setStatus('error')}
        className={`${className || ''} ${status === 'loaded' ? 'opacity-100' : 'opacity-0'} transition-opacity duration-500`}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Safe, tiny markdown renderer (bold *text*, _italic_, `code`, links, bullets)
// Built from React nodes instead of dangerouslySetInnerHTML so admin-edited
// FAQs / promotions can never inject markup into the chat.
// ---------------------------------------------------------------------------

const INLINE_TOKEN = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`|https?:\/\/[^\s)]+)/g;

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  INLINE_TOKEN.lastIndex = 0;
  let key = 0;

  while ((match = INLINE_TOKEN.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key++} className="font-semibold text-primary">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<strong key={key++} className="font-semibold text-primary">{token.slice(1, -1)}</strong>);
    } else if (token.startsWith('_') && token.endsWith('_')) {
      nodes.push(<em key={key++} className="italic text-secondary">{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={key++} className="rounded-md bg-[var(--surface)] px-1 py-0.5 font-mono text-[12px] text-primary">
          {token.slice(1, -1)}
        </code>
      );
    } else if (/^https?:\/\//.test(token)) {
      nodes.push(
        <a
          key={key++}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)] break-all"
        >
          {token}
        </a>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export function RichText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-0.5" aria-hidden="true" />;
        const bullet = line.match(/^([•\-–]|✓|✗)\s+(.*)$/);
        if (bullet) {
          const marker = bullet[1];
          const isTick = marker === '✓';
          const isCross = marker === '✗';
          return (
            <div key={i} className="flex gap-2">
              <span
                aria-hidden="true"
                className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${
                  isTick ? 'bg-emerald-500' : isCross ? 'bg-rose-500' : 'bg-[var(--accent)]'
                }`}
              />
              <span className="min-w-0 flex-1">{renderInline(bullet[2])}</span>
            </div>
          );
        }
        return <p key={i} className="leading-relaxed">{renderInline(line)}</p>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Product cards
// ---------------------------------------------------------------------------

export function ChatProductCardView({
  product,
  onAdd
}: {
  product: ChatProductCard;
  onAdd: (product: ChatProductCard, variant: ChatVariant) => void;
}) {
  const firstAvailable = product.variants.findIndex(v => v.priceKsh > 0 && v.stock > 0);
  const [selected, setSelected] = useState(firstAvailable >= 0 ? firstAvailable : 0);
  const variant = product.variants[selected] || product.variants[0];
  const isQuote = !variant || variant.priceKsh <= 0;
  const soldOut = !!variant && variant.stock <= 0;

  return (
    <article className="group flex w-[230px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-tertiary)] shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--accent)]/40 hover:shadow-lg">
      <div className="relative h-28 w-full overflow-hidden bg-gradient-to-br from-[var(--accent)]/20 to-[var(--bg-secondary)]">
        {product.imageUrl ? (
          <ChatImage
            src={product.imageUrl}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Fish className="h-8 w-8 text-[var(--accent)]/60" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
        {product.badge && (
          <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-white backdrop-blur-sm">
            {product.badge}
          </span>
        )}
        {product.videoUrl && (
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur-sm">
            <Play className="h-2.5 w-2.5 fill-current" /> Video
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3">
        <h4 className="line-clamp-1 font-display text-[13.5px] font-semibold leading-tight text-primary">{product.name}</h4>

        <div className="mt-1 flex min-w-0 items-baseline gap-1.5">
          {isQuote ? (
            <span className="text-[12px] font-semibold text-[var(--accent)]">Quote on request</span>
          ) : (
            <>
              <span className="shrink-0 text-[15px] font-bold text-primary">{ksh(variant.priceKsh)}</span>
              {variant.perItem && (
                <span className="truncate text-[10px] text-muted" title={variant.perItem}>{variant.perItem}</span>
              )}
            </>
          )}
        </div>

        {product.variants.length > 1 ? (
          <div className="chat-scroll -mx-0.5 mt-2 flex gap-1 overflow-x-auto px-0.5 pb-1">
            {product.variants.map((v, idx) => {
              const unavailable = v.priceKsh <= 0 || v.stock <= 0;
              const active = idx === selected;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelected(idx)}
                  disabled={unavailable}
                  aria-pressed={active}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-1 text-[10px] font-medium transition-colors ${
                    active
                      ? 'border-transparent bg-gradient-to-r from-[var(--accent-light)] to-[var(--accent)] text-white shadow-sm'
                      : 'border-[var(--border-color)] text-secondary hover:border-[var(--accent)]/50 hover:text-[var(--accent)]'
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        ) : (
          variant && (
            <p className="mt-1 truncate text-[10px] text-muted">
              {variant.label}
              {!soldOut && variant.stock > 0 && variant.stock < 10 ? ` · only ${variant.stock} left` : ''}
            </p>
          )
        )}

        <div className="mt-auto flex items-center gap-1.5 pt-2.5">
          {isQuote ? (
            <a
              href={`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`Hi Ethasfish Farms, I'd like a quote for ${product.name}.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[var(--accent-light)] to-[var(--accent)] px-2.5 py-2 text-[11.5px] font-semibold text-white shadow-sm transition hover:opacity-95"
            >
              <MessageCircle className="h-3.5 w-3.5" /> Request quote
            </a>
          ) : (
            <button
              type="button"
              disabled={soldOut}
              onClick={() => variant && onAdd(product, variant)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-[var(--accent-light)] to-[var(--accent)] px-2.5 py-2 text-[11.5px] font-semibold text-white shadow-sm transition hover:opacity-95 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {soldOut ? (
                'Out of stock'
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Add · {ksh(variant.priceKsh)}</span>
                </>
              )}
            </button>
          )}
          <Link
            href={`/shop#${product.slug}`}
            aria-label={`View ${product.name} in the shop`}
            title="View in shop"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-color)] text-secondary transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Galleries
// ---------------------------------------------------------------------------

export function GalleryGrid({
  items,
  onOpen
}: {
  items: ChatGalleryItem[];
  onOpen: (items: ChatGalleryItem[], index: number) => void;
}) {
  const count = items.length;
  return (
    <div className={`grid gap-1.5 ${count === 1 ? 'grid-cols-1' : 'grid-cols-2'} ${count >= 3 ? 'auto-rows-[104px]' : ''}`}>
      {items.map((item, i) => {
        const large = count >= 3 && i === 0;
        return (
          <button
            key={item.url}
            type="button"
            onClick={() => onOpen(items, i)}
            aria-label={`Open ${item.kind === 'video' ? 'video' : 'photo'}: ${item.caption || item.alt}`}
            className={`group relative overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface)] text-left shadow-sm transition-all duration-300 hover:border-[var(--accent)]/50 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              large
                ? 'col-span-2 row-span-2'
                : count === 1
                  ? 'aspect-[16/10]'
                  : count === 2
                    ? 'aspect-[4/3]'
                    : 'h-full min-h-[104px]'
            }`}
          >
            {item.kind === 'video' ? (
              <video src={item.url} className="h-full w-full object-cover" muted playsInline preload="metadata" />
            ) : (
              <ChatImage
                src={item.url}
                alt={item.alt}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            )}
            <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0" />
            {item.kind === 'video' && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/40 backdrop-blur-sm transition-transform duration-300 group-hover:scale-110">
                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                </span>
              </span>
            )}
            <span
              className={`pointer-events-none absolute inset-x-0 bottom-0 line-clamp-1 px-2 pb-1.5 font-medium text-white drop-shadow ${
                large ? 'text-[11.5px]' : 'text-[10px]'
              }`}
            >
              {item.caption || item.alt}
            </span>
            <span className="pointer-events-none absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-black/40 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100">
              <Maximize2 className="h-3 w-3" />
            </span>
          </button>
        );
      })}
    </div>
  );
}

function LightboxMedia({ item }: { item: ChatGalleryItem }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex h-64 w-[min(88vw,560px)] flex-col items-center justify-center gap-3 rounded-2xl border border-white/15 bg-white/5 p-6 text-center text-white/80">
        <ImageIcon className="h-10 w-10 opacity-70" />
        <span className="text-sm font-medium">Preview unavailable right now</span>
        <span className="max-w-xs text-xs text-white/55">{item.caption || item.alt}</span>
      </div>
    );
  }

  if (item.kind === 'video') {
    return (
      <video
        key={item.url}
        src={item.url}
        controls
        autoPlay
        playsInline
        onError={() => setFailed(true)}
        className="max-h-[78vh] w-auto max-w-[92vw] rounded-2xl bg-black shadow-2xl ring-1 ring-white/15"
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={item.url}
      src={item.url}
      alt={item.alt}
      onError={() => setFailed(true)}
      className="max-h-[78vh] w-auto max-w-[92vw] rounded-2xl object-contain shadow-2xl ring-1 ring-white/15"
    />
  );
}

export function GalleryLightbox({
  items,
  index,
  onClose,
  onIndex
}: {
  items: ChatGalleryItem[];
  index: number;
  onClose: () => void;
  onIndex: (index: number) => void;
}) {
  const item = items[index];
  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/88 p-4 backdrop-blur-md animate-fade-up"
      style={{ animationDuration: '180ms' }}
      role="dialog"
      aria-modal="true"
      aria-label="Photo and video viewer"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close viewer"
        className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
      >
        <X className="h-5 w-5" />
      </button>

      {items.length > 1 && (
        <>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onIndex((index - 1 + items.length) % items.length);
            }}
            aria-label="Previous"
            className="absolute left-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 sm:left-6"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onIndex((index + 1) % items.length);
            }}
            aria-label="Next"
            className="absolute right-3 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 sm:right-6"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}

      <div className="relative flex max-h-full max-w-5xl flex-col items-center" onClick={e => e.stopPropagation()}>
        <LightboxMedia key={item.url} item={item} />
        <div className="mt-3 flex max-w-[90vw] items-center gap-2 text-center text-[12px] text-white/85">
          <span>{item.caption || item.alt}</span>
          {items.length > 1 && (
            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/70">
              {index + 1} / {items.length}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Action buttons
// ---------------------------------------------------------------------------

const ACTION_ICONS: Record<ChatActionIcon, typeof ShoppingBag> = {
  shop: ShoppingBag,
  whatsapp: MessageCircle,
  track: PackageSearch,
  phone: Phone,
  mail: Mail,
  map: MapPin,
  services: Sparkles,
  policy: FileText,
  chat: MessageSquare,
  images: ImageIcon,
  farm: Leaf,
  sparkles: Sparkles
};

function ActionButton({
  action,
  onMessage,
  onNavigate
}: {
  action: ChatAction;
  onMessage: (message: string) => void;
  onNavigate: () => void;
}) {
  const Icon = ACTION_ICONS[action.icon || 'sparkles'] || Sparkles;
  const style =
    action.style === 'primary'
      ? 'bg-gradient-to-r from-[var(--accent-light)] to-[var(--accent)] text-white border-transparent shadow-[0_6px_16px_-6px_rgba(28,110,168,0.6)] hover:shadow-[0_8px_20px_-6px_rgba(28,110,168,0.7)]'
      : action.style === 'whatsapp'
        ? 'bg-gradient-to-r from-[#25D366] to-[#1a9e4b] text-white border-transparent shadow-[0_6px_16px_-6px_rgba(31,168,85,0.6)] hover:brightness-105'
        : 'border-[var(--border-color)] bg-[var(--bg-tertiary)]/80 text-secondary hover:border-[var(--accent)]/50 hover:text-[var(--accent)]';
  const base = `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition-all active:scale-[0.98] ${style}`;
  const content = (
    <>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{action.label}</span>
    </>
  );

  if (action.href) {
    if (/^(https?:|mailto:|tel:)/i.test(action.href)) {
      return (
        <a
          href={action.href}
          target={action.href.startsWith('http') ? '_blank' : undefined}
          rel={action.href.startsWith('http') ? 'noopener noreferrer' : undefined}
          className={base}
        >
          {content}
        </a>
      );
    }
    return (
      <Link href={action.href} onClick={onNavigate} className={base}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => action.message && onMessage(action.message)} className={base}>
      {content}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Rich block layout under a bot message
// ---------------------------------------------------------------------------

export function RichBlocks({
  rich,
  onAdd,
  onOpenMedia,
  onAction,
  onNavigate
}: {
  rich?: ChatRich;
  onAdd: (product: ChatProductCard, variant: ChatVariant) => void;
  onOpenMedia: (items: ChatGalleryItem[], index: number) => void;
  onAction: (message: string) => void;
  onNavigate: () => void;
}) {
  if (!rich) return null;
  const products = rich.products || [];
  const gallery = rich.gallery || [];
  const actions = rich.actions || [];
  if (!products.length && !gallery.length && !actions.length) return null;

  return (
    <div className="mt-2 space-y-2.5">
      {gallery.length > 0 && <GalleryGrid items={gallery} onOpen={onOpenMedia} />}

      {products.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              {products.length > 1 ? `${products.length} products` : 'Product'}
            </span>
            <span className="text-[10px] text-muted">Tap a card to add to cart</span>
          </div>
          <div className="chat-scroll -mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-2">
            {products.map(product => (
              <ChatProductCardView key={product.id} product={product} onAdd={onAdd} />
            ))}
          </div>
        </div>
      )}

      {actions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {actions.map(action => (
            <ActionButton
              key={action.label + (action.href || action.message || '')}
              action={action}
              onMessage={onAction}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

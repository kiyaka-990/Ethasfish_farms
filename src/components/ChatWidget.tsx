'use client';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Fish,
  Image as ImageIcon,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  X
} from 'lucide-react';
import { useChatUI } from '@/lib/chat-store';
import { useCart } from '@/lib/cart-store';
import type {
  ChatApiResponse,
  ChatGalleryItem,
  ChatProductCard,
  ChatRich,
  ChatVariant
} from '@/lib/chat-types';
import {
  GalleryLightbox,
  RichBlocks,
  RichText
} from '@/components/chat/ChatRich';

interface Msg {
  role: 'user' | 'bot';
  content: string;
  rich?: ChatRich;
}

const WA_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '254712696427';

const WELCOME: Msg = {
  role: 'bot',
  content:
    "Hi, I'm Fin 👋 — your Ethasfish Farms assistant. Ask me about fresh tilapia, fingerlings, feeds, delivery or your order. I can show you photos, live prices, and add items straight to your cart."
};

const WELCOME_PROMPTS = [
  { label: 'See our fish', message: 'Show me photos of your fish', icon: ImageIcon },
  { label: 'Prices & products', message: 'What are the prices?', icon: ShoppingBag },
  { label: 'How to order', message: 'How do I order?', icon: Sparkles },
  { label: 'Delivery & payment', message: 'How do I pay?', icon: Truck },
  { label: 'Our services', message: 'Tell me about your services', icon: Fish },
  { label: 'Talk to a human', message: 'Talk to a human', icon: MessageCircle }
];

function newSessionId() {
  return `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ChatWidget() {
  const { isOpen: openChat, close: closeChat, toggle } = useChatUI();
  const { add, open: openCart, isOpen: cartOpen } = useCart();
  const [messages, setMessages] = useState<Msg[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [sessionId, setSessionId] = useState(newSessionId);
  const [lightbox, setLightbox] = useState<{ items: ChatGalleryItem[]; index: number } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function startNewChat() {
    setMessages([WELCOME]);
    setSessionId(newSessionId());
    setInput('');
    setLightbox(null);
  }

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Rich bot replies (photo galleries / product cards) are taller than the
    // panel: bring their top edge into view so the gallery and reply are both
    // readable. Plain text replies still scroll to the latest message.
    const last = messages[messages.length - 1];
    if (!typing && last?.role === 'bot' && last.rich && (last.rich.gallery?.length || last.rich.products?.length)) {
      const nodes = el.querySelectorAll<HTMLElement>('[data-msg-role="bot"]');
      const target = nodes[nodes.length - 1];
      if (target) {
        el.scrollTo({ top: Math.max(0, target.offsetTop - 10), behavior: 'smooth' });
        return;
      }
    }
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, typing]);

  useEffect(() => {
    if (!openChat) return;
    const t = setTimeout(() => inputRef.current?.focus(), 320);
    return () => clearTimeout(t);
  }, [openChat]);

  // Keyboard controls for the photo/video viewer.
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      else if (e.key === 'ArrowRight' && lightbox.items.length > 1) {
        setLightbox({ items: lightbox.items, index: (lightbox.index + 1) % lightbox.items.length });
      } else if (e.key === 'ArrowLeft' && lightbox.items.length > 1) {
        setLightbox({ items: lightbox.items, index: (lightbox.index - 1 + lightbox.items.length) % lightbox.items.length });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  async function send(text?: string) {
    const message = (text ?? input).trim();
    if (!message || typing) return;
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: message }]);
    setTyping(true);
    try {
      const res = await fetch('/api/chatbot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, sessionId })
      });
      const data: ChatApiResponse = await res.json();
      if (!res.ok) throw new Error(data.reply || 'Request failed');
      setMessages(prev => [
        ...prev,
        {
          role: 'bot',
          content: data.reply || "Sorry, I'm having trouble right now. Try WhatsApp?",
          rich: data.rich
        }
      ]);
    } catch {
      setMessages(prev => [
        ...prev,
        {
          role: 'bot',
          content: "Connection hiccup on my side — please try again, or message our team on WhatsApp and we'll sort it out right away.",
          rich: {
            actions: [
              {
                label: 'WhatsApp us',
                href: `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent("Hi Ethasfish Farms, I'd like some help.")}`,
                icon: 'whatsapp',
                style: 'whatsapp'
              },
              { label: 'Try again', message, icon: 'chat' }
            ],
            suggestions: ['What are the prices?', 'Do you deliver?', 'Show me photos of your fish']
          }
        }
      ]);
    } finally {
      setTyping(false);
    }
  }

  function handleAdd(product: ChatProductCard, variant: ChatVariant) {
    add({
      productId: product.id,
      variantId: variant.id,
      productName: product.name,
      variantLabel: variant.label,
      weight: variant.weight,
      priceKsh: variant.priceKsh,
      imageUrl: product.imageUrl || undefined
    });
    toast.success(`${product.name} · ${variant.label} added to cart`);
    closeChat();
    setTimeout(() => openCart(), 220);
  }

  const lastBot = [...messages].reverse().find(m => m.role === 'bot');
  const suggestions = messages.length > 1 ? lastBot?.rich?.suggestions || [] : [];

  return (
    <>
      {/* Floating launcher */}
      <button
        type="button"
        onClick={toggle}
        className={`group fixed bottom-5 right-4 z-[80] transition-all duration-300 sm:bottom-6 sm:right-6 ${
          cartOpen && !openChat ? 'pointer-events-none translate-y-3 opacity-0' : ''
        }`}
        aria-label={openChat ? 'Close Ethasfish chat' : 'Chat with Ethasfish Farms'}
        aria-expanded={openChat}
        tabIndex={cartOpen && !openChat ? -1 : 0}
      >
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[var(--accent)]/40 blur-md animate-pulse-soft"
        />
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] text-white shadow-[0_12px_32px_rgba(28,110,168,0.45)] ring-2 ring-white/25 transition-all duration-300 group-hover:scale-105 group-hover:shadow-[0_16px_40px_rgba(28,110,168,0.55)] sm:h-[58px] sm:w-[58px]">
          {openChat ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        </span>
        {!openChat && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-4 w-4">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-4 w-4 rounded-full border-2 border-white bg-emerald-500" />
          </span>
        )}
      </button>

      {/* Chat panel */}
      <div
        role="dialog"
        aria-label="Chat with Ethasfish Farms"
        aria-hidden={!openChat}
        className={`fixed bottom-[5.25rem] right-3 z-[75] h-[min(660px,calc(100dvh-7rem))] w-[calc(100vw-1.5rem)] transition-all duration-300 ease-out sm:bottom-24 sm:right-6 sm:h-[640px] sm:max-h-[calc(100vh-8rem)] sm:w-[400px] ${
          openChat
            ? 'visible translate-y-0 scale-100 opacity-100'
            : 'invisible translate-y-4 scale-[0.97] opacity-0 pointer-events-none'
        }`}
      >
        <div className="relative flex h-full flex-col overflow-hidden rounded-[26px] border border-[var(--border-color)] bg-[var(--bg-tertiary)] shadow-[0_24px_70px_-12px_rgba(6,28,54,0.45)]">
          {/* Header */}
          <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-[var(--accent)] via-[var(--accent)] to-[#0c4a78] px-4 pb-3.5 pt-3.5 text-white">
            <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-10 h-28 w-28 rounded-full bg-[var(--accent-light)]/40 blur-2xl" />

            <div className="relative flex items-center gap-3">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur-sm">
                <Fish className="h-5 w-5" />
                <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--accent)] bg-emerald-400" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[15px] font-semibold leading-tight tracking-tight">
                  Fin <span className="font-sans text-[11px] font-normal text-white/70">· Ethasfish Assistant</span>
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Online · replies instantly
                </p>
              </div>
              <button
                type="button"
                onClick={startNewChat}
                disabled={messages.length <= 1 || typing}
                title="New chat"
                aria-label="Start a new chat"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-white/90 backdrop-blur-sm transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={closeChat}
                title="Close chat"
                aria-label="Close chat"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-white/90 backdrop-blur-sm transition hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-medium text-white/80">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-amber-200" /> Fresh from Lake Victoria
              </span>
              <span className="inline-flex items-center gap-1">
                <Truck className="h-3 w-3" /> KSh 200 delivery in Kisumu County
              </span>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="chat-scroll relative flex-1 space-y-4 overflow-y-auto px-3.5 py-4"
            style={{
              background:
                'radial-gradient(ellipse 120% 42% at 50% 0%, rgba(59,147,206,0.14), transparent 65%), var(--bg-primary)'
            }}
          >
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} data-msg-role="user" className="flex justify-end animate-fade-up" style={{ animationDuration: '260ms' }}>
                  <div className="max-w-[84%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-white shadow-[0_6px_18px_-6px_rgba(28,110,168,0.55)]">
                    {m.content}
                  </div>
                </div>
              ) : (
                <div key={i} data-msg-role="bot" className="flex gap-2.5 animate-fade-up" style={{ animationDuration: '300ms' }}>
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] text-white shadow-sm ring-1 ring-white/20">
                    <Fish className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="inline-block max-w-full rounded-2xl rounded-tl-md border border-[var(--border-color)] bg-[var(--bg-tertiary)]/85 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-primary shadow-sm backdrop-blur-sm">
                      <RichText text={m.content} />
                    </div>
                    <RichBlocks
                      rich={m.rich}
                      onAdd={handleAdd}
                      onOpenMedia={(items, index) => setLightbox({ items, index })}
                      onAction={message => send(message)}
                      onNavigate={closeChat}
                    />
                  </div>
                </div>
              )
            )}

            {messages.length === 1 && (
              <div className="pl-[38px] animate-fade-up" style={{ animationDuration: '420ms' }}>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">Popular right now</p>
                <div className="grid grid-cols-2 gap-2">
                  {WELCOME_PROMPTS.map(prompt => (
                    <button
                      key={prompt.label}
                      type="button"
                      onClick={() => send(prompt.message)}
                      className="group flex items-center gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-tertiary)]/80 px-2.5 py-2.5 text-left text-[12px] font-medium text-primary shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--accent)]/50 hover:bg-[var(--surface-strong)] hover:shadow-md"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] transition-colors group-hover:bg-[var(--accent)] group-hover:text-white">
                        <prompt.icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="leading-tight">{prompt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {typing && (
              <div className="flex gap-2.5 animate-fade-up" style={{ animationDuration: '200ms' }}>
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] text-white shadow-sm">
                  <Fish className="h-3.5 w-3.5" />
                </div>
                <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-[var(--border-color)] bg-[var(--bg-tertiary)]/85 px-3.5 py-2.5 shadow-sm">
                  <span className="flex gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent)]" style={{ animationDelay: '0ms' }} />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent)]" style={{ animationDelay: '140ms' }} />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--accent)]" style={{ animationDelay: '280ms' }} />
                  </span>
                  <span className="text-[11px] text-muted">Fin is typing…</span>
                </div>
              </div>
            )}
          </div>

          {/* Contextual follow-up suggestions */}
          {!typing && messages.length > 1 && suggestions.length > 0 && (
            <div className="chat-scroll flex shrink-0 gap-1.5 overflow-x-auto border-t border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3.5 py-2">
              {suggestions.slice(0, 4).map(suggestion => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => send(suggestion)}
                  className="shrink-0 whitespace-nowrap rounded-full border border-[var(--border-color)] bg-[var(--surface)] px-3 py-1.5 text-[11.5px] font-medium text-secondary transition-all hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={e => {
              e.preventDefault();
              send();
            }}
            className="shrink-0 border-t border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 pb-2.5 pt-2.5"
          >
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface)] px-3 py-1.5 transition-all focus-within:border-[var(--accent)] focus-within:shadow-[0_0_0_3px_rgba(59,147,206,0.16)]">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Ask about fish, prices, delivery…"
                aria-label="Message Ethasfish Farms"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent py-1.5 text-[13.5px] text-primary placeholder:text-muted outline-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || typing}
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] text-white shadow-sm transition-all hover:opacity-95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 flex items-center justify-center gap-1 text-center text-[10px] text-muted">
              <ShieldCheck className="h-2.5 w-2.5" /> AI assistant · Pay only via M-Pesa Paybill 4998292
            </p>
          </form>
        </div>
      </div>

      {lightbox && (
        <GalleryLightbox
          items={lightbox.items}
          index={lightbox.index}
          onClose={() => setLightbox(null)}
          onIndex={index => setLightbox(prev => (prev ? { ...prev, index } : prev))}
        />
      )}
    </>
  );
}

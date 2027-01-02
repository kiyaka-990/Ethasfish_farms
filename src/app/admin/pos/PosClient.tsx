'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Plus, Minus, X, Loader2, Banknote, Smartphone, Printer, ReceiptText,
  ShoppingCart, Clock, MapPin, Pencil, Save, Store, Fish, Copy
} from 'lucide-react';
import toast from 'react-hot-toast';
import { fmtKsh } from '@/lib/utils';
import { printIsolated } from '@/lib/print';
import { newPosPaybillAccount } from '@/lib/paybill';
import { FARM_WHOLE_PRICE, OUTLET_WHOLE_PRICE, roundKg, formatKg, kgForAmount, amountForKg } from '@/lib/pos-pricing';
import PosAssistant from './PosAssistant';
import InstallPosButton from './InstallPosButton';

interface Variant {
  id: string; label: string; weight: string;
  priceKsh: number; basePriceKsh: number; isOverride: boolean;
  stock: number; active: boolean;
}
interface Product { id: string; name: string; type: string; imageUrl?: string | null; active: boolean; variants: Variant[]; }
interface PosLocation { key: string; name: string; kind: 'farm' | 'outlet'; subtitle: string; paybill: string | null; }
interface PosFreshSource { id: string; label: string; name?: string | null; availableKg: number; }
interface TodaySales { total: number; count: number; cash: number; mpesa: number; credit: number; }
interface CartLine {
  key: string;            // variantId for unit sales; variantId::sourceUnitId for whole tilapia
  variantId: string; productId: string; productName: string; productType: string;
  variantLabel: string; unitPrice: number;
  quantity: number;       // whole units (non-weighed products)
  weightKg?: number;      // kg sold (whole tilapia - priced per kg)
  amountKsh?: number;     // exact amount the customer pays for the weighed line
  sourceUnitId?: string;  // cage/pond the whole tilapia came from
  sourceLabel?: string;
  lineTotal: number; maxStock: number;
}
interface WeighDraft {
  product: Product; variant: Variant; amount: string; kg: string; lastEdited: 'amount' | 'kg';
  sourceUnitId: string;
  editingKey?: string;    // existing cart line being edited
}

const LOCATION_STORAGE_KEY = 'ethasfish.pos.location';
const CASH_NOTES = [1000, 500, 200, 100, 50, 20, 10, 5, 1];

function lineTotalOf(l: CartLine): number {
  return l.weightKg != null ? (l.amountKsh ?? Math.round(l.weightKg * l.unitPrice)) : l.unitPrice * l.quantity;
}

/** Greedy note breakdown for cash change, e.g. 120 -> "100 + 20". */
function changeBreakdown(amount: number): string {
  if (!(amount > 0)) return '';
  const parts: number[] = [];
  let left = Math.round(amount);
  for (const note of CASH_NOTES) {
    while (left >= note && parts.length < 10) { parts.push(note); left -= note; }
  }
  return parts.length ? parts.join(' + ') : '';
}

export default function PosClient() {
  const [products, setProducts] = useState<Product[]>([]);
  const [locations, setLocations] = useState<PosLocation[]>([]);
  const [freshSources, setFreshSources] = useState<PosFreshSource[]>([]);
  const [todaySales, setTodaySales] = useState<TodaySales | null>(null);
  const [location, setLocation] = useState<PosLocation | null>(null);
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [locLoading, setLocLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [method, setMethod] = useState<'cash' | 'mpesa' | 'credit'>('cash');
  const [cashReceived, setCashReceived] = useState('');
  const [mpesaRef, setMpesaRef] = useState('');
  const [mpesaAccount, setMpesaAccount] = useState('');
  const [showCustomer, setShowCustomer] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const defaultDueDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  };
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{ text: string; orderNumber: string; method: string } | null>(null);
  const [vatRate, setVatRate] = useState(0);
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({});
  const [savingPrices, setSavingPrices] = useState(false);
  const [weighDraft, setWeighDraft] = useState<WeighDraft | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  function applyData(data: any, repriceCart: boolean) {
    const nextProducts: Product[] = data.products || [];
    const nextSources: PosFreshSource[] = data.freshSources || [];
    setProducts(nextProducts);
    setLocations(data.locations || []);
    setFreshSources(nextSources);
    setTodaySales(data.todaySales || null);
    if (data.location) setLocation(data.location);
    setVatRate(data.vatRate || 0);
    if (data.role) setRole(data.role);
    if (repriceCart) {
      setCart(prev => prev
        .map(l => {
          let found: Variant | undefined;
          let foundProduct: Product | undefined;
          for (const p of nextProducts) {
            const v = p.variants.find(x => x.id === l.variantId);
            if (v) { found = v; foundProduct = p; break; }
          }
          if (!found || !foundProduct || found.priceKsh <= 0) return null;
          const price = found.priceKsh;
          if (foundProduct.type === 'whole') {
            // Weighed lines keep the amount the customer pays; the source is
            // kept when it has stock at the new selling point, otherwise the
            // largest available source is picked. Kg is re-derived at the
            // new till's price per kg and capped to that source's stock.
            const chosen = nextSources.find(s => s.id === l.sourceUnitId && s.availableKg > 0) || nextSources[0];
            if (!chosen || chosen.availableKg <= 0) return null;
            const stock = Math.max(0, chosen.availableKg);
            let amount = l.amountKsh ?? Math.round((l.weightKg ?? 0) * price);
            if (amount <= 0) return null;
            const maxAmount = Math.floor(stock * price);
            if (amount > maxAmount) amount = maxAmount;
            if (amount <= 0) return null;
            const kg = kgForAmount(amount, price);
            return {
              ...l, key: `${found.id}::${chosen.id}`, sourceUnitId: chosen.id, sourceLabel: chosen.label,
              productType: foundProduct.type, unitPrice: price, quantity: 1,
              weightKg: kg, amountKsh: amount, maxStock: stock, lineTotal: amount,
              variantLabel: `${formatKg(kg)} kg @ ${fmtKsh(price)}/kg`
            } as CartLine;
          }
          const stock = Math.max(0, found.stock);
          const quantity = Math.min(l.quantity, Math.floor(stock));
          if (quantity <= 0) return null;
          return {
            ...l, key: found.id, productType: foundProduct.type, unitPrice: price, quantity,
            maxStock: stock, lineTotal: price * quantity
          } as CartLine;
        })
        .filter((l): l is CartLine => Boolean(l)));
    }
  }

  useEffect(() => {
    let saved = '';
    try { saved = localStorage.getItem(LOCATION_STORAGE_KEY) || ''; } catch {}
    (async () => {
      try {
        let res = await fetch(`/api/admin/pos${saved ? `?location=${encodeURIComponent(saved)}` : ''}`, { cache: 'no-store' });
        let data = await res.json().catch(() => ({}));
        // The saved outlet may have been removed since last visit - fall back to the farm till.
        if (!res.ok && saved) {
          res = await fetch('/api/admin/pos', { cache: 'no-store' });
          data = await res.json().catch(() => ({}));
        }
        if (!res.ok) throw new Error(data.error || 'Could not load the till');
        applyData(data, false);
      } catch (e: any) {
        toast.error(e?.message || 'Could not load the till');
      } finally {
        setLoading(false);
      }
    })();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/pos-sw.js', { scope: '/admin/pos/' }).catch(() => {});
    }
  }, []);

  async function switchLocation(key: string) {
    if (!key || key === location?.key || locLoading) return;
    setLocLoading(true);
    try {
      const res = await fetch(`/api/admin/pos?location=${encodeURIComponent(key)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || 'Could not switch selling point'); return; }
      applyData(data, true);
      try { localStorage.setItem(LOCATION_STORAGE_KEY, data.location?.key || key); } catch {}
      if (cart.length > 0) toast.success(`Cart repriced for ${data.location?.name || 'selling point'}`);
    } catch {
      toast.error('Connection issue - try again');
    } finally {
      setLocLoading(false);
    }
  }

  async function reloadCatalog() {
    if (!location) return;
    try {
      const res = await fetch(`/api/admin/pos?location=${encodeURIComponent(location.key)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) applyData(data, true);
    } catch { /* silent - next action will surface errors */ }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Quote-based items (priceKsh 0, e.g. consultancy) aren't ring-up-able
    // at a till - they're handled as a follow-up, not a cash sale.
    const sellable = products
      .map(p => ({ ...p, variants: p.variants.filter(v => v.priceKsh > 0 && v.active) }))
      .filter(p => p.active && p.variants.length > 0);
    if (!q) return sellable;
    return sellable.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.variants.some(v => v.label.toLowerCase().includes(q))
    );
  }, [products, query]);

  const total = useMemo(() => cart.reduce((s, l) => s + lineTotalOf(l), 0), [cart]);
  const vatAmount = vatRate ? Math.round(total - total / (1 + vatRate / 100)) : 0;
  const cashNumber = Number(cashReceived) || 0;
  const change = method === 'cash' ? Math.max(0, cashNumber - total) : 0;
  const cashShort = method === 'cash' && cashNumber < total;
  // Since customers hand over random amounts, the quick buttons are the next
  // round notes above the total (plus Exact) instead of fixed amounts.
  const cashSuggestions = useMemo(() => {
    if (!(total > 0)) return [] as number[];
    const set = new Set<number>();
    for (const step of [100, 500, 1000]) set.add(Math.ceil((total + 1) / step) * step);
    return [...set].sort((a, b) => a - b).slice(0, 3);
  }, [total]);

  // Live preview of the weigh-by-amount modal (limited to the picked cage/pond).
  const wdSource = weighDraft ? freshSources.find(s => s.id === weighDraft.sourceUnitId) ?? null : null;
  const wdAvailable = wdSource?.availableKg ?? 0;
  const wdAmount = weighDraft ? Number(weighDraft.amount) : 0;
  const wdKg = weighDraft ? kgForAmount(Math.round(wdAmount), weighDraft.variant.priceKsh) : 0;
  const wdMaxAmount = weighDraft ? Math.floor(wdAvailable * weighDraft.variant.priceKsh) : 0;
  const wdAmountValid = !!weighDraft && weighDraft.amount.trim() !== '' && Number.isInteger(wdAmount) && wdAmount > 0;
  const wdKgValid = wdAmountValid && wdKg > 0 && !!wdSource && wdKg <= wdAvailable + 1e-9;
  const wdError = !weighDraft
    ? null
    : !wdSource
      ? 'Pick the cage or pond the fish came from'
      : weighDraft.amount.trim() !== '' && !wdAmountValid
        ? 'Enter a whole-shilling amount'
        : (wdAmountValid && wdKg > wdAvailable + 1e-9
          ? `Only ${formatKg(wdAvailable)} kg left in ${wdSource.label} at this selling point (max ${fmtKsh(wdMaxAmount)})`
          : null);

  function addToCart(product: Product, variant: Variant) {
    if (variant.stock <= 0) return toast.error('Out of stock');
    if (product.type === 'whole') {
      // Whole tilapia is sold by weight and must come from a cage/pond with stock.
      const firstSource = freshSources.find(s => s.availableKg > 0);
      if (!firstSource) return toast.error('No fresh whole tilapia in stock at this selling point');
      const maxAmount = Math.floor(firstSource.availableKg * variant.priceKsh);
      const defaultAmount = Math.min(variant.priceKsh, maxAmount);
      if (defaultAmount <= 0) return toast.error('Out of stock');
      setWeighDraft({
        product, variant,
        amount: String(defaultAmount),
        kg: formatKg(kgForAmount(defaultAmount, variant.priceKsh)),
        lastEdited: 'amount',
        sourceUnitId: firstSource.id
      });
      return;
    }
    setCart(prev => {
      const existing = prev.find(l => l.key === variant.id);
      if (existing) {
        if (existing.quantity >= variant.stock) { toast.error('No more stock available'); return prev; }
        return prev.map(l => l.key === variant.id ? { ...l, quantity: l.quantity + 1, lineTotal: l.unitPrice * (l.quantity + 1) } : l);
      }
      return [...prev, {
        key: variant.id, variantId: variant.id, productId: product.id, productName: product.name, productType: product.type,
        variantLabel: `${variant.label} (${variant.weight})`, unitPrice: variant.priceKsh,
        quantity: 1, lineTotal: variant.priceKsh, maxStock: variant.stock
      }];
    });
  }

  function openWeighEditor(line: CartLine) {
    for (const p of products) {
      const v = p.variants.find(x => x.id === line.variantId);
      if (!v) continue;
      const amount = line.amountKsh ?? Math.round((line.weightKg ?? 0) * v.priceKsh);
      const sourceId = (line.sourceUnitId && freshSources.some(s => s.id === line.sourceUnitId && s.availableKg > 0))
        ? line.sourceUnitId
        : (freshSources.find(s => s.availableKg > 0)?.id || '');
      setWeighDraft({
        product: p, variant: v,
        amount: String(amount),
        kg: formatKg(kgForAmount(amount, v.priceKsh)),
        lastEdited: 'amount',
        sourceUnitId: sourceId,
        editingKey: line.key
      });
      return;
    }
  }

  function setWeighAmount(value: string) {
    setWeighDraft(d => {
      if (!d) return d;
      const n = Number(value);
      const kg = value !== '' && Number.isFinite(n) && n > 0 ? formatKg(kgForAmount(n, d.variant.priceKsh)) : '';
      return { ...d, amount: value, kg, lastEdited: 'amount' };
    });
  }

  function setWeighKg(value: string) {
    setWeighDraft(d => {
      if (!d) return d;
      const n = Number(value);
      const amount = value !== '' && Number.isFinite(n) && n > 0 ? String(amountForKg(roundKg(n), d.variant.priceKsh)) : '';
      return { ...d, kg: value, amount, lastEdited: 'kg' };
    });
  }

  function confirmWeigh() {
    if (!weighDraft) return;
    const price = weighDraft.variant.priceKsh;
    const amount = Number(weighDraft.amount);
    if (!Number.isInteger(amount) || amount <= 0) return toast.error('Enter the whole-shilling amount the customer is paying');
    const source = freshSources.find(s => s.id === weighDraft.sourceUnitId);
    if (!source) return toast.error('Pick the cage or pond the fish came from');
    const kg = kgForAmount(amount, price);
    if (kg <= 0) return toast.error('Enter a valid amount');
    if (kg > source.availableKg + 1e-9) {
      return toast.error(`Only ${formatKg(source.availableKg)} kg left in ${source.label}`);
    }
    const line: CartLine = {
      key: `${weighDraft.variant.id}::${source.id}`,
      variantId: weighDraft.variant.id,
      productId: weighDraft.product.id,
      productName: weighDraft.product.name,
      productType: weighDraft.product.type,
      variantLabel: `${formatKg(kg)} kg @ ${fmtKsh(price)}/kg`,
      unitPrice: price,
      quantity: 1,
      weightKg: kg,
      amountKsh: amount,
      sourceUnitId: source.id,
      sourceLabel: source.label,
      lineTotal: amount,
      maxStock: source.availableKg
    };
    setCart(prev => [
      ...prev.filter(l => l.key !== line.key && l.key !== weighDraft.editingKey),
      line
    ]);
    setWeighDraft(null);
  }

  function changeQty(lineKey: string, delta: number) {
    setCart(prev => prev
      .map(l => {
        if (l.key !== lineKey) return l;
        const q = l.quantity + delta;
        if (q > l.maxStock) { toast.error('No more stock available'); return l; }
        return { ...l, quantity: q };
      })
      .filter(l => l.quantity > 0));
  }

  function removeLine(lineKey: string) {
    setCart(prev => prev.filter(l => l.key !== lineKey));
  }

  function chooseMethod(next: 'cash' | 'mpesa' | 'credit') {
    setMethod(next);
    if (next === 'credit') setShowCustomer(true);
    // Each M-Pesa sale gets a fresh account/reference the customer types
    // into their M-Pesa Paybill menu; it's shown on the till screen and
    // stored on the order so the Paybill statement line can be matched.
    if (next === 'mpesa' && !mpesaAccount) setMpesaAccount(newPosPaybillAccount());
  }

  function copyPaybill() {
    if (!location?.paybill) return;
    try {
      navigator.clipboard?.writeText(location.paybill);
      toast.success('Paybill number copied');
    } catch { /* clipboard unavailable - number is already on screen */ }
  }

  function resetSale() {
    setCart([]);
    setCheckoutOpen(false);
    setMethod('cash');
    setCashReceived('');
    setMpesaRef('');
    setMpesaAccount('');
    setShowCustomer(false);
    setCustomerName('');
    setCustomerPhone('');
    setDueDate(defaultDueDate());
    setReceipt(null);
  }

  async function completeSale() {
    if (cart.length === 0) return;
    if (!location) return toast.error('Pick a selling point first');
    let mpesaAccountForSale: string | undefined;
    if (method === 'mpesa') {
      if (!location.paybill) return toast.error(`No M-Pesa Paybill is set for ${location.name}. Add one in Admin → Settings.`);
      if (!mpesaRef.trim()) return toast.error('Enter the M-Pesa confirmation code');
      mpesaAccountForSale = mpesaAccount || newPosPaybillAccount();
      if (!mpesaAccount) setMpesaAccount(mpesaAccountForSale);
    }
    if (cashShort) return toast.error('Cash received is less than the total');
    if (method === 'credit') {
      if (!customerName.trim() || !customerPhone.trim()) return toast.error('Credit sales need the customer name and phone');
      if (!dueDate) return toast.error('Pick the date payment is due');
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/pos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationKey: location.key,
          items: cart.map(l => l.weightKg != null
            ? { variantId: l.variantId, amountKsh: l.amountKsh, weightKg: l.weightKg, sourceUnitId: l.sourceUnitId }
            : { variantId: l.variantId, quantity: l.quantity }),
          paymentMethod: method,
          cashReceived: method === 'cash' ? Number(cashReceived) : undefined,
          mpesaRef: method === 'mpesa' ? mpesaRef.trim() : undefined,
          mpesaAccount: method === 'mpesa' ? mpesaAccountForSale : undefined,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          dueDate: method === 'credit' ? dueDate : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || 'Sale failed'); return; }
      setReceipt({ text: data.receiptText, orderNumber: data.order.orderNumber, method });
      toast.success(method === 'credit' ? 'Given on credit - balance due' : 'Sale complete');
      // Refresh stock counts for this selling point.
      reloadCatalog();
    } catch {
      toast.error('Connection issue - try again');
    } finally {
      setSubmitting(false);
    }
  }

  function openPriceEditor() {
    const draft: Record<string, string> = {};
    for (const p of products) {
      for (const v of p.variants) {
        if (v.priceKsh > 0 || v.basePriceKsh > 0) draft[v.id] = String(v.priceKsh);
      }
    }
    setPriceDraft(draft);
    setPriceModalOpen(true);
  }

  function defaultPriceFor(p: Product, v: Variant) {
    if (p.type === 'whole') {
      if (location?.kind === 'outlet') return OUTLET_WHOLE_PRICE;
      return v.basePriceKsh > 0 ? v.basePriceKsh : FARM_WHOLE_PRICE;
    }
    return v.basePriceKsh;
  }

  async function savePrices() {
    if (!location) return;
    const rows: { variantId: string; priceKsh: number }[] = [];
    for (const p of products) {
      for (const v of p.variants) {
        if (priceDraft[v.id] === undefined) continue;
        const raw = (priceDraft[v.id] ?? '').trim();
        const val = Number(raw);
        if (!raw || !Number.isInteger(val) || val <= 0) {
          return toast.error(`Enter a positive whole-shilling price for ${p.name} - ${v.label}`);
        }
        rows.push({ variantId: v.id, priceKsh: val });
      }
    }
    if (rows.length === 0) return toast.error('No prices to save');

    setSavingPrices(true);
    try {
      const res = await fetch('/api/admin/pos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationKey: location.key, prices: rows })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || 'Could not save prices'); return; }
      toast.success(`Prices updated for ${location.name}`);
      setPriceModalOpen(false);
      await reloadCatalog();
    } catch {
      toast.error('Connection issue - try again');
    } finally {
      setSavingPrices(false);
    }
  }

  // Print the receipt in-page: window.open() is blocked by popup blockers
  // (and outright inside the installed POS PWA), and printing a freshly
  // written document before it loads gives a blank sheet. printIsolated()
  // prints only the node marked `print-target` in the receipt card -
  // on A4, or at 80mm width for a thermal receipt printer.
  function printReceipt(paper: 'a4' | 'thermal' = 'a4') {
    if (!receipt || !printRef.current) return;
    printIsolated({ paper });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-display text-3xl font-bold text-primary flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-[var(--accent)]" /> Point of Sale
          </h1>
          <InstallPosButton />
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search products..."
            className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[var(--border-color)] bg-transparent text-primary placeholder:text-muted outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Selling point (farm gate vs outlets) + price editor for admins */}
      <div className="glass-strong rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider text-muted flex items-center gap-1.5 mr-1">
            <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" /> Selling at
          </span>
          {locations.map(l => {
            const active = location?.key === l.key;
            const Icon = l.kind === 'farm' ? Fish : Store;
            return (
              <button
                key={l.key}
                onClick={() => switchLocation(l.key)}
                disabled={locLoading}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 disabled:opacity-60 ${
                  active
                    ? 'border-transparent bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] text-white shadow-sm'
                    : 'border-[var(--border-color)] text-secondary hover:text-primary hover:border-[var(--accent)]'
                }`}
                title={l.subtitle}
              >
                <Icon className="w-3.5 h-3.5" /> {l.name}
              </button>
            );
          })}
          {locLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />}
          {role === 'admin' && location && (
            <button onClick={openPriceEditor} className="btn-glass !py-2 !px-3.5 text-xs ml-auto">
              <Pencil className="w-3.5 h-3.5" /> Edit prices for {location.name}
            </button>
          )}
        </div>
        {location && (
          <p className="text-[11px] text-muted">
            {location.kind === 'farm'
              ? `Farm gate prices (whole tilapia KSh ${FARM_WHOLE_PRICE}/kg - 1,000 g; tap it to sell any amount or weight).`
              : `Outlet prices (whole tilapia defaults to KSh ${OUTLET_WHOLE_PRICE}/kg - tap it to sell any amount or weight; other items use their catalog price unless overridden).`}
            {' '}Prices are applied on the server when you charge.{' '}
            <span className="whitespace-nowrap">M-Pesa Paybill: <strong className="font-mono text-secondary">{location.paybill || 'not set'}</strong>.</span>
          </p>
        )}
        {location && todaySales && (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface)] px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-[11px] uppercase tracking-wider text-muted flex items-center gap-1.5">
              <ReceiptText className="w-3.5 h-3.5 text-[var(--accent)]" /> Today&apos;s sales · {location.name}
            </span>
            <span className="font-display font-bold text-lg text-primary leading-none">{fmtKsh(todaySales.total)}</span>
            <span className="text-[11px] text-muted">{todaySales.count} sale{todaySales.count === 1 ? '' : 's'}</span>
            {todaySales.total > 0 && (
              <span className="text-[11px] text-secondary">
                Cash {fmtKsh(todaySales.cash)} · M-Pesa {fmtKsh(todaySales.mpesa)}{todaySales.credit > 0 ? ` · Credit ${fmtKsh(todaySales.credit)}` : ''}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {loading && <p className="text-muted text-sm col-span-2 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading products...</p>}
          {!loading && filtered.length === 0 && <p className="text-muted text-sm col-span-2">No products match.</p>}
          {filtered.map(p => (
            <div key={p.id} className="glass-soft rounded-2xl p-4">
              <p className="font-semibold text-primary text-sm mb-2.5">{p.name}</p>
              <div className="flex flex-wrap gap-1.5">
                {p.variants.map(v => (
                  <button
                    key={v.id}
                    onClick={() => addToCart(p, v)}
                    disabled={v.stock <= 0}
                    className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-color)] hover:border-[var(--accent)] hover:bg-[var(--accent)]/5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors text-left"
                    title={v.stock <= 0 ? 'Out of stock' : p.type === 'whole' ? `${formatKg(v.stock)} kg in stock - tap to sell by amount or weight` : `${formatKg(v.stock)} in stock`}
                  >
                    <span className="text-secondary">{v.label}</span>{' '}
                    <span className="font-semibold text-primary">{fmtKsh(v.priceKsh)}{p.type === 'whole' ? '/kg' : ''}</span>
                    {v.isOverride && <span className="ml-1 text-[9px] uppercase tracking-wide text-amber-600">custom</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="glass-strong rounded-2xl p-5 sticky top-8">
          <div className="flex items-start justify-between gap-2 mb-4">
            <p className="font-display font-bold text-lg text-primary">Current Sale</p>
            {location && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border-color)] text-secondary whitespace-nowrap">
                {location.name}
              </span>
            )}
          </div>
          {cart.length === 0 ? (
            <p className="text-muted text-sm">Tap a product to add it.</p>
          ) : (
            <div className="space-y-3 mb-4 max-h-[42vh] overflow-y-auto">
              {cart.map(l => l.weightKg != null ? (
                <div key={l.key} className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-primary truncate">{l.productName}</p>
                    <p className="text-[11px] text-muted">
                      {formatKg(l.weightKg)} kg × {fmtKsh(l.unitPrice)}/kg = {fmtKsh(l.lineTotal)}
                    </p>
                    {l.sourceLabel && (
                      <span className="inline-flex items-center gap-1 mt-1 text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] font-medium">
                        <Fish className="w-2.5 h-2.5" /> from {l.sourceLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => openWeighEditor(l)} title="Edit weight / amount" className="w-6 h-6 rounded-md border border-[var(--border-color)] flex items-center justify-center hover:bg-[var(--surface)]"><Pencil className="w-3 h-3" /></button>
                    <button onClick={() => removeLine(l.key)} title="Remove" className="w-6 h-6 rounded-md flex items-center justify-center text-muted hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ) : (
                <div key={l.key} className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-primary truncate">{l.productName}</p>
                    <p className="text-[11px] text-muted">{l.variantLabel} · {fmtKsh(l.unitPrice)}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => changeQty(l.key, -1)} className="w-6 h-6 rounded-md border border-[var(--border-color)] flex items-center justify-center hover:bg-[var(--surface)]"><Minus className="w-3 h-3" /></button>
                    <span className="text-sm text-primary w-5 text-center">{l.quantity}</span>
                    <button onClick={() => changeQty(l.key, 1)} className="w-6 h-6 rounded-md border border-[var(--border-color)] flex items-center justify-center hover:bg-[var(--surface)]"><Plus className="w-3 h-3" /></button>
                    <button onClick={() => removeLine(l.key)} className="w-6 h-6 rounded-md flex items-center justify-center text-muted hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="border-t border-[var(--border-color)] pt-3 mb-4">
            <div className="flex items-center justify-between">
              <span className="text-secondary text-sm">Total</span>
              <span className="font-display font-bold text-xl text-primary">{fmtKsh(total)}</span>
            </div>
            {vatAmount > 0 && (
              <p className="text-[11px] text-muted text-right mt-0.5">Includes VAT ({vatRate}%): {fmtKsh(vatAmount)}</p>
            )}
          </div>
          <button
            onClick={() => setCheckoutOpen(true)}
            disabled={cart.length === 0 || !location}
            className="w-full py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] disabled:opacity-40 shadow-sm"
          >
            Charge {fmtKsh(total)}
          </button>
        </div>
      </div>

      {checkoutOpen && !receipt && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4">
          <div className="glass-strong rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-1">
              <p className="font-display font-bold text-lg text-primary">Take Payment · {fmtKsh(total)}</p>
              <button onClick={() => setCheckoutOpen(false)} className="text-muted hover:text-primary"><X className="w-5 h-5" /></button>
            </div>
            {location && <p className="text-[11px] text-muted mb-4">Selling point: <span className="text-secondary font-medium">{location.name}</span></p>}

            <div className="flex gap-2 mb-4">
              <button onClick={() => chooseMethod('cash')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium border transition-colors ${method === 'cash' ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]' : 'border-[var(--border-color)] text-secondary'}`}>
                <Banknote className="w-4 h-4" /> Cash
              </button>
              <button onClick={() => chooseMethod('mpesa')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium border transition-colors ${method === 'mpesa' ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]' : 'border-[var(--border-color)] text-secondary'}`}>
                <Smartphone className="w-4 h-4" /> M-Pesa
              </button>
              <button onClick={() => chooseMethod('credit')} className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium border transition-colors ${method === 'credit' ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]' : 'border-[var(--border-color)] text-secondary'}`}>
                <Clock className="w-4 h-4" /> Credit
              </button>
            </div>

            {method === 'credit' && (
              <div className="glass-soft rounded-xl p-3 mb-4 text-[11px] text-secondary leading-relaxed">
                Customer takes the goods now and pays by the due date below.
                Name and phone are required so the debt can be chased - the order
                stays <strong className="text-amber-500">unpaid</strong> until staff record the payment in Orders.
              </div>
            )}

            {method === 'cash' ? (
              <div className="space-y-3 mb-4">
                <input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={cashReceived}
                  onChange={e => setCashReceived(e.target.value)}
                  placeholder="Amount received (any amount)"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[var(--border-color)] bg-transparent text-primary outline-none focus:border-[var(--accent)]"
                />
                <div className="flex gap-1.5 flex-wrap">
                  <button onClick={() => setCashReceived(String(total))} className="px-2.5 py-1 rounded-full text-xs border border-[var(--border-color)] hover:border-[var(--accent)] text-secondary">Exact {fmtKsh(total)}</button>
                  {cashSuggestions.map(n => (
                    <button key={n} onClick={() => setCashReceived(String(n))} className="px-2.5 py-1 rounded-full text-xs border border-[var(--border-color)] hover:border-[var(--accent)] text-secondary">{fmtKsh(n)}</button>
                  ))}
                </div>
                {cashReceived && (
                  <p className={`text-sm ${cashShort ? 'text-red-500' : 'text-secondary'}`}>
                    {cashShort
                      ? 'Short by ' + fmtKsh(total - cashNumber)
                      : 'Change due: ' + fmtKsh(change) + (change > 0 && changeBreakdown(change) ? ` (${changeBreakdown(change)})` : '')}
                  </p>
                )}
              </div>
            ) : method === 'mpesa' ? (
              <div className="mb-4 space-y-3">
                {location?.paybill ? (
                  <>
                    <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-3.5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-muted">M-Pesa Paybill · {location.name}</p>
                          <p className="font-mono font-bold text-2xl text-primary tracking-wider">{location.paybill}</p>
                        </div>
                        <button type="button" onClick={copyPaybill} className="btn-glass !py-1.5 !px-2.5 text-[11px]" title="Copy Paybill number">
                          <Copy className="w-3.5 h-3.5" /> Copy
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-lg bg-[var(--surface)] px-2.5 py-2">
                          <p className="text-[10px] uppercase tracking-wider text-muted">Account No.</p>
                          <p className="font-mono font-semibold text-primary">{mpesaAccount || '—'}</p>
                        </div>
                        <div className="rounded-lg bg-[var(--surface)] px-2.5 py-2">
                          <p className="text-[10px] uppercase tracking-wider text-muted">Amount</p>
                          <p className="font-semibold text-primary">{fmtKsh(total)}</p>
                        </div>
                      </div>
                      <p className="text-[11px] text-secondary leading-relaxed">
                        Customer: <strong>M-Pesa → Lipa na M-Pesa → Pay Bill</strong>, Business No.{' '}
                        <strong className="font-mono">{location.paybill}</strong>, Account No.{' '}
                        <strong className="font-mono">{mpesaAccount || '—'}</strong>, Amount <strong>{fmtKsh(total)}</strong>, then enter their M-Pesa PIN.
                      </p>
                    </div>
                    <div>
                      <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">M-Pesa confirmation code *</label>
                      <input
                        value={mpesaRef}
                        onChange={e => setMpesaRef(e.target.value.toUpperCase())}
                        placeholder="e.g. QFT7XXXXX"
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[var(--border-color)] bg-transparent text-primary outline-none focus:border-[var(--accent)]"
                      />
                      <p className="text-[11px] text-muted mt-1.5">Ask the customer to show the M-Pesa confirmation SMS for this Paybill, then enter the code here.</p>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-[12px] text-secondary leading-relaxed">
                    <p className="font-semibold text-amber-600 mb-1">No Paybill set for {location?.name}</p>
                    <p>An admin needs to add this outlet&apos;s M-Pesa Paybill in <strong>Admin → Settings</strong> before M-Pesa payments can be taken here. Cash and Credit sales still work.</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="mb-4">
                <label className="text-[11px] uppercase tracking-wider text-muted">Payment due date *</label>
                <input
                  type="date"
                  value={dueDate}
                  min={new Date().toISOString().slice(0, 10)}
                  onChange={e => setDueDate(e.target.value)}
                  className="w-full mt-1 px-3.5 py-2.5 text-sm rounded-xl border border-[var(--border-color)] bg-transparent text-primary outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}

            <button onClick={() => setShowCustomer(v => !v)} className={`text-xs text-[var(--accent)] mb-3 ${method === 'credit' ? 'hidden' : ''}`}>
              {showCustomer ? 'Hide' : '+ Add'} customer details (optional)
            </button>
            {(showCustomer || method === 'credit') && (
              <div className="space-y-2 mb-4">
                <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder={method === 'credit' ? 'Customer name *' : 'Customer name'} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[var(--border-color)] bg-transparent text-primary outline-none focus:border-[var(--accent)]" />
                <input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder={method === 'credit' ? 'Phone (07...) *' : 'Phone (07...)'} className="w-full px-3.5 py-2 text-sm rounded-xl border border-[var(--border-color)] bg-transparent text-primary outline-none focus:border-[var(--accent)]" />
              </div>
            )}

            <button
              onClick={completeSale}
              disabled={submitting || !location || (method === 'cash' && cashShort) || (method === 'mpesa' && (!location.paybill || !mpesaRef.trim())) || (method === 'credit' && (!customerName.trim() || !customerPhone.trim() || !dueDate))}
              className="w-full py-3 rounded-xl font-semibold text-white bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] disabled:opacity-40 flex items-center justify-center gap-2"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ReceiptText className="w-4 h-4" />}
              {method === 'credit' ? `Give on Credit · ${fmtKsh(total)}` : 'Complete Sale'}
            </button>
          </div>
        </div>
      )}

      {weighDraft && (
        <div className="fixed inset-0 z-[92] flex items-center justify-center bg-black/50 p-4" onClick={() => setWeighDraft(null)}>
          <div className="glass-strong rounded-2xl p-5 sm:p-6 w-full max-w-sm max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 mb-1">
              <div>
                <h3 className="font-display font-bold text-lg text-primary">Sell {weighDraft.product.name}</h3>
                <p className="text-[11px] text-muted mt-0.5">
                  {fmtKsh(weighDraft.variant.priceKsh)} per kg · {wdSource ? `${formatKg(wdAvailable)} kg left in ${wdSource.label}` : `${formatKg(weighDraft.variant.stock)} kg in stock`}
                </p>
              </div>
              <button onClick={() => setWeighDraft(null)} className="text-muted hover:text-primary"><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-3 my-4">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">Cage / pond the fish came from *</label>
                <select
                  value={weighDraft.sourceUnitId}
                  onChange={e => setWeighDraft(d => d ? { ...d, sourceUnitId: e.target.value } : d)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[var(--border-color)] bg-[var(--background)] text-primary outline-none focus:border-[var(--accent)]"
                >
                  {freshSources.length === 0 && <option value="">No cage/pond stock at this selling point</option>}
                  {freshSources.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.label} · {formatKg(s.availableKg)} kg available{s.name ? ` (${s.name})` : ''}
                    </option>
                  ))}
                </select>
                {wdSource && (
                  <p className="text-[11px] text-muted mt-1">
                    Max from {wdSource.label}: {formatKg(wdAvailable)} kg · up to {fmtKsh(Math.floor(wdAvailable * weighDraft.variant.priceKsh))} at {fmtKsh(weighDraft.variant.priceKsh)}/kg
                  </p>
                )}
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">Customer pays (KSh)</label>
                <input
                  type="number" min={1} step={1} inputMode="numeric" autoFocus
                  value={weighDraft.amount}
                  onChange={e => setWeighAmount(e.target.value)}
                  placeholder="e.g. 3000"
                  className="w-full px-3.5 py-2.5 text-lg font-semibold rounded-xl border border-[var(--border-color)] bg-transparent text-primary outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted mb-1 block">Weight (kg)</label>
                <input
                  type="number" min={0.001} step={0.001} inputMode="decimal"
                  value={weighDraft.kg}
                  onChange={e => setWeighKg(e.target.value)}
                  placeholder="e.g. 7.5"
                  className="w-full px-3.5 py-2.5 text-lg font-semibold rounded-xl border border-[var(--border-color)] bg-transparent text-primary outline-none focus:border-[var(--accent)]"
                />
              </div>
              <p className="text-[11px] text-muted">Type either one - the other updates automatically. The customer can pay any amount.</p>
              {wdError && <p className="text-xs text-red-500">{wdError}</p>}
              {wdKgValid && (
                <div className="rounded-xl bg-[var(--accent)]/5 border border-[var(--accent)]/25 p-3 text-sm text-primary">
                  <span className="font-semibold">{formatKg(wdKg)} kg</span> × {fmtKsh(weighDraft.variant.priceKsh)}/kg ={' '}
                  <span className="font-semibold">{fmtKsh(wdAmount)}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <button type="button" onClick={() => setWeighDraft(null)} className="btn-glass flex-1 justify-center">Cancel</button>
              <button type="button" onClick={confirmWeigh} disabled={!wdKgValid} className="btn-primary flex-1 justify-center disabled:opacity-40">
                <Plus className="w-4 h-4" /> Add to sale
              </button>
            </div>
          </div>
        </div>
      )}

      {priceModalOpen && location && (
        <div className="fixed inset-0 z-[92] flex items-center justify-center bg-black/50 p-4" onClick={() => !savingPrices && setPriceModalOpen(false)}>
          <div className="glass-strong rounded-2xl p-5 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 mb-1">
              <div>
                <h3 className="font-display font-bold text-lg text-primary">POS prices · {location.name}</h3>
                <p className="text-[11px] text-muted mt-0.5">
                  Changes apply only to sales rung up at this selling point - catalog and online prices stay unchanged.
                </p>
              </div>
              <button onClick={() => setPriceModalOpen(false)} disabled={savingPrices} className="text-muted hover:text-primary"><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-2.5 my-4">
              {products.map(p => {
                const vs = p.variants.filter(v => priceDraft[v.id] !== undefined);
                if (vs.length === 0) return null;
                return (
                  <div key={p.id} className="glass rounded-xl p-3">
                    <p className="text-sm font-semibold text-primary mb-2">{p.name}</p>
                    <div className="space-y-2">
                      {vs.map(v => (
                        <div key={v.id} className="flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-secondary truncate">{v.label} <span className="text-muted">({v.weight})</span></p>
                            <p className="text-[10px] text-muted">default {fmtKsh(defaultPriceFor(p, v))}</p>
                          </div>
                          <span className="text-[10px] text-muted">KSh</span>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            className="input-glass !w-24 !py-1.5 text-xs text-right"
                            value={priceDraft[v.id] ?? ''}
                            onChange={e => setPriceDraft(prev => ({ ...prev, [v.id]: e.target.value }))}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-2">
              <button type="button" onClick={() => setPriceModalOpen(false)} disabled={savingPrices} className="btn-glass flex-1 justify-center">Cancel</button>
              <button type="button" onClick={savePrices} disabled={savingPrices} className="btn-primary flex-1 justify-center">
                {savingPrices ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save prices
              </button>
            </div>
          </div>
        </div>
      )}

      {receipt && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4">
          <div className="glass-strong rounded-2xl p-6 w-full max-w-sm max-h-[90vh] overflow-y-auto">
            <p className="font-display font-bold text-lg text-primary mb-1">
              {receipt.method === 'credit' ? 'Given on Credit' : 'Sale Complete'}
            </p>
            <p className="text-xs text-muted mb-4">{receipt.orderNumber}</p>
            <div ref={printRef} className="print-target bg-[var(--surface)] rounded-xl p-4 mb-4 print:bg-white print:border-0 print:shadow-none">
              <pre className="text-[11.5px] whitespace-pre-wrap text-primary font-mono">{receipt.text}</pre>
            </div>
            <div className="flex gap-2">
              <button onClick={() => printReceipt('a4')} title="Print on an A4 sheet" className="flex-1 py-2.5 rounded-xl text-xs font-medium border border-[var(--border-color)] text-secondary hover:bg-[var(--surface)] flex items-center justify-center gap-1.5 whitespace-nowrap">
                <Printer className="w-3.5 h-3.5" /> Print A4
              </button>
              <button onClick={() => printReceipt('thermal')} title="Print on an 80mm thermal receipt printer" className="flex-1 py-2.5 rounded-xl text-xs font-medium border border-[var(--border-color)] text-secondary hover:bg-[var(--surface)] flex items-center justify-center gap-1.5 whitespace-nowrap">
                <Printer className="w-3.5 h-3.5" /> Print 80mm
              </button>
              <button onClick={resetSale} className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)]">
                New Sale
              </button>
            </div>
          </div>
        </div>
      )}

      <PosAssistant />
    </div>
  );
}

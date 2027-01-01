'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, CheckCircle2, Smartphone, Receipt, MessageCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useCart } from '@/lib/cart-store';
import { fmtKsh } from '@/lib/utils';
import { DEFAULT_FARM_PAYBILL } from '@/lib/paybill';

interface PayInfo {
  paybill: string;
  account: string;
  amount: number;
  stkSent: boolean;
  message: string;
}

export default function OrderPage() {
  const { items, clear, subtotal } = useCart();
  const [step, setStep] = useState<'form' | 'paying' | 'done'>('form');
  const [orderNumber, setOrderNumber] = useState('');
  const [payInfo, setPayInfo] = useState<PayInfo | null>(null);
  const [farmPaybill, setFarmPaybill] = useState(DEFAULT_FARM_PAYBILL);
  const [form, setForm] = useState({
    name: '', phone: '', email: '', address: 'Othany East, Seme', notes: ''
  });

  // Show the current farm Paybill (set in Admin → Settings) on the checkout
  // summary before the order is placed.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/payments/mpesa', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled && d?.paybill) setFarmPaybill(d.paybill); })
      .catch(() => { /* keep the default Paybill */ });
    return () => { cancelled = true; };
  }, []);

  const sub = subtotal();
  const delivery = items.length > 0 ? 200 : 0;
  const total = sub + delivery;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (items.length === 0) { toast.error('Your cart is empty'); return; }
    setStep('paying');

    // 1. Create the order. If this fails, stay on the form so the customer
    //    can retry without losing their cart.
    let createdOrder: any;
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: form.name,
          customerPhone: form.phone.replace(/\D/g, '').replace(/^0/, '254').replace(/^(\+)?/, ''),
          customerEmail: form.email || null,
          deliveryAddress: form.address,
          notes: form.notes,
          items: items.map(i => ({ variantId: i.variantId, quantity: i.quantity }))
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to place order');
      createdOrder = data.order;
    } catch (e: any) {
      toast.error(e?.message || 'Could not place order');
      setStep('form');
      return;
    }

    // 2. From here the order exists, so the customer always gets payment
    //    instructions - STK push is best-effort and falls back to the
    //    Paybill details shown on the confirmation screen.
    const fallbackPaybill = createdOrder.mpesaPaybill || farmPaybill || DEFAULT_FARM_PAYBILL;
    let info: PayInfo = {
      paybill: fallbackPaybill,
      account: createdOrder.mpesaAccount || createdOrder.orderNumber,
      amount: createdOrder.total,
      stkSent: false,
      message: ''
    };
    try {
      const payRes = await fetch('/api/payments/mpesa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: createdOrder.id })
      });
      const payData = await payRes.json().catch(() => ({}));
      const merged: PayInfo = {
        paybill: payData.paybill || info.paybill,
        account: payData.account || info.account,
        amount: payData.amount ?? info.amount,
        stkSent: Boolean(payRes.ok && payData.success),
        message: payData.message || payData.error || ''
      };
      info = merged;
      if (merged.stkSent) {
        toast.success(merged.message || `M-Pesa prompt sent to your phone — pay via Paybill ${merged.paybill}.`);
      } else {
        toast(merged.message || `Pay ${fmtKsh(merged.amount)} via M-Pesa Paybill ${merged.paybill}, account ${merged.account}.`);
      }
    } catch {
      info = {
        ...info,
        message: `Pay ${fmtKsh(info.amount)} via M-Pesa Paybill ${info.paybill}, account ${info.account}.`
      };
      toast.error('Payment prompt could not be started — pay via Paybill using the details on screen.');
    }

    setOrderNumber(createdOrder.orderNumber);
    setPayInfo(info);
    clear();
    setStep('done');
  }

  if (step === 'done' && payInfo) {
    const wa = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '254712696427';
    const waMsg = encodeURIComponent(
      `Hi Ethasfish, I've paid order ${orderNumber} via M-Pesa Paybill ${payInfo.paybill} (Account ${payInfo.account}).`
    );
    return (
      <div className="px-4 py-16">
        <div className="max-w-lg mx-auto glass-strong rounded-3xl p-8 md:p-10 space-y-5">
          <div className="text-center space-y-3">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-green-400 to-green-600 mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10 text-white" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold mb-1">Order placed!</h2>
              {payInfo.stkSent ? (
                <p className="text-secondary text-sm">
                  We&apos;ve sent an M-Pesa prompt to your phone. Enter your M-Pesa PIN to pay{' '}
                  <strong className="text-primary">{fmtKsh(payInfo.amount)}</strong> via Paybill{' '}
                  <strong className="text-primary font-mono">{payInfo.paybill}</strong>.
                </p>
              ) : (
                <p className="text-secondary text-sm">
                  Complete payment of <strong className="text-primary">{fmtKsh(payInfo.amount)}</strong> via M-Pesa Paybill using the details below.
                </p>
              )}
            </div>
          </div>

          {/* Paybill instructions - always visible, even when an STK prompt was sent */}
          <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-4 space-y-3">
            <p className="text-[10px] uppercase tracking-wider text-muted text-center">Pay via M-Pesa Paybill</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[var(--surface)] px-2 py-2.5">
                <p className="text-[10px] uppercase tracking-wider text-muted">Paybill</p>
                <p className="font-mono font-bold text-primary text-lg leading-tight">{payInfo.paybill}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface)] px-2 py-2.5">
                <p className="text-[10px] uppercase tracking-wider text-muted">Account No.</p>
                <p className="font-mono font-bold text-primary text-sm leading-tight break-all">{payInfo.account}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface)] px-2 py-2.5">
                <p className="text-[10px] uppercase tracking-wider text-muted">Amount</p>
                <p className="font-bold text-primary text-sm leading-tight">{fmtKsh(payInfo.amount)}</p>
              </div>
            </div>
            <ol className="text-[11px] text-secondary space-y-1 list-decimal list-inside">
              <li>Go to <strong>M-Pesa → Lipa na M-Pesa → Pay Bill</strong></li>
              <li>Business No.: <strong className="font-mono">{payInfo.paybill}</strong></li>
              <li>Account No.: <strong className="font-mono">{payInfo.account}</strong></li>
              <li>Amount: <strong>{fmtKsh(payInfo.amount)}</strong>, then enter your M-Pesa PIN</li>
            </ol>
            {payInfo.stkSent && (
              <p className="text-[11px] text-muted text-center">Didn&apos;t get the prompt? Pay manually with the steps above.</p>
            )}
          </div>

          <div className="glass rounded-2xl p-4 text-center">
            <p className="text-[10px] uppercase tracking-wider text-muted mb-1">Order Number</p>
            <p className="font-mono font-bold text-primary text-lg">{orderNumber}</p>
          </div>

          <p className="text-xs text-muted text-center">
            {payInfo.stkSent
              ? 'A receipt will be sent via WhatsApp/SMS once payment is confirmed.'
              : 'After paying, send us your confirmation on WhatsApp — your receipt is sent via WhatsApp/SMS once payment is confirmed.'}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <Link href={`/receipt?order=${orderNumber}`} className="btn-glass text-sm">
              <Receipt className="w-4 h-4"/> View Receipt
            </Link>
            <Link href={`/track?order=${orderNumber}`} className="btn-primary text-sm">Track Order</Link>
          </div>
          <a href={`https://wa.me/${wa}?text=${waMsg}`} target="_blank" rel="noopener noreferrer" className="btn-glass w-full text-sm">
            <MessageCircle className="w-4 h-4" /> Send payment confirmation on WhatsApp
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-16">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-10">
          <span className="section-label">Checkout</span>
          <h1 className="section-title">Almost <span className="gradient-text">there</span></h1>
        </div>

        {items.length === 0 ? (
          <div className="glass-strong rounded-3xl p-12 text-center">
            <p className="text-secondary mb-6">Your cart is empty.</p>
            <Link href="/shop" className="btn-primary">Browse Shop</Link>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            <form onSubmit={submit} className="glass-strong rounded-3xl p-6 space-y-4">
              <h3 className="font-display text-lg font-semibold mb-2">Delivery Details</h3>

              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted mb-1.5 block">Name</label>
                <input className="input-glass" required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} />
              </div>
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted mb-1.5 block">M-Pesa Phone</label>
                <input className="input-glass" required value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="07XX XXX XXX" />
                <p className="text-[11px] text-muted mt-1.5">We&apos;ll send the M-Pesa prompt to this number.</p>
              </div>
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted mb-1.5 block">Email (optional)</label>
                <input type="email" className="input-glass" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="for emailed receipt" />
              </div>
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted mb-1.5 block">Delivery Address</label>
                <input className="input-glass" required value={form.address} onChange={e=>setForm({...form,address:e.target.value})} />
              </div>
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted mb-1.5 block">Notes (optional)</label>
                <textarea rows={2} className="input-glass resize-none" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} />
              </div>

              <button type="submit" disabled={step === 'paying'} className="btn-primary w-full">
                {step === 'paying' ? <><Loader2 className="w-4 h-4 animate-spin"/> Processing...</> : <><Smartphone className="w-4 h-4"/> Pay {fmtKsh(total)} via M-Pesa</>}
              </button>
              <p className="text-[11px] text-muted text-center leading-relaxed">
                By placing your order you agree to our{' '}
                <Link href="/terms-of-service" className="text-[var(--accent)] hover:underline">Terms of Service</Link>,{' '}
                <Link href="/privacy-policy" className="text-[var(--accent)] hover:underline">Privacy Policy</Link> and{' '}
                <Link href="/delivery-refund-policy" className="text-[var(--accent)] hover:underline">Delivery &amp; Refund Policy</Link>.
              </p>
            </form>

            <div className="glass-strong rounded-3xl p-6 space-y-4 h-fit">
              <h3 className="font-display text-lg font-semibold">Order Summary</h3>
              <div className="space-y-2 text-sm">
                {items.map(i => (
                  <div key={i.variantId} className="flex items-center justify-between text-secondary">
                    <span className="truncate pr-2">{i.productName} · {i.variantLabel} × {i.quantity}</span>
                    <span className="text-primary font-medium">{fmtKsh(i.priceKsh * i.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-[var(--border-color)] space-y-1.5 text-sm">
                <div className="flex justify-between text-secondary"><span>Subtotal</span><span>{fmtKsh(sub)}</span></div>
                <div className="flex justify-between text-secondary"><span>Delivery</span><span>{fmtKsh(delivery)}</span></div>
                <div className="flex justify-between font-bold text-base pt-2 border-t border-[var(--border-color)]">
                  <span>Total</span><span className="gradient-text">{fmtKsh(total)}</span>
                </div>
              </div>
              <p className="text-[11px] text-muted text-center">
                Secure payment via M-Pesa Paybill <span className="font-mono text-secondary">{farmPaybill}</span> — STK push or manual Paybill
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

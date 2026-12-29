'use client';
import { useEffect, useState } from 'react';
import { Loader2, Save, Settings as SettingsIcon, Smartphone, Store, Fish } from 'lucide-react';
import toast from 'react-hot-toast';
import { DEFAULT_FARM_PAYBILL, normalizePaybill } from '@/lib/paybill';

interface OutletPaybillRow {
  id: string;
  name: string;
  paybill: string;
}

export default function AdminSettingsPage() {
  const [vatRate, setVatRate] = useState(0);
  const [kraPin, setKraPin] = useState('');
  const [farmPaybill, setFarmPaybill] = useState(DEFAULT_FARM_PAYBILL);
  const [defaultFarmPaybill, setDefaultFarmPaybill] = useState(DEFAULT_FARM_PAYBILL);
  const [outlets, setOutlets] = useState<OutletPaybillRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingPaybills, setSavingPaybills] = useState(false);

  useEffect(() => {
    fetch('/api/admin/settings')
      .then(async r => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Could not load settings');
        if (d.settings) {
          setVatRate(d.settings.vatRate);
          setKraPin(d.settings.kraPin || '');
        }
        const fallback = d.defaultFarmPaybill || DEFAULT_FARM_PAYBILL;
        setDefaultFarmPaybill(fallback);
        setFarmPaybill(d.effectiveFarmPaybill || fallback);
        if (Array.isArray(d.outlets)) {
          setOutlets(d.outlets.map((o: any) => ({
            id: o.id,
            name: o.name,
            paybill: o.paybill || ''
          })));
        }
      })
      .catch((e: any) => toast.error(e?.message || 'Could not load settings'))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vatRate, kraPin })
    });
    setSaving(false);
    if (res.ok) toast.success('Settings saved');
    else toast.error('Failed to save');
  }

  async function savePaybills() {
    const farm = normalizePaybill(farmPaybill);
    if (!farm) {
      toast.error('Farm M-Pesa Paybill must be 5-9 digits');
      return;
    }
    const outletPaybills: { outletId: string; paybill: string | null }[] = [];
    for (const o of outlets) {
      const raw = o.paybill.trim();
      if (!raw) {
        outletPaybills.push({ outletId: o.id, paybill: null });
        continue;
      }
      const clean = normalizePaybill(raw);
      if (!clean) {
        toast.error(`${o.name} M-Pesa Paybill must be 5-9 digits`);
        return;
      }
      outletPaybills.push({ outletId: o.id, paybill: clean });
    }

    setSavingPaybills(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ farmMpesaPaybill: farm, outletPaybills })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || 'Failed to save Paybills'); return; }
      setFarmPaybill(farm);
      setOutlets(prev => prev.map(o => {
        const saved = outletPaybills.find(p => p.outletId === o.id);
        return { ...o, paybill: saved?.paybill || '' };
      }));
      toast.success('M-Pesa Paybills saved');
    } catch {
      toast.error('Connection issue - try again');
    } finally {
      setSavingPaybills(false);
    }
  }

  if (loading) return <div className="glass rounded-3xl p-12 text-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--accent)] mx-auto" /></div>;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-primary flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-[var(--accent)]" /> Settings
        </h1>
        <p className="text-sm text-muted mt-1">Business-wide tax and M-Pesa Paybill configuration. Applies to new orders and POS sales going forward.</p>
      </div>

      <div className="glass-strong rounded-3xl p-6 space-y-5">
        <h2 className="font-semibold text-primary flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-[var(--accent)]" /> M-Pesa Paybills
        </h2>
        <p className="text-xs text-muted leading-relaxed">
          Customers pay via M-Pesa <strong className="text-secondary">Paybill</strong> (Lipa na M-Pesa → Pay Bill).
          The farm has its own Paybill; each outlet has a different one. Paybills are shown on the POS
          M-Pesa screen and on online checkout for the farm.
        </p>

        <div>
          <label className="text-xs text-muted uppercase tracking-wider flex items-center gap-1.5">
            <Fish className="w-3.5 h-3.5" /> Farm Paybill
          </label>
          <input
            value={farmPaybill}
            onChange={e => setFarmPaybill(e.target.value.replace(/[^\d]/g, ''))}
            inputMode="numeric"
            placeholder={defaultFarmPaybill}
            maxLength={9}
            className="input-glass mt-1 w-40 font-mono tracking-wider"
          />
          <p className="text-xs text-muted mt-2">
            Used for online checkout (STK push and manual Paybill) and farm-gate POS sales. Default is {defaultFarmPaybill}.
          </p>
        </div>

        <div className="pt-2 border-t border-[var(--border-color)]">
          <p className="text-xs text-muted uppercase tracking-wider flex items-center gap-1.5 mb-3">
            <Store className="w-3.5 h-3.5" /> Outlet Paybills
          </p>
          {outlets.length === 0 ? (
            <p className="text-xs text-muted">No active outlets found.</p>
          ) : (
            <div className="space-y-3">
              {outlets.map(o => (
                <div key={o.id} className="flex items-center gap-3">
                  <label htmlFor={`outlet-paybill-${o.id}`} className="text-sm text-secondary w-36 shrink-0">{o.name}</label>
                  <input
                    id={`outlet-paybill-${o.id}`}
                    value={o.paybill}
                    onChange={e => setOutlets(prev => prev.map(x => x.id === o.id ? { ...x, paybill: e.target.value.replace(/[^\d]/g, '') } : x))}
                    inputMode="numeric"
                    maxLength={9}
                    placeholder="Not set"
                    className="input-glass !w-40 font-mono tracking-wider"
                  />
                  <span className={`text-[11px] ${o.paybill ? 'text-green-600' : 'text-amber-600'}`}>
                    {o.paybill ? 'Paybill set' : 'M-Pesa at this outlet is blocked until a Paybill is set'}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted mt-3">
            Each outlet&apos;s Paybill is shown only on that outlet&apos;s POS screen. Leave an outlet blank if its Paybill
            isn&apos;t ready yet — M-Pesa payments at that outlet stay disabled rather than sending customers to the wrong number.
          </p>
        </div>

        <button onClick={savePaybills} disabled={savingPaybills} className="btn-primary">
          {savingPaybills ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Paybills
        </button>
      </div>

      <div className="glass-strong rounded-3xl p-6 space-y-5">
        <h2 className="font-semibold text-primary">VAT</h2>

        <div>
          <label className="text-xs text-muted uppercase tracking-wider">VAT rate (%)</label>
          <input
            type="number" min={0} max={100}
            value={vatRate}
            onChange={e => setVatRate(Number(e.target.value))}
            className="input-glass mt-1 w-32"
          />
          <p className="text-xs text-muted mt-2">
            {vatRate === 0
              ? "Set to 0 while you're not VAT-registered - current totals stay exactly as they are."
              : `Prices stay as displayed (VAT-inclusive, as required for retail). Receipts will show "Includes VAT (${vatRate}%)" as a breakdown - customers pay the same total either way.`}
          </p>
        </div>

        <div>
          <label className="text-xs text-muted uppercase tracking-wider">KRA PIN</label>
          <input
            value={kraPin}
            onChange={e => setKraPin(e.target.value.toUpperCase())}
            placeholder="P0XXXXXXXXX"
            className="input-glass mt-1 w-full"
          />
          <p className="text-xs text-muted mt-2">Shown on receipts once set. Required once VAT-registered.</p>
        </div>

        <button onClick={save} disabled={saving} className="btn-primary">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
        </button>
      </div>

      <div className="glass rounded-2xl p-5 text-sm text-secondary space-y-2">
        <p className="font-semibold text-primary">About eTIMS</p>
        <p>
          KRA&apos;s Electronic Tax Invoice Management System requires registering a Control Unit (OSCU/VSCU) with
          KRA once you&apos;re VAT-registered, which issues real-time KRA invoice numbers and QR codes. That can&apos;t
          be switched on until you have those credentials - the VAT fields above are the groundwork so that
          integration is a small follow-up job, not a rebuild, once you register.
        </p>
      </div>
    </div>
  );
}

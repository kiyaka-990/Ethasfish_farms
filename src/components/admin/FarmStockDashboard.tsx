'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Fish, Waves, Egg, Plus, Pencil, Trash2, CalendarDays, Clock, Scale,
  AlertTriangle, CheckCircle2, Loader2, X, Search, History,
  ChevronDown, PackagePlus, Boxes
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { StockSnapshot, UnitStock, HarvestRecord, SizeBreakdown, SourceType } from '@/lib/stock';

type StockView = StockSnapshot & { role?: string };

const EMPTY: StockView = {
  harvested: { pieces: 0, kg: 0, count: 0 },
  distributed: { pieces: 0, kg: 0, count: 0 },
  sold: { pieces: 0, kg: 0, amountKsh: 0, count: 0 },
  farm: { pieces: 0, kg: 0 },
  avgWeightKg: 0,
  today: { harvests: 0, pieces: 0, kg: 0 },
  sources: [],
  byType: {
    cage: { pieces: 0, kg: 0, units: 0, harvests: 0 },
    pond: { pieces: 0, kg: 0, units: 0, harvests: 0 },
    hatchery: { pieces: 0, kg: 0, units: 0, harvests: 0 }
  },
  outlets: [],
  lowStock: { count: 0, outlets: [] },
  units: [],
  harvests: []
};

const TZ = 'Africa/Nairobi';
const TYPE_META: Record<SourceType, { label: string; plural: string; Icon: typeof Fish }> = {
  cage: { label: 'Cage', plural: 'Cages', Icon: Fish },
  pond: { label: 'Pond', plural: 'Ponds', Icon: Waves },
  hatchery: { label: 'Hatchery', plural: 'Hatcheries', Icon: Egg }
};
const TYPES: SourceType[] = ['cage', 'pond', 'hatchery'];
const SIZES = [4, 5, 6] as const;

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtDateTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}
function nairobiParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${hour}:${get('minute')}` };
}
function dateInputValue(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : nairobiParts(d).date;
}
function dateTimeInputValue(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const { date, time } = nairobiParts(d);
  return `${date}T${time}`;
}
function nowDateTimeInput() {
  const { date, time } = nairobiParts(new Date());
  return `${date}T${time}`;
}
function localInputToIso(value: string) {
  // The input is Nairobi wall-clock time; attach the EAT offset explicitly.
  const base = value.length === 16 ? `${value}:00` : value;
  return new Date(`${base}+03:00`).toISOString();
}
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (v: number) => Math.round(v * 100) / 100;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

function statusOf(u: UnitStock) {
  if (!u.active) return { label: 'Inactive', tone: 'muted', detail: 'Archived / not in use' };
  if (!u.expectedHarvestDate) {
    if (u.harvestsCount > 0) return { label: 'Harvested', tone: 'green', detail: `${u.harvestsCount} harvest${u.harvestsCount === 1 ? '' : 's'} recorded` };
    return { label: 'Empty', tone: 'muted', detail: 'No stocking dates yet' };
  }
  const now = Date.now();
  const due = new Date(u.expectedHarvestDate).getTime();
  const day = 86400000;
  const last = u.lastHarvestAt ? new Date(u.lastHarvestAt).getTime() : 0;
  if (last && last >= due - day) {
    return { label: 'Harvested', tone: 'green', detail: `Last harvest ${fmtDate(u.lastHarvestAt)}` };
  }
  if (due < now) {
    const days = Math.max(1, Math.round((now - due) / day));
    return { label: 'Overdue', tone: 'red', detail: `${days} day${days === 1 ? '' : 's'} past expected harvest` };
  }
  const left = Math.ceil((due - now) / day);
  if (left <= 7) return { label: 'Due soon', tone: 'amber', detail: left <= 1 ? 'Due today / tomorrow' : `Due in ${left} days` };
  return { label: 'Growing', tone: 'blue', detail: `Due in ${left} days` };
}

const TONE_CLASS: Record<string, string> = {
  green: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-600 border-amber-500/30',
  red: 'bg-red-500/15 text-red-600 border-red-500/30',
  blue: 'bg-sky-500/15 text-sky-600 border-sky-500/30',
  muted: 'bg-[var(--surface)] text-muted border-[var(--border-color)]'
};

function sizeLabel(s: SizeBreakdown) {
  return `S${s.size}: ${s.pieces.toLocaleString()} pcs · ${s.weightKg.toLocaleString()} kg · ${s.pcsPerKg}/kg`;
}

export default function FarmStockDashboard({
  initial,
  initialRole,
  onChange,
  refreshOnChange = false,
  heading = true
}: {
  initial?: StockSnapshot | null;
  initialRole?: string;
  onChange?: () => void;
  /** Refresh the surrounding server-rendered page (e.g. dashboard stat cards) after a change. */
  refreshOnChange?: boolean;
  heading?: boolean;
}) {
  const router = useRouter();
  const [snap, setSnap] = useState<StockView>(initial ? { ...initial } : EMPTY);
  const [role, setRole] = useState<string>(initialRole || '');
  const [loading, setLoading] = useState(!initial);
  const [typeFilter, setTypeFilter] = useState<'all' | SourceType>('all');
  const [search, setSearch] = useState('');
  const [showAllHarvests, setShowAllHarvests] = useState(false);
  const [unitModal, setUnitModal] = useState<{ mode: 'create' | 'edit'; unit?: UnitStock } | null>(null);
  const [harvestModal, setHarvestModal] = useState<{ mode: 'create' | 'edit'; harvest?: HarvestRecord; unit?: UnitStock } | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await fetch('/api/admin/stock', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        if (!quiet) toast.error(data.error || 'Could not load stock');
        return;
      }
      const { role: r, ...rest } = data;
      setSnap({ ...EMPTY, ...rest });
      if (r) setRole(r);
    } catch {
      if (!quiet) toast.error('Could not load stock');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(Boolean(initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isAdmin = role === 'admin';
  const units = snap.units || [];
  const harvests = snap.harvests || [];

  const activeCounts = useMemo(() => ({
    cage: units.filter((u) => u.type === 'cage' && u.active).length,
    pond: units.filter((u) => u.type === 'pond' && u.active).length,
    hatchery: units.filter((u) => u.type === 'hatchery' && u.active).length
  }), [units]);

  const dueCount = useMemo(() => units.filter((u) => {
    const s = statusOf(u);
    return s.label === 'Overdue' || s.label === 'Due soon';
  }).length, [units]);

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((u) => {
      if (typeFilter !== 'all' && u.type !== typeFilter) return false;
      if (!q) return true;
      return `${u.label} ${u.number} ${u.name || ''} ${u.notes || ''}`.toLowerCase().includes(q);
    });
  }, [units, typeFilter, search]);

  const visibleHarvests = showAllHarvests ? harvests : harvests.slice(0, 8);

  const refresh = useCallback(async () => {
    await load(true);
    onChange?.();
    if (refreshOnChange) router.refresh();
  }, [load, onChange, refreshOnChange, router]);

  async function deleteUnit(u: UnitStock) {
    if (!window.confirm(`Delete ${u.label}?${u.harvestsCount ? ` Its ${u.harvestsCount} harvest record${u.harvestsCount === 1 ? '' : 's'} will stay in the harvest history.` : ''}`)) return;
    const res = await fetch(`/api/admin/stock/units?id=${encodeURIComponent(u.id)}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(data.error || 'Could not delete unit');
    toast.success(`${u.label} deleted`);
    refresh();
  }

  async function deleteHarvest(h: HarvestRecord) {
    if (!window.confirm(`Delete harvest from ${h.unitLabel} on ${fmtDate(h.harvestDate)} (${h.pieces} pcs / ${h.weightKg} kg)?`)) return;
    const res = await fetch(`/api/admin/stock/harvest?id=${encodeURIComponent(h.id)}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(data.error || 'Could not delete harvest');
    toast.success('Harvest record deleted');
    refresh();
  }

  const activeUnits = units.filter((u) => u.active);

  return (
    <section className="space-y-4">
      {heading && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-primary flex items-center gap-2">
              <Fish className="w-5 h-5 text-[var(--accent)]" /> Cages, Ponds &amp; Hatcheries
            </h2>
            <p className="text-sm text-muted mt-1">
              Live stock per unit: stocking dates, expected harvests, and size 4 / 5 / 6 harvest records with pieces and kg.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <button
                onClick={() => setUnitModal({ mode: 'create' })}
                className="btn-glass !py-2 !px-3 text-xs"
              >
                <Plus className="w-3.5 h-3.5" /> Add unit
              </button>
            )}
            <button
              onClick={() => setHarvestModal({ mode: 'create' })}
              disabled={activeUnits.length === 0}
              className="btn-primary !py-2 !px-3.5 text-xs disabled:opacity-40"
              title={activeUnits.length === 0 ? 'Add a cage, pond or hatchery first' : 'Record a harvest'}
            >
              <PackagePlus className="w-3.5 h-3.5" /> Record harvest
            </button>
          </div>
        </div>
      )}

      {/* Quick unit summary + filters */}
      <div className="glass-strong rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setTypeFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${typeFilter === 'all' ? 'bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] text-white' : 'text-secondary hover:text-primary hover:bg-[var(--surface)]'}`}
          >
            All units <span className="opacity-75">({units.length})</span>
          </button>
          {TYPES.map((t) => {
            const meta = TYPE_META[t];
            const Icon = meta.Icon;
            return (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${typeFilter === t ? 'bg-gradient-to-br from-[var(--accent-light)] to-[var(--accent)] text-white' : 'text-secondary hover:text-primary hover:bg-[var(--surface)]'}`}
              >
                <Icon className="w-3.5 h-3.5" /> {meta.plural} <span className="opacity-75">({activeCounts[t]} active)</span>
              </button>
            );
          })}
          <div className="relative ml-auto w-full sm:w-48">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find cage / pond..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[var(--border-color)] bg-transparent text-primary placeholder:text-muted outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {dueCount > 0 && (
          <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {dueCount} unit{dueCount === 1 ? '' : 's'} due for harvest within 7 days or overdue.
          </div>
        )}

        {loading && units.length === 0 ? (
          <div className="py-8 text-center"><Loader2 className="w-5 h-5 animate-spin text-[var(--accent)] mx-auto" /></div>
        ) : units.length === 0 ? (
          <div className="text-center py-7 space-y-3">
            <Boxes className="w-8 h-8 text-muted mx-auto" />
            <p className="text-sm text-muted max-w-md mx-auto">
              No cages, ponds or hatcheries yet. Add them once — then every harvest is recorded per unit with dates, sizes 4/5/6, pieces and quantity per kg.
            </p>
            {isAdmin ? (
              <button onClick={() => setUnitModal({ mode: 'create' })} className="btn-primary !py-2 !px-4 text-xs">
                <Plus className="w-3.5 h-3.5" /> Add your first cage / pond / hatchery
              </button>
            ) : (
              <p className="text-xs text-muted">Ask an admin to set up the farm units.</p>
            )}
          </div>
        ) : filteredUnits.length === 0 ? (
          <p className="text-sm text-muted text-center py-6">No units match this filter.</p>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredUnits.map((u) => {
              const meta = TYPE_META[u.type];
              const Icon = meta.Icon;
              const st = statusOf(u);
              return (
                <div key={u.id} className={`glass rounded-2xl p-4 flex flex-col gap-3 ${!u.active ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-primary flex items-center gap-1.5 truncate">
                        <Icon className="w-4 h-4 text-[var(--accent)] shrink-0" /> {u.label}
                        {u.name && <span className="text-xs font-normal text-muted truncate">· {u.name}</span>}
                      </p>
                      <p className="text-[11px] text-muted mt-0.5">{st.detail}</p>
                    </div>
                    <span className={`badge !text-[10px] !py-0.5 border shrink-0 ${TONE_CLASS[st.tone] || TONE_CLASS.muted}`}>{st.label}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    <div className="flex items-center gap-1.5 text-muted"><CalendarDays className="w-3 h-3 shrink-0" /> Stocked</div>
                    <div className="text-secondary text-right">{fmtDate(u.stockDate)}</div>
                    <div className="flex items-center gap-1.5 text-muted"><Clock className="w-3 h-3 shrink-0" /> Expected harvest</div>
                    <div className="text-secondary text-right">{fmtDate(u.expectedHarvestDate)}</div>
                    <div className="flex items-center gap-1.5 text-muted"><Scale className="w-3 h-3 shrink-0" /> Harvested to date</div>
                    <div className="text-secondary text-right font-medium">{u.piecesHarvested.toLocaleString()} pcs · {u.kgHarvested.toLocaleString()} kg</div>
                  </div>

                  {u.lastSizes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {u.lastSizes.map((s) => (
                        <span key={s.size} className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border-color)] text-secondary">
                          S{s.size}: {s.pieces} pcs · {s.weightKg} kg · {s.pcsPerKg}/kg
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--border-color)] mt-auto">
                    <button
                      onClick={() => setHarvestModal({ mode: 'create', unit: u })}
                      disabled={!u.active}
                      className="btn-primary !py-1.5 !px-2.5 text-[11px] disabled:opacity-40"
                    >
                      <PackagePlus className="w-3 h-3" /> Harvest
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          onClick={() => setUnitModal({ mode: 'edit', unit: u })}
                          className="btn-glass !py-1.5 !px-2 text-[11px]"
                          title="Edit unit / schedule"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => deleteUnit(u)}
                          className="btn-glass !py-1.5 !px-2 text-[11px] ml-auto text-red-500 hover:text-red-600"
                          title="Delete unit"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Harvest records */}
      <div className="glass-strong rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-primary flex items-center gap-2 text-sm">
            <History className="w-4 h-4 text-[var(--accent)]" /> Recent harvests
            <span className="text-[11px] font-normal text-muted">· sizes 4, 5 &amp; 6</span>
          </h3>
          {harvests.length > 8 && (
            <button onClick={() => setShowAllHarvests((v) => !v)} className="text-xs text-[var(--accent)] hover:underline flex items-center gap-1">
              {showAllHarvests ? 'Show fewer' : `Show all ${harvests.length}`}
              <ChevronDown className={`w-3 h-3 transition-transform ${showAllHarvests ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>

        {harvests.length === 0 ? (
          <p className="text-sm text-muted text-center py-5">No harvests recorded yet.</p>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-xs min-w-[760px]">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-muted">
                  <th className="px-2 py-2">Unit</th>
                  <th className="px-2 py-2">Harvest day &amp; time</th>
                  <th className="px-2 py-2">Stock date</th>
                  <th className="px-2 py-2">Expected</th>
                  <th className="px-2 py-2">Sizes (pieces · kg · qty/kg)</th>
                  <th className="px-2 py-2 text-right">Total</th>
                  {isAdmin && <th className="px-2 py-2" />}
                </tr>
              </thead>
              <tbody>
                {visibleHarvests.map((h) => (
                  <tr key={h.id} className="border-t border-[var(--border-color)] align-top">
                    <td className="px-2 py-2.5">
                      <p className="font-semibold text-primary whitespace-nowrap">{h.unitLabel}</p>
                      {h.note && <p className="text-[10px] text-muted max-w-[150px] truncate" title={h.note}>{h.note}</p>}
                    </td>
                    <td className="px-2 py-2.5 text-secondary whitespace-nowrap">{fmtDateTime(h.harvestDate)}</td>
                    <td className="px-2 py-2.5 text-muted whitespace-nowrap">{fmtDate(h.stockDate)}</td>
                    <td className="px-2 py-2.5 text-muted whitespace-nowrap">{fmtDate(h.expectedHarvestDate)}</td>
                    <td className="px-2 py-2.5">
                      {h.sizes.length === 0 ? (
                        <span className="text-muted">— (not broken down)</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {h.sizes.map((s) => (
                            <span key={s.size} className="px-1.5 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--border-color)] text-[10px] text-secondary whitespace-nowrap">
                              {sizeLabel(s)}
                            </span>
                          ))}
                        </div>
                      )}
                      {h.recordedBy && <p className="text-[10px] text-muted mt-1">by {h.recordedBy}</p>}
                    </td>
                    <td className="px-2 py-2.5 text-right whitespace-nowrap">
                      <p className="font-semibold text-primary">{h.pieces.toLocaleString()} pcs</p>
                      <p className="text-secondary">{h.weightKg.toLocaleString()} kg</p>
                      <p className="text-[10px] text-muted">{h.avgPcsPerKg}/kg</p>
                    </td>
                    {isAdmin && (
                      <td className="px-2 py-2.5">
                        <div className="flex gap-1 justify-end">
                          <button
                            onClick={() => setHarvestModal({ mode: 'edit', harvest: h })}
                            className="p-1.5 rounded-lg hover:bg-[var(--surface)] text-muted hover:text-[var(--accent)]"
                            title="Edit harvest"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteHarvest(h)}
                            className="p-1.5 rounded-lg hover:bg-[var(--surface)] text-muted hover:text-red-500"
                            title="Delete harvest"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {unitModal && (
        <UnitFormModal
          mode={unitModal.mode}
          unit={unitModal.unit}
          onClose={() => setUnitModal(null)}
          onSaved={async () => { setUnitModal(null); await refresh(); }}
        />
      )}
      {harvestModal && (
        <HarvestFormModal
          mode={harvestModal.mode}
          harvest={harvestModal.harvest}
          defaultUnit={harvestModal.unit}
          units={units}
          onClose={() => setHarvestModal(null)}
          onSaved={async () => { setHarvestModal(null); await refresh(); }}
        />
      )}
    </section>
  );
}

// ===================== UNIT FORM MODAL =====================

function UnitFormModal({
  mode, unit, onClose, onSaved
}: {
  mode: 'create' | 'edit';
  unit?: UnitStock;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [creationMode, setCreationMode] = useState<'single' | 'bulk'>('single');
  const [type, setType] = useState<SourceType>(unit?.type || 'cage');
  const [number, setNumber] = useState(unit?.number || '');
  const [name, setName] = useState(unit?.name || '');
  const [capacity, setCapacity] = useState(unit?.capacityPieces != null ? String(unit.capacityPieces) : '');
  const [stockDate, setStockDate] = useState(dateInputValue(unit?.stockDate));
  const [expected, setExpected] = useState(dateInputValue(unit?.expectedHarvestDate));
  const [notes, setNotes] = useState(unit?.notes || '');
  const [active, setActive] = useState(unit?.active ?? true);
  const [bulkFrom, setBulkFrom] = useState('1');
  const [bulkTo, setBulkTo] = useState('50');
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      let res: Response;
      if (mode === 'edit' && unit) {
        res = await fetch('/api/admin/stock/units', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: unit.id, type, number, name: name.trim() || null,
            capacityPieces: capacity === '' ? null : Number(capacity),
            stockDate: stockDate || null, expectedHarvestDate: expected || null,
            notes: notes.trim() || null, active
          })
        });
      } else if (creationMode === 'bulk') {
        res = await fetch('/api/admin/stock/units', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'bulk', type, from: Number(bulkFrom), to: Number(bulkTo) })
        });
      } else {
        res = await fetch('/api/admin/stock/units', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type, number: number.trim(), name: name.trim() || null,
            capacityPieces: capacity === '' ? null : Number(capacity),
            stockDate: stockDate || null, expectedHarvestDate: expected || null,
            notes: notes.trim() || null
          })
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || 'Could not save unit'); return; }
      if (mode === 'create' && creationMode === 'bulk') {
        toast.success(`Added ${data.created} ${TYPE_META[type].plural.toLowerCase()}${data.skipped ? ` · skipped ${data.skipped} existing` : ''}`);
      } else {
        toast.success(mode === 'edit' ? `${TYPE_META[type].label} ${number} updated` : `${TYPE_META[type].label} ${number} added`);
      }
      await onSaved();
    } catch {
      toast.error('Connection issue - try again');
    } finally {
      setSaving(false);
    }
  }

  const previewCount = Math.max(0, Math.round(Number(bulkTo)) - Math.round(Number(bulkFrom)) + 1);

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="glass-strong rounded-2xl p-5 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-bold text-lg text-primary">
            {mode === 'edit' ? `Edit ${unit?.label}` : 'Add production unit'}
          </h3>
          <button onClick={onClose} className="text-muted hover:text-primary"><X className="w-5 h-5" /></button>
        </div>

        {mode === 'create' && (
          <div className="flex gap-2 mb-4">
            <button
              type="button"
              onClick={() => setCreationMode('single')}
              className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${creationMode === 'single' ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]' : 'border-[var(--border-color)] text-secondary'}`}
            >
              Single unit
            </button>
            <button
              type="button"
              onClick={() => setCreationMode('bulk')}
              className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${creationMode === 'bulk' ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]' : 'border-[var(--border-color)] text-secondary'}`}
            >
              Add numbered range (1–100+)
            </button>
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="text-[11px] uppercase tracking-wider text-muted">Type</label>
            <div className="grid grid-cols-3 gap-2 mt-1">
              {TYPES.map((t) => {
                const meta = TYPE_META[t];
                const Icon = meta.Icon;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 ${type === t ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]' : 'border-[var(--border-color)] text-secondary hover:text-primary'}`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'create' && creationMode === 'bulk' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted">From number *</label>
                <input type="number" min={1} required className="input-glass mt-1" value={bulkFrom} onChange={(e) => setBulkFrom(e.target.value)} />
              </div>
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted">To number *</label>
                <input type="number" min={1} required className="input-glass mt-1" value={bulkTo} onChange={(e) => setBulkTo(e.target.value)} />
              </div>
              <p className="col-span-2 text-xs text-muted">
                Creates {TYPE_META[type].label} {bulkFrom} to {TYPE_META[type].label} {bulkTo}
                {previewCount > 0 ? ` (${previewCount} unit${previewCount === 1 ? '' : 's'})` : ''}. Numbers that already exist are skipped.
              </p>
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted">{TYPE_META[type].label} number *</label>
                  <input
                    required
                    className="input-glass mt-1"
                    placeholder="e.g. 12"
                    value={number}
                    onChange={(e) => setNumber(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted">Name / note (optional)</label>
                  <input className="input-glass mt-1" placeholder="e.g. Near pump house" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted">Stock date (fish stocked)</label>
                  <input type="date" className="input-glass mt-1" value={stockDate} onChange={(e) => setStockDate(e.target.value)} />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted">Expected harvest date</label>
                  <input type="date" className="input-glass mt-1" value={expected} onChange={(e) => setExpected(e.target.value)} />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted">Capacity (pieces, optional)</label>
                  <input type="number" min={0} className="input-glass mt-1" placeholder="e.g. 2500" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                </div>
                {mode === 'edit' && (
                  <label className="flex items-center gap-2 text-xs text-secondary mt-6">
                    <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (uncheck to retire this unit)
                  </label>
                )}
              </div>
              <div>
                <label className="text-[11px] uppercase tracking-wider text-muted">Notes (optional)</label>
                <textarea rows={2} className="input-glass mt-1" placeholder="Feed plan, observations..." value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </>
          )}

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-glass flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === 'edit' ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {mode === 'edit' ? 'Save changes' : creationMode === 'bulk' ? `Add ${previewCount || ''} ${TYPE_META[type].plural.toLowerCase()}` : `Add ${TYPE_META[type].label}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ===================== HARVEST FORM MODAL =====================

type SizeRowState = { pieces: string; kg: string; pcsPerKg: string };

function emptySizeRows(): Record<number, SizeRowState> {
  return {
    4: { pieces: '', kg: '', pcsPerKg: '' },
    5: { pieces: '', kg: '', pcsPerKg: '' },
    6: { pieces: '', kg: '', pcsPerKg: '' }
  };
}

function HarvestFormModal({
  mode, harvest, defaultUnit, units, onClose, onSaved
}: {
  mode: 'create' | 'edit';
  harvest?: HarvestRecord;
  defaultUnit?: UnitStock;
  units: UnitStock[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const activeUnits = units.filter((u) => u.active);
  // A harvest may reference a unit that was since retired, or a legacy row
  // whose unitId is empty - match by type+number so editing keeps its unit.
  const legacyUnit = harvest && !harvest.unitId
    ? units.find((u) => u.type === harvest.sourceType && u.number === harvest.sourceNumber)
    : undefined;
  const currentUnit = harvest?.unitId
    ? units.find((u) => u.id === harvest.unitId)
    : legacyUnit;
  const initialUnitId = currentUnit?.id || defaultUnit?.id || activeUnits[0]?.id || '';
  const selectableUnits = currentUnit && !currentUnit.active ? [...activeUnits, currentUnit] : activeUnits;
  const [unitId, setUnitId] = useState(initialUnitId);
  const initialUnit = units.find((u) => u.id === initialUnitId);
  const [stockDate, setStockDate] = useState(
    harvest ? dateInputValue(harvest.stockDate) : dateInputValue(initialUnit?.stockDate)
  );
  const [expected, setExpected] = useState(
    harvest ? dateInputValue(harvest.expectedHarvestDate) : dateInputValue(initialUnit?.expectedHarvestDate)
  );
  const [harvestLocal, setHarvestLocal] = useState(
    harvest ? dateTimeInputValue(harvest.harvestDate) : nowDateTimeInput()
  );
  const [note, setNote] = useState(harvest?.note || '');
  const [sizes, setSizes] = useState<Record<number, SizeRowState>>(() => {
    const rows = emptySizeRows();
    for (const s of harvest?.sizes || []) {
      rows[s.size] = { pieces: String(s.pieces), kg: String(s.weightKg), pcsPerKg: String(s.pcsPerKg) };
    }
    return rows;
  });
  const [saving, setSaving] = useState(false);

  function onUnitChange(id: string) {
    setUnitId(id);
    const u = units.find((x) => x.id === id);
    if (u) {
      if (!stockDate) setStockDate(dateInputValue(u.stockDate));
      if (!expected) setExpected(dateInputValue(u.expectedHarvestDate));
    }
  }

  function setSizeField(size: number, field: 'pieces' | 'kg' | 'pcsPerKg', value: string) {
    setSizes((prev) => {
      const row = { ...prev[size], [field]: value };
      const pieces = n(row.pieces);
      const kg = n(row.kg);
      const pcs = n(row.pcsPerKg);
      if (field === 'kg') {
        if (value === '') row.pcsPerKg = '';
        else if (pieces > 0 && kg > 0) row.pcsPerKg = String(round2(pieces / kg));
      } else if (field === 'pcsPerKg') {
        if (value === '') row.kg = '';
        else if (pieces > 0 && pcs > 0) row.kg = String(round3(pieces / pcs));
      } else if (field === 'pieces') {
        if (pieces > 0 && kg > 0) row.pcsPerKg = String(round2(pieces / kg));
        else if (pieces > 0 && pcs > 0 && !row.kg) row.kg = String(round3(pieces / pcs));
      }
      return { ...prev, [size]: row };
    });
  }

  const totals = useMemo(() => {
    let pieces = 0;
    let kg = 0;
    for (const size of SIZES) {
      const r = sizes[size];
      const p = n(r.pieces);
      if (p <= 0) continue;
      let w = n(r.kg);
      if (w <= 0 && n(r.pcsPerKg) > 0) w = p / n(r.pcsPerKg);
      pieces += p;
      kg += w;
    }
    return { pieces, kg: round3(kg), pcsPerKg: kg > 0 ? round2(pieces / kg) : 0 };
  }, [sizes]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!unitId) return toast.error('Pick a cage, pond or hatchery');
    if (!harvestLocal) return toast.error('Enter the harvest date and time');
    const payloadSizes = SIZES.map((size) => {
      const r = sizes[size];
      const pieces = n(r.pieces);
      if (pieces <= 0) return null;
      const kg = n(r.kg);
      const pcs = n(r.pcsPerKg);
      if (kg <= 0 && pcs <= 0) return null;
      return { size, pieces, ...(kg > 0 ? { weightKg: kg } : { pcsPerKg: pcs }) };
    }).filter(Boolean) as { size: number; pieces: number; weightKg?: number; pcsPerKg?: number }[];
    if (payloadSizes.length === 0) return toast.error('Enter pieces for at least one size (4, 5 or 6) with kg or qty per kg');

    setSaving(true);
    try {
      const body = {
        unitId,
        stockDate: stockDate || null,
        expectedHarvestDate: expected || null,
        harvestDate: localInputToIso(harvestLocal),
        sizes: payloadSizes,
        note: note.trim() || null
      };
      const res = await fetch('/api/admin/stock/harvest', {
        method: mode === 'edit' ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'edit' ? { id: harvest?.id, ...body } : body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || 'Could not save harvest'); return; }
      toast.success(mode === 'edit' ? 'Harvest updated' : `Harvest recorded: ${totals.pieces} pcs · ${totals.kg} kg`);
      await onSaved();
    } catch {
      toast.error('Connection issue - try again');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="glass-strong rounded-2xl p-5 sm:p-6 w-full max-w-xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display font-bold text-lg text-primary">
              {mode === 'edit' ? 'Edit harvest' : 'Record harvest'}
            </h3>
            <p className="text-[11px] text-muted">Per-unit harvest with sizes 4, 5 and 6 · pieces counted · kg or qty per kg</p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[11px] uppercase tracking-wider text-muted">Unit *</label>
              <select className="input-glass mt-1" value={unitId} onChange={(e) => onUnitChange(e.target.value)} required>
                <option value="">Select cage / pond / hatchery...</option>
                {selectableUnits.map((u) => (
                  <option key={u.id} value={u.id}>{u.label}{u.name ? ` · ${u.name}` : ''}{!u.active ? ' (inactive)' : ''}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted">Stock date</label>
              <input type="date" className="input-glass mt-1" value={stockDate} onChange={(e) => setStockDate(e.target.value)} />
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-wider text-muted">Expected harvest date</label>
              <input type="date" className="input-glass mt-1" value={expected} onChange={(e) => setExpected(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] uppercase tracking-wider text-muted">Harvest day &amp; time *</label>
              <input type="datetime-local" className="input-glass mt-1" value={harvestLocal} onChange={(e) => setHarvestLocal(e.target.value)} required />
            </div>
          </div>

          <div>
            <label className="text-[11px] uppercase tracking-wider text-muted">Sizes counted</label>
            <div className="mt-1.5 rounded-xl border border-[var(--border-color)] overflow-hidden">
              <div className="grid grid-cols-[52px_1fr_1fr_1fr] gap-2 px-3 py-2 bg-[var(--surface)] text-[10px] uppercase tracking-wider text-muted">
                <span>Size</span>
                <span>Pieces</span>
                <span>Total kg</span>
                <span>Qty per kg (pcs/kg)</span>
              </div>
              {SIZES.map((size) => (
                <div key={size} className="grid grid-cols-[52px_1fr_1fr_1fr] gap-2 px-3 py-2 items-center border-t border-[var(--border-color)]">
                  <span className="font-semibold text-primary text-sm">{size}</span>
                  <input
                    type="number" min={0} step={1} inputMode="numeric" className="input-glass !py-1.5 !px-2 text-xs"
                    placeholder="0" value={sizes[size].pieces}
                    onChange={(e) => setSizeField(size, 'pieces', e.target.value)}
                  />
                  <input
                    type="number" min={0} step="0.01" inputMode="decimal" className="input-glass !py-1.5 !px-2 text-xs"
                    placeholder="0" value={sizes[size].kg}
                    onChange={(e) => setSizeField(size, 'kg', e.target.value)}
                  />
                  <input
                    type="number" min={0} step="0.01" inputMode="decimal" className="input-glass !py-1.5 !px-2 text-xs"
                    placeholder="0" value={sizes[size].pcsPerKg}
                    onChange={(e) => setSizeField(size, 'pcsPerKg', e.target.value)}
                  />
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--surface)] border-t border-[var(--border-color)] text-[11px]">
                <span className="text-muted">Fill pieces + <strong>either</strong> total kg or qty per kg — the other calculates automatically.</span>
                <span className="font-semibold text-primary whitespace-nowrap">
                  Total: {totals.pieces.toLocaleString()} pcs · {totals.kg.toLocaleString()} kg{totals.pcsPerKg > 0 ? ` · ${totals.pcsPerKg}/kg` : ''}
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="text-[11px] uppercase tracking-wider text-muted">Note (optional)</label>
            <input className="input-glass mt-1" placeholder="e.g. partial harvest, grading out, mortality..." value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-glass flex-1 justify-center">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {mode === 'edit' ? 'Save harvest' : 'Record harvest'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

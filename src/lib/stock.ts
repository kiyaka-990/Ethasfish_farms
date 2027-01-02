// Fish-stock domain: production units (numbered cages, ponds, hatcheries)
// -> harvests (pieces counted from the unit, no size grading) -> farm
// stock -> distribution to outlets -> sales at each outlet.
//
// Stock-taking counts the NUMBER OF PIECES taken from a cage/pond/hatchery;
// there is no size (4/5/6) breakdown. Selling is by weight (kg). If a harvest
// was not weighed, its kg is estimated from the prevailing average weight of
// one food-fish piece (DEFAULT_PIECE_WEIGHT_KG until a weighed harvest exists).
// We also keep the stocking date, expected harvest date and the actual harvest
// date + time.
//
// Balances are never stored - they are always derived from the event
// tables, so a missed write can never leave a stale counter behind:
//   farm stock   = harvests - distributions - whole-tilapia POS sales at the farm
//   outlet stock = distributions - manual outlet sales - whole-tilapia POS sales at the outlet
//
// Whole tilapia sold at the POS till is attributed to the cage/pond it came
// from (OrderItem.sourceUnitId). Outlet distributions and counter sales carry
// the same attribution (StockDistribution / OutletSale), so every kilogram can
// be traced back to its source and availability is checked per source.
//
// This file is the single place those numbers are computed and validated.
// Both the REST routes (/api/admin/stock/*) and the stockist agent's tool
// calls go through it, so the chat can never record something the forms
// would have rejected. Every write lands in the audit trail.
import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { logActivity, type ActorType } from './audit';

type DbClient = Prisma.TransactionClient | typeof prisma;

export const DEFAULT_OUTLETS = ['Kisumu', 'Nairobi'];

/** Where fish come from. Cages, ponds and hatcheries are numbered units. */
export const SOURCE_TYPES = ['cage', 'pond', 'hatchery'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const SOURCE_LABELS: Record<SourceType, string> = {
  cage: 'Cage',
  pond: 'Pond',
  hatchery: 'Hatchery'
};

/**
 * Average weight of one food-fish piece (kg) used to estimate harvest weight
 * when staff only count pieces. Grounded in the catalog's ~380 g per whole
 * tilapia; replaced by the measured average as soon as weighed harvests exist.
 */
export const DEFAULT_PIECE_WEIGHT_KG = 0.38;

/** Context in which a stock record is written (a signed-in staff member or an agent). */
export interface StockActor {
  type: ActorType;
  id?: string | null;
  name: string;
}

export type StockResult<T> = { ok: true; record: T } | { ok: false; error: string };

/** A production unit (cage, pond or hatchery) with its harvest roll-up. */
export interface UnitStock {
  id: string;
  type: SourceType;
  number: string;
  label: string; // "Cage 3", "Pond P2", "Hatchery 1"
  name: string | null;
  capacityPieces: number | null;
  stockDate: string | null;
  expectedHarvestDate: string | null;
  notes: string | null;
  active: boolean;
  piecesHarvested: number;
  kgHarvested: number;
  harvestsCount: number;
  lastHarvestAt: string | null;
  lastHarvestPieces: number;
  lastHarvestKg: number;
  avgWeightKg: number;
  /** Harvests recorded from this unit today (EAT). Multiple harvests a day are allowed. */
  harvestsToday: number;
  /** Fish sent out from this unit to outlets. */
  distributedPieces: number;
  distributedKg: number;
  /** Fish sold from this unit (counter sales at outlets + whole-tilapia POS sales). */
  soldPieces: number;
  soldKg: number;
  /** Still on the farm from this unit (not yet sent to an outlet or sold at the farm gate). */
  farmPieces: number;
  farmKg: number;
  /** Still in the business from this unit (farm + outlets). */
  remainingPieces: number;
  remainingKg: number;
  createdAt: string;
  updatedAt: string;
}

/** One harvest record as returned to the admin UI / agents. */
export interface HarvestRecord {
  id: string;
  unitId: string | null;
  unitLabel: string;
  unitName: string | null;
  sourceType: SourceType;
  sourceNumber: string;
  stockDate: string | null;
  expectedHarvestDate: string | null;
  harvestDate: string; // ISO datetime of the actual harvest
  pieces: number; // pieces counted from the unit (no sizes)
  weightKg: number; // measured total, or estimated from the average piece weight
  weightEstimated: boolean;
  avgWeightKg: number; // kg per piece
  note: string | null;
  recordedBy: string | null;
  createdAt: string;
}

export interface DistributionRecord {
  id: string;
  outletId: string;
  outletName: string;
  sourceUnitId: string | null;
  sourceLabel: string | null;
  pieces: number;
  weightKg: number;
  estimated: boolean;
  note: string | null;
  recordedBy: string | null;
  createdAt: string;
}

export interface SourceStock {
  sourceType: SourceType;
  sourceNumber: string;
  label: string;
  pieces: number;
  kg: number;
  harvests: number;
  avgWeightKg: number;
}

export interface OutletStock {
  id: string;
  name: string;
  distributedPieces: number;
  distributedKg: number;
  soldPieces: number;
  soldKg: number;
  revenueKsh: number;
  salesCount: number;
  /** Whole tilapia sold through the POS till at this outlet (subset of soldKg/revenueKsh). */
  posSoldPieces: number;
  posSoldKg: number;
  posRevenueKsh: number;
  posSalesCount: number;
  pieces: number; // in stock at the outlet
  kg: number;
  lowStockPieces: number; // alert threshold (0 = off)
  lowStockKg: number; // alert threshold (0 = off)
  isLow: boolean; // at/below either active threshold
}

/** Availability of one cage/pond's fish at one outlet. */
export interface FreshSourceOutletStock {
  outletId: string;
  outletName: string;
  availablePieces: number;
  availableKg: number;
}

/**
 * Fresh whole-fish (cage/pond) ledger for one numbered unit. Every kilogram
 * harvested, sent out, sold (counter and POS) and still available is shown so
 * POS whole-tilapia sales can be drawn from - and traced to - a real source.
 */
export interface FreshFishSource {
  id: string;
  type: 'cage' | 'pond';
  number: string;
  label: string;
  name: string | null;
  active: boolean;
  harvestedPieces: number;
  harvestedKg: number;
  harvestsCount: number;
  distributedPieces: number;
  distributedKg: number;
  /** POS whole-tilapia sold at the farm gate from this unit. */
  farmSoldKg: number;
  /** Outlet counter sales + outlet POS whole-tilapia sales from this unit. */
  outletSoldKg: number;
  /** Available at the farm gate (harvested - distributed - farm POS sales). */
  farmPieces: number;
  farmKg: number;
  /** Still in the business from this unit (farm + outlets). */
  remainingPieces: number;
  remainingKg: number;
  outlets: FreshSourceOutletStock[];
}

export interface FreshFishLedger {
  sources: FreshFishSource[];
  pos: {
    kg: number;
    pieces: number;
    amountKsh: number;
    count: number;
    farm: { kg: number; pieces: number; amountKsh: number; count: number };
    outlet: { kg: number; pieces: number; amountKsh: number; count: number };
  };
}

export interface StockSnapshot {
  harvested: { pieces: number; kg: number; count: number };
  distributed: { pieces: number; kg: number; count: number };
  /** All fresh-fish sales: outlet counter sales + whole-tilapia POS sales (farm and outlets). */
  sold: { pieces: number; kg: number; amountKsh: number; count: number };
  /** Whole-tilapia POS sales only (subset of `sold`). */
  posSales: FreshFishLedger['pos'];
  farm: { pieces: number; kg: number }; // still on the farm, undistributed and unsold
  /** Average weight of a food-fish piece, from cage + pond harvests only. */
  avgWeightKg: number;
  today: { harvests: number; pieces: number; kg: number };
  sources: SourceStock[];
  /** Cage/pond ledgers with source-level availability for POS and attribution. */
  freshSources: FreshFishSource[];
  byType: Record<SourceType, { pieces: number; kg: number; units: number; harvests: number }>;
  outlets: OutletStock[];
  /** Outlets currently at/below their low-stock thresholds - the alert list. */
  lowStock: { count: number; outlets: OutletStock[] };
  /** All production units (active and inactive), with their harvest roll-ups. */
  units: UnitStock[];
  /** Most recent harvests (pieces counted per unit). */
  harvests: HarvestRecord[];
  /** Most recent send-outs to outlets, newest first. */
  distributions: DistributionRecord[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const nonNeg = (n: number) => (n > 0 ? r2(n) : 0);

function coerceUnitType(value: string | undefined | null): SourceType {
  const t = (value || '').trim().toLowerCase();
  return (SOURCE_TYPES as readonly string[]).includes(t) ? (t as SourceType) : 'cage';
}

export function sourceLabel(sourceType: string, sourceNumber: string) {
  const label = SOURCE_LABELS[sourceType as SourceType] ?? sourceType;
  return `${label} ${sourceNumber ?? ''}`.trim();
}

/** The two standing outlets - cheap idempotent create so an already-provisioned DB has them. */
export async function ensureDefaultOutlets() {
  for (const name of DEFAULT_OUTLETS) {
    await prisma.outlet.upsert({ where: { name }, update: {}, create: { name } }).catch(() => {});
  }
}

export async function findOutlet(name: string) {
  const q = (name || '').trim();
  if (!q) return null;
  const exact = await prisma.outlet.findFirst({ where: { name: { equals: q, mode: 'insensitive' } } });
  if (exact) return exact;
  return prisma.outlet.findFirst({ where: { name: { contains: q, mode: 'insensitive' }, active: true } });
}

/** Start of today in Nairobi (EAT) so "today" matches the farm's calendar. */
export function startOfTodayEAT() {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
  return new Date(`${day}T00:00:00+03:00`);
}

const unitTypeOrder: Record<string, number> = { cage: 0, pond: 1, hatchery: 2 };

function sortUnits<T extends { type: string; number: string }>(units: T[]): T[] {
  return [...units].sort((a, b) => {
    const t = (unitTypeOrder[a.type] ?? 9) - (unitTypeOrder[b.type] ?? 9);
    if (t !== 0) return t;
    return a.number.localeCompare(b.number, undefined, { numeric: true, sensitivity: 'base' });
  });
}

function toHarvestRecord(h: {
  id: string;
  unitId: string | null;
  sourceType: string;
  sourceNumber: string;
  stockDate: Date | null;
  expectedHarvestDate: Date | null;
  harvestDate: Date;
  pieces: number;
  weightKg: number;
  weightEstimated: boolean;
  note: string | null;
  recordedBy: string | null;
  createdAt: Date;
  unit?: { name: string | null } | null;
}): HarvestRecord {
  return {
    id: h.id,
    unitId: h.unitId,
    unitLabel: sourceLabel(h.sourceType, h.sourceNumber),
    unitName: h.unit?.name ?? null,
    sourceType: (SOURCE_TYPES as readonly string[]).includes(h.sourceType) ? (h.sourceType as SourceType) : 'cage',
    sourceNumber: h.sourceNumber,
    stockDate: h.stockDate ? h.stockDate.toISOString() : null,
    expectedHarvestDate: h.expectedHarvestDate ? h.expectedHarvestDate.toISOString() : null,
    harvestDate: h.harvestDate.toISOString(),
    pieces: h.pieces,
    weightKg: r3(h.weightKg),
    weightEstimated: h.weightEstimated,
    avgWeightKg: h.pieces > 0 ? r3(h.weightKg / h.pieces) : 0,
    note: h.note,
    recordedBy: h.recordedBy,
    createdAt: h.createdAt.toISOString()
  };
}

function toUnitStock(
  u: {
    id: string;
    type: string;
    number: string;
    name: string | null;
    capacityPieces: number | null;
    stockDate: Date | null;
    expectedHarvestDate: Date | null;
    notes: string | null;
    active: boolean;
    createdAt: Date;
    updatedAt: Date;
  },
  allHarvests: {
    unitId: string | null;
    sourceType: string;
    sourceNumber: string;
    harvestDate: Date;
    pieces: number;
    weightKg: number;
  }[],
  ledgerById: Map<string, FreshFishSource>,
  distByUnit: Map<string, { pieces: number; kg: number }>,
  todayStart: Date
): UnitStock {
  const type = coerceUnitType(u.type);
  const mine = allHarvests.filter(
    (h) => h.unitId === u.id || (h.sourceType === type && h.sourceNumber === u.number)
  );
  const piecesHarvested = mine.reduce((n, h) => n + h.pieces, 0);
  const kgHarvested = r3(mine.reduce((n, h) => n + h.weightKg, 0));
  const latest = mine[0];
  const harvestsToday = mine.filter((h) => h.harvestDate >= todayStart).length;

  const fs = ledgerById.get(u.id);
  let distributedPieces: number;
  let distributedKg: number;
  let soldPieces: number;
  let soldKg: number;
  let farmPieces: number;
  let farmKg: number;
  let remainingPieces: number;
  let remainingKg: number;
  if (fs) {
    distributedPieces = fs.distributedPieces;
    distributedKg = fs.distributedKg;
    // Sold = harvested minus what is still in the business (sold fish are the
    // only thing that leaves the farm + outlet pool).
    soldPieces = Math.max(0, Math.round(fs.harvestedPieces - fs.remainingPieces));
    soldKg = r3(Math.max(0, fs.harvestedKg - fs.remainingKg));
    farmPieces = fs.farmPieces;
    farmKg = fs.farmKg;
    remainingPieces = fs.remainingPieces;
    remainingKg = fs.remainingKg;
  } else {
    const d = distByUnit.get(u.id);
    distributedPieces = Math.round(d?.pieces ?? 0);
    distributedKg = r3(d?.kg ?? 0);
    soldPieces = 0;
    soldKg = 0;
    farmPieces = Math.max(0, piecesHarvested - distributedPieces);
    farmKg = nonNeg(kgHarvested - distributedKg);
    remainingPieces = farmPieces;
    remainingKg = farmKg;
  }

  return {
    id: u.id,
    type,
    number: u.number,
    label: sourceLabel(type, u.number),
    name: u.name,
    capacityPieces: u.capacityPieces,
    stockDate: u.stockDate ? u.stockDate.toISOString() : null,
    expectedHarvestDate: u.expectedHarvestDate ? u.expectedHarvestDate.toISOString() : null,
    notes: u.notes,
    active: u.active,
    piecesHarvested,
    kgHarvested,
    harvestsCount: mine.length,
    lastHarvestAt: latest ? latest.harvestDate.toISOString() : null,
    lastHarvestPieces: latest?.pieces ?? 0,
    lastHarvestKg: latest ? r3(latest.weightKg) : 0,
    avgWeightKg: piecesHarvested > 0 ? r3(kgHarvested / piecesHarvested) : 0,
    harvestsToday,
    distributedPieces,
    distributedKg,
    soldPieces,
    soldKg,
    farmPieces,
    farmKg,
    remainingPieces,
    remainingKg,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString()
  };
}

export async function listHarvests(limit = 100): Promise<HarvestRecord[]> {
  const rows = await prisma.harvest.findMany({
    orderBy: [{ harvestDate: 'desc' }, { createdAt: 'desc' }],
    take: Math.min(Math.max(limit, 1), 500),
    include: { unit: { select: { name: true } } }
  });
  return rows.map(toHarvestRecord);
}

export async function listDistributions(limit = 30): Promise<DistributionRecord[]> {
  const rows = await prisma.stockDistribution.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: Math.min(Math.max(limit, 1), 200),
    include: { outlet: { select: { name: true } } }
  });
  return rows.map((d) => ({
    id: d.id,
    outletId: d.outletId,
    outletName: d.outlet?.name ?? d.outletId,
    sourceUnitId: d.sourceUnitId,
    sourceLabel: d.sourceLabel,
    pieces: d.pieces,
    weightKg: r3(d.weightKg),
    estimated: d.estimated,
    note: d.note,
    recordedBy: d.recordedBy,
    createdAt: d.createdAt.toISOString()
  }));
}

export async function listUnits(): Promise<UnitStock[]> {
  const snap = await getStockSnapshot();
  return snap.units;
}

// ===================== FRESH WHOLE-FISH LEDGER =====================

interface LedgerState {
  id: string;
  type: 'cage' | 'pond';
  number: string;
  name: string | null;
  active: boolean;
  order: number;
  harvestKg: number;
  harvestPieces: number;
  harvestsCount: number;
  distKg: number;
  distPieces: number;
  farmSoldKg: number;
  farmSoldPieces: number;
  outletSoldKg: number;
  outletSoldPieces: number;
  outlets: Map<string, { kg: number; pieces: number }>;
}

function stateAvgWeight(s: LedgerState) {
  return s.harvestPieces > 0 && s.harvestKg > 0 ? s.harvestKg / s.harvestPieces : DEFAULT_PIECE_WEIGHT_KG;
}

function addOutletAvail(s: LedgerState, outletId: string, kg: number, pieces: number) {
  const cur = s.outlets.get(outletId) ?? { kg: 0, pieces: 0 };
  cur.kg += kg;
  cur.pieces += pieces;
  s.outlets.set(outletId, cur);
}

/**
 * Greedily attributes an amount to sources with the most available first.
 * Used for distributions, counter sales and legacy rows without a recorded
 * source so every kilogram stays traceable to a cage/pond.
 */
function allocateFromSources(
  states: LedgerState[],
  amountKg: number,
  capFn: (s: LedgerState) => number,
  take: (s: LedgerState, kg: number) => void
) {
  let left = amountKg;
  const candidates = states
    .filter((s) => capFn(s) > 1e-9)
    .sort((a, b) => capFn(b) - capFn(a) || a.order - b.order);
  for (const s of candidates) {
    if (left <= 1e-9) break;
    const cap = capFn(s);
    if (!(cap > 1e-9)) continue;
    const kg = Math.min(cap, left);
    take(s, kg);
    left -= kg;
  }
  return amountKg - left;
}

/** Availability of a fresh source at a selling point (null outletId = farm gate). */
export function freshSourceAvailableKg(source: FreshFishSource, outletId: string | null): number {
  if (!outletId) return source.farmKg;
  return source.outlets.find((o) => o.outletId === outletId)?.availableKg ?? 0;
}

/**
 * Derives the cage/pond ledger from harvests, distributions, outlet counter
 * sales and POS whole-tilapia order items. Balances are never stored.
 */
export async function getFreshFishLedger(client: DbClient = prisma): Promise<FreshFishLedger> {
  const db = client as any;
  const [unitsRaw, outletsRaw, harvests, dists, sales, posOrders] = await Promise.all([
    db.productionUnit.findMany({ where: { type: { in: ['cage', 'pond'] } } }),
    db.outlet.findMany({ select: { id: true, name: true } }),
    db.harvest.findMany({
      where: { sourceType: { in: ['cage', 'pond'] } },
      orderBy: [{ harvestDate: 'asc' }, { createdAt: 'asc' }]
    }),
    db.stockDistribution.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { sourceUnit: { select: { id: true, type: true } } }
    }),
    db.outletSale.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { sourceUnit: { select: { id: true, type: true } } }
    }),
    db.order.findMany({
      where: { channel: 'pos', status: { not: 'cancelled' }, items: { some: { weightKg: { gt: 0 } } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        salesPoint: true,
        items: {
          where: { weightKg: { gt: 0 } },
          select: {
            id: true,
            weightKg: true,
            lineTotal: true,
            sourceUnitId: true,
            sourceUnit: { select: { id: true, type: true } }
          }
        }
      }
    })
  ]);

  const sortedUnits: Array<{ id: string; type: string; number: string; name: string | null; active: boolean }> =
    sortUnits(unitsRaw as { type: string; number: string }[]) as Array<{ id: string; type: string; number: string; name: string | null; active: boolean }>;
  const states: LedgerState[] = sortedUnits.map((u, i) => ({
    id: u.id,
    type: u.type === 'pond' ? 'pond' : 'cage',
    number: u.number,
    name: u.name,
    active: u.active,
    order: i,
    harvestKg: 0,
    harvestPieces: 0,
    harvestsCount: 0,
    distKg: 0,
    distPieces: 0,
    farmSoldKg: 0,
    farmSoldPieces: 0,
    outletSoldKg: 0,
    outletSoldPieces: 0,
    outlets: new Map()
  }));
  const stateById = new Map(states.map((s) => [s.id, s]));
  const stateByTypeNumber = new Map(states.map((s) => [`${s.type}:${s.number}`, s]));
  const outletNames = new Map<string, string>((outletsRaw as { id: string; name: string }[]).map((o) => [o.id, o.name]));

  for (const h of harvests as { unitId: string | null; sourceType: string; sourceNumber: string; pieces: number; weightKg: number }[]) {
    const type = coerceUnitType(h.sourceType);
    if (type !== 'cage' && type !== 'pond') continue;
    let st = h.unitId ? stateById.get(h.unitId) : undefined;
    if (!st) st = stateByTypeNumber.get(`${type}:${h.sourceNumber}`);
    if (!st) continue;
    st.harvestKg += h.weightKg;
    st.harvestPieces += h.pieces;
    st.harvestsCount += 1;
  }

  const unknownDists: { outletId: string; kg: number; pieces: number }[] = [];
  const unknownSales: { outletId: string; kg: number; pieces: number; isPos: boolean }[] = [];
  const unknownFarmPos: number[] = [];

  const pos = {
    kg: 0,
    pieces: 0,
    amountKsh: 0,
    count: 0,
    farm: { kg: 0, pieces: 0, amountKsh: 0, count: 0 },
    outlet: { kg: 0, pieces: 0, amountKsh: 0, count: 0 }
  };

  const isFoodType = (t: string | undefined | null) => !t || t === 'cage' || t === 'pond';

  for (const d of dists as any[]) {
    if (!isFoodType(d.sourceUnit?.type)) continue; // fingerlings/hatchery stock is not whole tilapia
    const st = d.sourceUnitId ? stateById.get(d.sourceUnitId) : undefined;
    if (!st) {
      unknownDists.push({ outletId: d.outletId, kg: d.weightKg, pieces: d.pieces });
      continue;
    }
    st.distKg += d.weightKg;
    st.distPieces += d.pieces;
    addOutletAvail(st, d.outletId, d.weightKg, d.pieces);
  }

  for (const x of sales as any[]) {
    if (!isFoodType(x.sourceUnit?.type)) continue;
    const st = x.sourceUnitId ? stateById.get(x.sourceUnitId) : undefined;
    if (!st) {
      unknownSales.push({ outletId: x.outletId, kg: x.weightKg, pieces: x.pieces, isPos: false });
      continue;
    }
    st.outletSoldKg += x.weightKg;
    st.outletSoldPieces += x.pieces;
    addOutletAvail(st, x.outletId, -x.weightKg, -x.pieces);
  }

  for (const order of posOrders as any[]) {
    const sp = (order.salesPoint || '').trim();
    const isFarm = !sp || sp.toLowerCase() === 'farm' || sp.toLowerCase() === 'farm gate';
    let orderKg = 0;
    let orderAmount = 0;
    for (const it of order.items as any[]) {
      const kg = it.weightKg ?? 0;
      if (!(kg > 0)) continue;
      orderKg += kg;
      orderAmount += it.lineTotal;
      const foodSource = isFoodType(it.sourceUnit?.type);
      const st = foodSource && it.sourceUnitId ? stateById.get(it.sourceUnitId) : undefined;
      if (st) {
        if (isFarm) {
          const pc = kg / stateAvgWeight(st);
          st.farmSoldKg += kg;
          st.farmSoldPieces += pc;
          pos.farm.pieces += pc;
        } else {
          const pc = kg / stateAvgWeight(st);
          st.outletSoldKg += kg;
          st.outletSoldPieces += pc;
          addOutletAvail(st, sp, -kg, -pc);
          pos.outlet.pieces += pc;
        }
      } else if (isFarm) {
        unknownFarmPos.push(kg);
      } else {
        unknownSales.push({ outletId: sp, kg, pieces: 0, isPos: true });
      }
    }
    if (!(orderKg > 0)) continue;
    if (isFarm) {
      pos.farm.kg += orderKg;
      pos.farm.amountKsh += orderAmount;
      pos.farm.count += 1;
    } else {
      pos.outlet.kg += orderKg;
      pos.outlet.amountKsh += orderAmount;
      pos.outlet.count += 1;
    }
    pos.kg += orderKg;
    pos.amountKsh += orderAmount;
    pos.count += 1;
  }

  // Legacy rows that never recorded a source are attributed to the largest
  // available cage/pond so stock totals still add up.
  const farmCap = (s: LedgerState) => Math.max(0, s.harvestKg - s.distKg - s.farmSoldKg);
  for (const d of unknownDists) {
    if (!(d.kg > 0)) continue;
    allocateFromSources(states, d.kg, farmCap, (s, kg) => {
      const pc = d.pieces > 0 ? d.pieces * (kg / d.kg) : 0;
      s.distKg += kg;
      s.distPieces += pc;
      addOutletAvail(s, d.outletId, kg, pc);
    });
  }
  for (const kg of unknownFarmPos) {
    allocateFromSources(states, kg, farmCap, (s, takeKg) => {
      const pc = takeKg / stateAvgWeight(s);
      s.farmSoldKg += takeKg;
      s.farmSoldPieces += pc;
      pos.farm.pieces += pc;
    });
  }
  for (const sale of unknownSales) {
    if (!(sale.kg > 0)) continue;
    const outletCap = (s: LedgerState) => Math.max(0, s.outlets.get(sale.outletId)?.kg ?? 0);
    allocateFromSources(states, sale.kg, outletCap, (s, takeKg) => {
      const pc = sale.isPos
        ? takeKg / stateAvgWeight(s)
        : sale.pieces > 0
          ? sale.pieces * (takeKg / sale.kg)
          : 0;
      s.outletSoldKg += takeKg;
      s.outletSoldPieces += pc;
      addOutletAvail(s, sale.outletId, -takeKg, -pc);
      if (sale.isPos) pos.outlet.pieces += pc;
    });
  }

  pos.kg = r3(pos.kg);
  pos.amountKsh = Math.round(pos.amountKsh);
  pos.farm.kg = r3(pos.farm.kg);
  pos.farm.amountKsh = Math.round(pos.farm.amountKsh);
  pos.farm.pieces = Math.max(0, Math.round(pos.farm.pieces));
  pos.outlet.kg = r3(pos.outlet.kg);
  pos.outlet.amountKsh = Math.round(pos.outlet.amountKsh);
  pos.outlet.pieces = Math.max(0, Math.round(pos.outlet.pieces));
  pos.pieces = pos.farm.pieces + pos.outlet.pieces;

  const sources: FreshFishSource[] = states.map((s) => {
    const farmKg = nonNeg(s.harvestKg - s.distKg - s.farmSoldKg);
    const remainingKg = nonNeg(s.harvestKg - s.farmSoldKg - s.outletSoldKg);
    const outlets: FreshSourceOutletStock[] = [...s.outlets.entries()]
      .map(([outletId, v]) => ({
        outletId,
        outletName: outletNames.get(outletId) || outletId,
        availableKg: r3(Math.max(0, v.kg)),
        availablePieces: Math.max(0, Math.round(v.pieces))
      }))
      .filter((o) => o.availableKg > 0 || o.availablePieces > 0)
      .sort((a, b) => a.outletName.localeCompare(b.outletName));
    return {
      id: s.id,
      type: s.type,
      number: s.number,
      label: sourceLabel(s.type, s.number),
      name: s.name,
      active: s.active,
      harvestedPieces: s.harvestPieces,
      harvestedKg: r3(s.harvestKg),
      harvestsCount: s.harvestsCount,
      distributedPieces: Math.max(0, Math.round(s.distPieces)),
      distributedKg: r3(s.distKg),
      farmSoldKg: r3(s.farmSoldKg),
      outletSoldKg: r3(s.outletSoldKg),
      farmPieces: Math.max(0, Math.round(s.harvestPieces - s.distPieces - s.farmSoldPieces)),
      farmKg: r3(farmKg),
      remainingPieces: Math.max(0, Math.round(s.harvestPieces - s.farmSoldPieces - s.outletSoldPieces)),
      remainingKg: r3(remainingKg),
      outlets
    };
  });

  return { sources, pos };
}

export async function getStockSnapshot(): Promise<StockSnapshot> {
  const [
    outlets, allHarvests, distAgg, saleAgg, unitsRaw, distByOutlet, saleByOutlet, distByUnit, ledger, outletPosItems, distRows
  ] = await Promise.all([
    prisma.outlet.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    prisma.harvest.findMany({
      orderBy: [{ harvestDate: 'desc' }, { createdAt: 'desc' }],
      include: { unit: { select: { name: true } } }
    }),
    prisma.stockDistribution.aggregate({ _sum: { pieces: true, weightKg: true }, _count: true }),
    prisma.outletSale.aggregate({ _sum: { pieces: true, weightKg: true, amountKsh: true }, _count: true }),
    prisma.productionUnit.findMany({ orderBy: [{ type: 'asc' }, { number: 'asc' }] }),
    prisma.stockDistribution.groupBy({ by: ['outletId'], _sum: { pieces: true, weightKg: true } }),
    prisma.outletSale.groupBy({ by: ['outletId'], _sum: { pieces: true, weightKg: true, amountKsh: true }, _count: true }),
    prisma.stockDistribution.groupBy({ by: ['sourceUnitId'], _sum: { pieces: true, weightKg: true } }),
    getFreshFishLedger(),
    prisma.orderItem.findMany({
      where: { weightKg: { gt: 0 }, order: { channel: 'pos', status: { not: 'cancelled' }, salesPoint: { not: 'farm' } } },
      select: { weightKg: true, lineTotal: true, order: { select: { id: true, salesPoint: true } } }
    }),
    prisma.stockDistribution.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 30,
      include: { outlet: { select: { name: true } } }
    })
  ]);

  const startToday = startOfTodayEAT();
  const outletPosMap = new Map<string, { kg: number; amountKsh: number; orderIds: Set<string> }>();
  for (const it of outletPosItems) {
    const key = it.order.salesPoint;
    if (!key) continue;
    const cur = outletPosMap.get(key) ?? { kg: 0, amountKsh: 0, orderIds: new Set<string>() };
    cur.kg += it.weightKg ?? 0;
    cur.amountKsh += it.lineTotal;
    cur.orderIds.add(it.order.id);
    outletPosMap.set(key, cur);
  }

  const harvestedPieces = allHarvests.reduce((n, h) => n + h.pieces, 0);
  const harvestedKg = r3(allHarvests.reduce((n, h) => n + h.weightKg, 0));
  const distributedPieces = distAgg._sum.pieces ?? 0;
  const distributedKg = r3(distAgg._sum.weightKg ?? 0);
  const soldPieces = (saleAgg._sum.pieces ?? 0) + ledger.pos.pieces;
  const soldKg = r3((saleAgg._sum.weightKg ?? 0) + ledger.pos.kg);
  const soldAmountKsh = Math.round((saleAgg._sum.amountKsh ?? 0) + ledger.pos.amountKsh);
  const soldCount = (saleAgg._count ?? 0) + ledger.pos.count;

  // Per-source roll-up (kept for compatibility with the stockist agent).
  const sourceMap = new Map<string, { sourceType: SourceType; sourceNumber: string; pieces: number; kg: number; harvests: number }>();
  for (const h of allHarvests) {
    const type = coerceUnitType(h.sourceType);
    const key = `${type}:${h.sourceNumber}`;
    const cur = sourceMap.get(key) ?? { sourceType: type, sourceNumber: h.sourceNumber, pieces: 0, kg: 0, harvests: 0 };
    cur.pieces += h.pieces;
    cur.kg += h.weightKg;
    cur.harvests += 1;
    sourceMap.set(key, cur);
  }
  const sources: SourceStock[] = [...sourceMap.values()]
    .map((s) => ({
      ...s,
      label: sourceLabel(s.sourceType, s.sourceNumber),
      kg: r3(s.kg),
      avgWeightKg: s.pieces > 0 ? r2(s.kg / s.pieces) : 0
    }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

  // Average weight used to convert between pieces and kg. Hatchery
  // harvests are fingerlings - a few grams each - so including them would
  // wreck the average for the food fish that actually go to outlets.
  const foodPieces = sources
    .filter((s) => s.sourceType === 'cage' || s.sourceType === 'pond')
    .reduce((n, s) => n + s.pieces, 0);
  const foodKg = sources
    .filter((s) => s.sourceType === 'cage' || s.sourceType === 'pond')
    .reduce((n, s) => n + s.kg, 0);
  const avgWeightKg = foodPieces > 0 ? r3(foodKg / foodPieces) : DEFAULT_PIECE_WEIGHT_KG;

  const byType = {
    cage: { pieces: 0, kg: 0, units: 0, harvests: 0 },
    pond: { pieces: 0, kg: 0, units: 0, harvests: 0 },
    hatchery: { pieces: 0, kg: 0, units: 0, harvests: 0 }
  } as StockSnapshot['byType'];
  for (const s of sources) {
    const b = byType[s.sourceType];
    b.pieces += s.pieces;
    b.kg = r3(b.kg + s.kg);
    b.units += 1;
    b.harvests += s.harvests;
  }

  const ledgerById = new Map(ledger.sources.map((s) => [s.id, s]));
  const distByUnitMap = new Map<string, { pieces: number; kg: number }>();
  for (const row of distByUnit) {
    if (!row.sourceUnitId) continue;
    distByUnitMap.set(row.sourceUnitId, {
      pieces: row._sum.pieces ?? 0,
      kg: row._sum.weightKg ?? 0
    });
  }
  const units = sortUnits(
    unitsRaw.map((u) => toUnitStock(u, allHarvests, ledgerById, distByUnitMap, startToday))
  );
  const harvests = allHarvests.slice(0, 60).map(toHarvestRecord);
  const distributions: DistributionRecord[] = distRows.map((d) => ({
    id: d.id,
    outletId: d.outletId,
    outletName: d.outlet?.name ?? d.outletId,
    sourceUnitId: d.sourceUnitId,
    sourceLabel: d.sourceLabel,
    pieces: d.pieces,
    weightKg: r3(d.weightKg),
    estimated: d.estimated,
    note: d.note,
    recordedBy: d.recordedBy,
    createdAt: d.createdAt.toISOString()
  }));

  const outletRows: OutletStock[] = outlets.map((o) => {
    const d = distByOutlet.find((x) => x.outletId === o.id)?._sum;
    const s = saleByOutlet.find((x) => x.outletId === o.id);
    const sSum = s?._sum;
    const posO = outletPosMap.get(o.id) ?? { kg: 0, amountKsh: 0, orderIds: new Set<string>() };
    const distPieces = d?.pieces ?? 0;
    const distKg = r3(d?.weightKg ?? 0);
    const posKg = r3(posO.kg);
    const posPieces = avgWeightKg > 0 ? Math.round(posKg / avgWeightKg) : 0;
    const outPieces = (sSum?.pieces ?? 0) + posPieces;
    const outKg = r3((sSum?.weightKg ?? 0) + posKg);
    const pieces = Math.max(0, distPieces - outPieces);
    const kg = nonNeg(distKg - outKg);
    const lowPieces = o.lowStockPieces > 0 && pieces <= o.lowStockPieces;
    const lowKg = o.lowStockKg > 0 && kg <= o.lowStockKg;
    // Only an outlet that has actually received stock can be "low" - one
    // that has never been distributed to is unstocked, not depleted, and
    // alerting on it from day one would just be noise.
    const everStocked = distPieces > 0 || distKg > 0;
    return {
      id: o.id,
      name: o.name,
      distributedPieces: distPieces,
      distributedKg: distKg,
      soldPieces: outPieces,
      soldKg: outKg,
      revenueKsh: Math.round((sSum?.amountKsh ?? 0) + posO.amountKsh),
      salesCount: (s?._count ?? 0) + posO.orderIds.size,
      posSoldPieces: posPieces,
      posSoldKg: posKg,
      posRevenueKsh: Math.round(posO.amountKsh),
      posSalesCount: posO.orderIds.size,
      pieces,
      kg,
      lowStockPieces: o.lowStockPieces,
      lowStockKg: o.lowStockKg,
      isLow: everStocked && (lowPieces || lowKg)
    };
  });

  const lowOutlets = outletRows.filter((o) => o.isLow);
  const todayHarvests = allHarvests.filter((h) => h.harvestDate >= startToday);

  return {
    harvested: { pieces: harvestedPieces, kg: harvestedKg, count: allHarvests.length },
    distributed: { pieces: distributedPieces, kg: distributedKg, count: distAgg._count },
    sold: { pieces: soldPieces, kg: soldKg, amountKsh: soldAmountKsh, count: soldCount },
    posSales: ledger.pos,
    farm: {
      pieces: Math.max(0, harvestedPieces - distributedPieces - ledger.pos.farm.pieces),
      kg: nonNeg(harvestedKg - distributedKg - ledger.pos.farm.kg)
    },
    avgWeightKg,
    today: {
      harvests: todayHarvests.length,
      pieces: todayHarvests.reduce((n, h) => n + h.pieces, 0),
      kg: r3(todayHarvests.reduce((n, h) => n + h.weightKg, 0))
    },
    sources,
    freshSources: ledger.sources,
    byType,
    outlets: outletRows,
    lowStock: { count: lowOutlets.length, outlets: lowOutlets },
    units,
    harvests,
    distributions
  };
}

/**
 * Fills in the dimension the user didn't type, using the prevailing
 * average weight, so both the piece and the kg balance stay in step when
 * staff record only one of the two. Returns whether a value was derived.
 */
function deriveMissing(pieces: number, weightKg: number, avgWeight: number) {
  let p = Math.max(0, Math.round(pieces));
  let kg = Math.max(0, r2(weightKg));
  let estimated = false;
  if (p > 0 && kg <= 0 && avgWeight > 0) {
    kg = r1(p * avgWeight);
    estimated = true;
  } else if (kg > 0 && p <= 0 && avgWeight > 0) {
    p = Math.max(1, Math.round(kg / avgWeight));
    estimated = true;
  }
  return { pieces: p, weightKg: kg, estimated };
}

// ===================== DATES / VALIDATION =====================

/**
 * Parses a date/datetime coming from a form or API.
 * Date-only strings (YYYY-MM-DD) are anchored at 12:00 Nairobi time so they
 * never drift onto the previous/next day when displayed.
 */
export function parseDateInput(value: unknown): Date | null {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const s = String(value).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T12:00:00+03:00`);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** Parses the piece count taken from a cage/pond/hatchery (the only stock-taking input). */
function parseHarvestPieces(value: unknown): StockResult<number> {
  if (value === undefined || value === null || value === '') {
    return { ok: false, error: 'Enter the number of pieces counted from the cage/unit.' };
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: 'Pieces counted must be greater than 0.' };
  const pieces = Math.round(n);
  if (Math.abs(n - pieces) > 0.0001) return { ok: false, error: 'Pieces counted must be a whole number.' };
  if (pieces > 10_000_000) return { ok: false, error: 'Pieces counted is too large - check the number.' };
  return { ok: true, record: pieces };
}

type ParsedHarvestWeight =
  | { kind: 'absent' }
  | { kind: 'blank' }
  | { kind: 'value'; weightKg: number }
  | { kind: 'error'; error: string };

/** Optional total weight for a harvest; blank means "estimate from average piece weight". */
function parseHarvestWeight(value: unknown): ParsedHarvestWeight {
  if (value === undefined) return { kind: 'absent' };
  if (value === null || value === '') return { kind: 'blank' };
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    return { kind: 'error', error: 'Total weight must be greater than 0 kg (or leave it blank to estimate).' };
  }
  if (n > 1_000_000) return { kind: 'error', error: 'Total weight is too large - check the kg value.' };
  return { kind: 'value', weightKg: r3(n) };
}

/** Average weight of one food-fish piece from weighed cage/pond harvests. */
async function prevailingAvgWeightKg(excludeHarvestId?: string): Promise<number> {
  const agg = await prisma.harvest.aggregate({
    where: {
      ...(excludeHarvestId ? { id: { not: excludeHarvestId } } : {}),
      sourceType: { in: ['cage', 'pond'] },
      pieces: { gt: 0 },
      weightKg: { gt: 0 }
    },
    _sum: { pieces: true, weightKg: true }
  });
  const pieces = agg._sum.pieces ?? 0;
  const kg = agg._sum.weightKg ?? 0;
  return pieces > 0 && kg > 0 ? kg / pieces : DEFAULT_PIECE_WEIGHT_KG;
}

/** Estimated kg for a pieces-only harvest, rounded to 100 g. */
function estimateHarvestWeightKg(pieces: number, avgWeightKg: number) {
  return r2(pieces * avgWeightKg);
}

function parseCapacity(value: unknown): StockResult<number | null> {
  if (value === undefined || value === null || value === '') return { ok: true, record: null };
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: 'Capacity must be 0 or more pieces.' };
  return { ok: true, record: Math.round(n) };
}

// ===================== UNIT CRUD =====================

export interface UnitInput {
  type?: string;
  number?: string;
  name?: string | null;
  capacityPieces?: number | string | null;
  stockDate?: string | Date | null;
  expectedHarvestDate?: string | Date | null;
  notes?: string | null;
  active?: boolean;
}

function serializeUnit(u: {
  id: string;
  type: string;
  number: string;
  name: string | null;
  capacityPieces: number | null;
  stockDate: Date | null;
  expectedHarvestDate: Date | null;
  notes: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  const type = coerceUnitType(u.type);
  return {
    id: u.id,
    type,
    number: u.number,
    label: sourceLabel(type, u.number),
    name: u.name,
    capacityPieces: u.capacityPieces,
    stockDate: u.stockDate ? u.stockDate.toISOString() : null,
    expectedHarvestDate: u.expectedHarvestDate ? u.expectedHarvestDate.toISOString() : null,
    notes: u.notes,
    active: u.active,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString()
  };
}

export async function createUnit(input: UnitInput, actor: StockActor) {
  const type = (input.type || '').trim().toLowerCase();
  if (!(SOURCE_TYPES as readonly string[]).includes(type)) {
    return { ok: false as const, error: 'Unit type must be cage, pond or hatchery.' };
  }
  const number = (input.number || '').trim();
  if (!number) return { ok: false as const, error: `Enter the ${type} number (e.g. 1, 2, 3...).` };
  if (number.length > 20) return { ok: false as const, error: 'Unit number is too long (max 20 characters).' };

  const existing = await prisma.productionUnit.findUnique({ where: { type_number: { type, number } } });
  if (existing) return { ok: false as const, error: `${sourceLabel(type, number)} already exists.` };

  const cap = parseCapacity(input.capacityPieces);
  if (!cap.ok) return cap;
  if ((input.stockDate && !parseDateInput(input.stockDate)) || (input.expectedHarvestDate && !parseDateInput(input.expectedHarvestDate))) {
    return { ok: false as const, error: 'Stock date or expected harvest date is not a valid date.' };
  }

  const unit = await prisma.productionUnit.create({
    data: {
      type,
      number,
      name: (input.name ?? '').trim() || null,
      capacityPieces: cap.record,
      stockDate: parseDateInput(input.stockDate),
      expectedHarvestDate: parseDateInput(input.expectedHarvestDate),
      notes: (input.notes ?? '').trim() || null
    }
  });
  const label = sourceLabel(type, number);
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.unit_create',
    entityType: 'ProductionUnit',
    entityId: unit.id,
    summary: `added ${label}${unit.name ? ` (${unit.name})` : ''}`
  });
  return { ok: true as const, record: serializeUnit(unit) };
}

/** Adds a numbered range in one go, e.g. cages 1–50. Existing numbers are skipped. */
export async function bulkCreateUnits(
  input: { type?: string; from?: number | string; to?: number | string },
  actor: StockActor
) {
  const type = (input.type || '').trim().toLowerCase();
  if (!(SOURCE_TYPES as readonly string[]).includes(type)) {
    return { ok: false as const, error: 'Unit type must be cage, pond or hatchery.' };
  }
  const from = Math.round(Number(input.from));
  const to = Math.round(Number(input.to));
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to < from) {
    return { ok: false as const, error: 'Enter a valid number range (from 1, to a higher number).' };
  }
  if (to - from + 1 > 500) return { ok: false as const, error: 'Add at most 500 units at a time.' };

  const existing = await prisma.productionUnit.findMany({ where: { type }, select: { number: true } });
  const have = new Set(existing.map((u) => u.number));
  const data: { type: string; number: string }[] = [];
  for (let n = from; n <= to; n++) {
    const number = String(n);
    if (!have.has(number)) data.push({ type, number });
  }
  const total = to - from + 1;
  const skipped = total - data.length;
  if (data.length > 0) await prisma.productionUnit.createMany({ data, skipDuplicates: true });

  const label = SOURCE_LABELS[type as SourceType];
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.unit_bulk_create',
    entityType: 'ProductionUnit',
    summary: `added ${data.length} ${label.toLowerCase()}${data.length === 1 ? '' : 's'} (${label} ${from}–${label} ${to})${skipped ? `, skipped ${skipped} existing` : ''}`
  });
  return { ok: true as const, record: { created: data.length, skipped } };
}

export async function updateUnit(id: string, input: UnitInput, actor: StockActor) {
  if (!id) return { ok: false as const, error: 'Unit id is required.' };
  const existing = await prisma.productionUnit.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: 'Unit not found.' };

  const type = input.type !== undefined ? (input.type || '').trim().toLowerCase() : existing.type;
  if (!(SOURCE_TYPES as readonly string[]).includes(type)) {
    return { ok: false as const, error: 'Unit type must be cage, pond or hatchery.' };
  }
  const number = input.number !== undefined ? (input.number || '').trim() : existing.number;
  if (!number) return { ok: false as const, error: `Enter the ${type} number.` };
  if (number.length > 20) return { ok: false as const, error: 'Unit number is too long (max 20 characters).' };

  if (type !== existing.type || number !== existing.number) {
    const clash = await prisma.productionUnit.findUnique({ where: { type_number: { type, number } } });
    if (clash && clash.id !== existing.id) return { ok: false as const, error: `${sourceLabel(type, number)} already exists.` };
  }

  let capacityPieces = existing.capacityPieces;
  if (input.capacityPieces !== undefined) {
    const cap = parseCapacity(input.capacityPieces);
    if (!cap.ok) return cap;
    capacityPieces = cap.record;
  }

  let stockDate = existing.stockDate;
  if (input.stockDate !== undefined) {
    stockDate = parseDateInput(input.stockDate);
    if (input.stockDate && !stockDate) return { ok: false as const, error: 'Stock date is not a valid date.' };
  }
  let expectedHarvestDate = existing.expectedHarvestDate;
  if (input.expectedHarvestDate !== undefined) {
    expectedHarvestDate = parseDateInput(input.expectedHarvestDate);
    if (input.expectedHarvestDate && !expectedHarvestDate) return { ok: false as const, error: 'Expected harvest date is not a valid date.' };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.productionUnit.update({
      where: { id },
      data: {
        type,
        number,
        name: input.name !== undefined ? ((input.name ?? '').trim() || null) : existing.name,
        capacityPieces,
        stockDate,
        expectedHarvestDate,
        notes: input.notes !== undefined ? ((input.notes ?? '').trim() || null) : existing.notes,
        active: input.active !== undefined ? Boolean(input.active) : existing.active
      }
    });
    // Keep harvest history attached to the same unit label after a rename.
    if (type !== existing.type || number !== existing.number) {
      await tx.harvest.updateMany({
        where: { unitId: id },
        data: { sourceType: type, sourceNumber: number }
      });
    }
    return u;
  });

  const oldLabel = sourceLabel(existing.type, existing.number);
  const newLabel = sourceLabel(type, number);
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.unit_update',
    entityType: 'ProductionUnit',
    entityId: updated.id,
    summary: oldLabel !== newLabel ? `renamed ${oldLabel} to ${newLabel}` : `updated ${newLabel}`
  });
  return { ok: true as const, record: serializeUnit(updated) };
}

export async function deleteUnit(id: string, actor: StockActor) {
  if (!id) return { ok: false as const, error: 'Unit id is required.' };
  const existing = await prisma.productionUnit.findUnique({ where: { id }, include: { _count: { select: { harvests: true } } } });
  if (!existing) return { ok: false as const, error: 'Unit not found.' };
  await prisma.productionUnit.delete({ where: { id } });
  const label = sourceLabel(existing.type, existing.number);
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.unit_delete',
    entityType: 'ProductionUnit',
    entityId: id,
    summary: `deleted ${label}${existing._count.harvests ? ` (its ${existing._count.harvests} harvest record${existing._count.harvests === 1 ? '' : 's'} kept in history)` : ''}`
  });
  return { ok: true as const, record: { id, label, keptHarvests: existing._count.harvests } };
}

// ===================== HARVEST CRUD =====================

export interface HarvestInput {
  unitId?: string;
  sourceType?: string;
  sourceNumber?: string;
  stockDate?: string | Date | null;
  expectedHarvestDate?: string | Date | null;
  harvestDate?: string | Date | null;
  /** Pieces counted from the cage/pond/hatchery - the only stock-taking count (no sizes). */
  pieces?: number | string | null;
  /** Optional total weight in kg; blank estimates from the average piece weight. */
  weightKg?: number | string | null;
  note?: string | null;
}

async function resolveHarvestUnit(input: Pick<HarvestInput, 'unitId' | 'sourceType' | 'sourceNumber'>) {
  let unit = null;
  if (input.unitId) {
    unit = await prisma.productionUnit.findUnique({ where: { id: input.unitId } });
    if (!unit) return { ok: false as const, error: 'Selected cage/pond/hatchery was not found - refresh and pick it again.' };
  } else {
    const sourceType = coerceUnitType(input.sourceType);
    const sourceNumber = (input.sourceNumber || '').trim() || (sourceType === 'hatchery' ? '1' : '');
    if (!sourceNumber) return { ok: false as const, error: `A ${sourceType} number is required (e.g. 3).` };
    unit = await prisma.productionUnit.findUnique({ where: { type_number: { type: sourceType, number: sourceNumber } } });
    if (!unit) return { ok: false as const, error: `${sourceLabel(sourceType, sourceNumber)} is not set up yet - add it under Units first.` };
  }
  if (!unit.active) return { ok: false as const, error: `${sourceLabel(unit.type, unit.number)} is inactive - reactivate it or pick another unit.` };
  return { ok: true as const, unit };
}

function harvestWeightText(weightKg: number, estimated: boolean) {
  return estimated ? `~${r2(weightKg)} kg est.` : `${r2(weightKg)} kg`;
}

export async function recordHarvest(
  input: HarvestInput,
  actor: StockActor
): Promise<
  StockResult<{
    id: string;
    unitId: string;
    sourceType: SourceType;
    sourceNumber: string;
    label: string;
    pieces: number;
    weightKg: number;
    weightEstimated: boolean;
    harvestDate: string;
  }>
> {
  const unitRes = await resolveHarvestUnit(input);
  if (!unitRes.ok) return unitRes;
  const unit = unitRes.unit;
  const type = coerceUnitType(unit.type);

  const piecesRes = parseHarvestPieces(input.pieces);
  if (!piecesRes.ok) return piecesRes;
  const pieces = piecesRes.record;

  const weightParsed = parseHarvestWeight(input.weightKg);
  if (weightParsed.kind === 'error') return { ok: false, error: weightParsed.error };
  let weightKg: number;
  let weightEstimated: boolean;
  if (weightParsed.kind === 'value') {
    weightKg = weightParsed.weightKg;
    weightEstimated = false;
  } else if (type === 'hatchery') {
    return {
      ok: false,
      error: 'Enter the total weight in kg for a hatchery harvest - fingerlings are not estimated from food-fish weight.'
    };
  } else {
    const avg = await prevailingAvgWeightKg();
    weightKg = estimateHarvestWeightKg(pieces, avg);
    weightEstimated = true;
  }

  let harvestDate = parseDateInput(input.harvestDate);
  if (input.harvestDate !== undefined && input.harvestDate !== null && input.harvestDate !== '' && !harvestDate) {
    return { ok: false, error: 'Harvest date/time is not valid.' };
  }
  if (!harvestDate) harvestDate = new Date();

  let stockDate: Date | null;
  if (input.stockDate !== undefined) {
    stockDate = parseDateInput(input.stockDate);
    if (input.stockDate && !stockDate) return { ok: false, error: 'Stock date is not a valid date.' };
  } else {
    stockDate = unit.stockDate;
  }
  let expectedHarvestDate: Date | null;
  if (input.expectedHarvestDate !== undefined) {
    expectedHarvestDate = parseDateInput(input.expectedHarvestDate);
    if (input.expectedHarvestDate && !expectedHarvestDate) return { ok: false, error: 'Expected harvest date is not a valid date.' };
  } else {
    expectedHarvestDate = unit.expectedHarvestDate;
  }

  const harvest = await prisma.harvest.create({
    data: {
      unitId: unit.id,
      sourceType: type,
      sourceNumber: unit.number,
      stockDate,
      expectedHarvestDate,
      harvestDate,
      pieces,
      weightKg,
      weightEstimated,
      note: (input.note ?? '').trim() || null,
      recordedBy: actor.name
    }
  });

  const label = sourceLabel(type, unit.number);
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.harvest',
    entityType: 'Harvest',
    entityId: harvest.id,
    summary: `counted ${pieces} pieces (${harvestWeightText(weightKg, weightEstimated)}) from ${label}`,
    metadata: { unitId: unit.id, pieces, weightKg, weightEstimated, harvestDate: harvest.harvestDate.toISOString() }
  });
  return {
    ok: true,
    record: {
      id: harvest.id,
      unitId: unit.id,
      sourceType: type,
      sourceNumber: unit.number,
      label,
      pieces,
      weightKg,
      weightEstimated,
      harvestDate: harvest.harvestDate.toISOString()
    }
  };
}

export async function updateHarvest(id: string, input: HarvestInput, actor: StockActor) {
  if (!id) return { ok: false as const, error: 'Harvest id is required.' };
  const existing = await prisma.harvest.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: 'Harvest record not found.' };

  const unitRes = await resolveHarvestUnit({
    unitId: input.unitId ?? existing.unitId ?? undefined,
    sourceType: input.sourceType ?? existing.sourceType,
    sourceNumber: input.sourceNumber ?? existing.sourceNumber
  });
  if (!unitRes.ok) return unitRes;
  const unit = unitRes.unit;
  const type = coerceUnitType(unit.type);

  let pieces = existing.pieces;
  if (input.pieces !== undefined) {
    const piecesRes = parseHarvestPieces(input.pieces);
    if (!piecesRes.ok) return piecesRes;
    pieces = piecesRes.record;
  }

  const weightParsed = parseHarvestWeight(input.weightKg);
  if (weightParsed.kind === 'error') return { ok: false as const, error: weightParsed.error };
  let weightKg = existing.weightKg;
  let weightEstimated = existing.weightEstimated;
  const piecesChanged = pieces !== existing.pieces;
  if (weightParsed.kind === 'value') {
    weightKg = weightParsed.weightKg;
    weightEstimated = false;
  } else {
    const keepExistingEstimate =
      weightParsed.kind === 'blank' && existing.weightEstimated && !piecesChanged && type !== 'hatchery';
    const needsEstimate =
      !keepExistingEstimate &&
      (weightParsed.kind === 'blank' ||
        (weightParsed.kind === 'absent' && existing.weightEstimated && (piecesChanged || type === 'hatchery')));
    if (needsEstimate) {
      if (type === 'hatchery') {
        return {
          ok: false as const,
          error: 'Enter the total weight in kg for a hatchery harvest - fingerlings are not estimated from food-fish weight.'
        };
      }
      const avg = await prevailingAvgWeightKg(id);
      weightKg = estimateHarvestWeightKg(pieces, avg);
      weightEstimated = true;
    }
  }

  let harvestDate = existing.harvestDate;
  if (input.harvestDate !== undefined && input.harvestDate !== null && input.harvestDate !== '') {
    const d = parseDateInput(input.harvestDate);
    if (!d) return { ok: false as const, error: 'Harvest date/time is not valid.' };
    harvestDate = d;
  }
  let stockDate = existing.stockDate;
  if (input.stockDate !== undefined) {
    stockDate = parseDateInput(input.stockDate);
    if (input.stockDate && !stockDate) return { ok: false as const, error: 'Stock date is not a valid date.' };
  }
  let expectedHarvestDate = existing.expectedHarvestDate;
  if (input.expectedHarvestDate !== undefined) {
    expectedHarvestDate = parseDateInput(input.expectedHarvestDate);
    if (input.expectedHarvestDate && !expectedHarvestDate) return { ok: false as const, error: 'Expected harvest date is not a valid date.' };
  }

  // Never let an edit shrink total harvested stock below what was already sent out.
  const [harvestAgg, distAgg] = await Promise.all([
    prisma.harvest.aggregate({ _sum: { pieces: true, weightKg: true } }),
    prisma.stockDistribution.aggregate({ _sum: { pieces: true, weightKg: true } })
  ]);
  const newTotalPieces = (harvestAgg._sum.pieces ?? 0) - existing.pieces + pieces;
  const newTotalKg = (harvestAgg._sum.weightKg ?? 0) - existing.weightKg + weightKg;
  const distPieces = distAgg._sum.pieces ?? 0;
  const distKg = distAgg._sum.weightKg ?? 0;
  if (newTotalPieces < distPieces || newTotalKg + 0.01 < distKg) {
    return {
      ok: false as const,
      error: `Cannot reduce below what was already sent to outlets (${distPieces} pieces / ${r2(distKg)} kg distributed).`
    };
  }

  await prisma.harvest.update({
    where: { id },
    data: {
      unitId: unit.id,
      sourceType: type,
      sourceNumber: unit.number,
      stockDate,
      expectedHarvestDate,
      harvestDate,
      pieces,
      weightKg,
      weightEstimated,
      note: input.note !== undefined ? ((input.note ?? '').trim() || null) : existing.note
    }
  });

  const label = sourceLabel(type, unit.number);
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.harvest_update',
    entityType: 'Harvest',
    entityId: id,
    summary: `updated harvest from ${label}: ${pieces} pieces (${harvestWeightText(weightKg, weightEstimated)})`
  });
  return {
    ok: true as const,
    record: {
      id,
      unitId: unit.id,
      label,
      pieces,
      weightKg,
      weightEstimated,
      harvestDate: harvestDate.toISOString()
    }
  };
}

export async function deleteHarvest(id: string, actor: StockActor) {
  if (!id) return { ok: false as const, error: 'Harvest id is required.' };
  const existing = await prisma.harvest.findUnique({ where: { id } });
  if (!existing) return { ok: false as const, error: 'Harvest record not found.' };

  const [harvestAgg, distAgg] = await Promise.all([
    prisma.harvest.aggregate({ _sum: { pieces: true, weightKg: true } }),
    prisma.stockDistribution.aggregate({ _sum: { pieces: true, weightKg: true } })
  ]);
  const remainingPieces = (harvestAgg._sum.pieces ?? 0) - existing.pieces;
  const remainingKg = (harvestAgg._sum.weightKg ?? 0) - existing.weightKg;
  const distPieces = distAgg._sum.pieces ?? 0;
  const distKg = distAgg._sum.weightKg ?? 0;
  if (remainingPieces < distPieces || remainingKg + 0.01 < distKg) {
    return {
      ok: false as const,
      error: `Cannot delete this harvest - only ${remainingPieces} pieces / ${r2(remainingKg)} kg would remain, but ${distPieces} pieces / ${r2(distKg)} kg were already sent to outlets.`
    };
  }

  await prisma.harvest.delete({ where: { id } });
  const label = sourceLabel(existing.sourceType, existing.sourceNumber);
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.harvest_delete',
    entityType: 'Harvest',
    entityId: id,
    summary: `deleted harvest from ${label}: ${existing.pieces} pieces (${harvestWeightText(existing.weightKg, existing.weightEstimated)})`
  });
  return { ok: true as const, record: { id, label } };
}

// ===================== DISTRIBUTIONS / OUTLET SALES =====================

type ResolvedSource = { id: string; label: string } | null;

/**
 * Validates an explicitly picked cage/pond/hatchery, or automatically picks the
 * cage/pond with the most stock available for the requested amount.
 */
async function resolveFarmSource(
  sourceUnitId: string | null | undefined,
  requiredKg: number,
  requiredPieces: number,
  freshSources: FreshFishSource[]
): Promise<StockResult<ResolvedSource>> {
  const wanted = (sourceUnitId ?? '').trim();
  if (wanted) {
    const unit = await prisma.productionUnit.findUnique({ where: { id: wanted } });
    if (!unit) return { ok: false, error: 'Selected cage/pond was not found - refresh and pick it again.' };
    if (!unit.active) return { ok: false, error: `${sourceLabel(unit.type, unit.number)} is inactive.` };
    const label = sourceLabel(unit.type, unit.number);
    if (unit.type !== 'cage' && unit.type !== 'pond') {
      return { ok: false, error: `${label} is not a whole-tilapia source - pick a cage or pond.` };
    }
    const fs = freshSources.find((s) => s.id === unit.id);
    if (!fs) return { ok: false, error: `${label} has no harvest stock.` };
    if (requiredKg > 0 && requiredKg > fs.farmKg + 0.0005) {
      return { ok: false, error: `Only ${fs.farmKg} kg is left on the farm from ${label}.` };
    }
    if (requiredPieces > 0 && requiredPieces > fs.farmPieces) {
      return { ok: false, error: `Only ${fs.farmPieces} pieces are left on the farm from ${label}.` };
    }
    return { ok: true, record: { id: unit.id, label } };
  }
  const candidates = freshSources
    .filter((s) => s.active && s.farmKg > 0 && (requiredKg <= 0 || s.farmKg + 0.0005 >= requiredKg))
    .filter((s) => requiredPieces <= 0 || s.farmPieces >= requiredPieces)
    .sort((a, b) => b.farmKg - a.farmKg || a.label.localeCompare(b.label, undefined, { numeric: true }));
  if (candidates[0]) return { ok: true, record: { id: candidates[0].id, label: candidates[0].label } };
  return { ok: true, record: null };
}

async function resolveOutletSource(
  sourceUnitId: string | null | undefined,
  requiredKg: number,
  requiredPieces: number,
  freshSources: FreshFishSource[],
  outletId: string,
  outletName: string
): Promise<StockResult<ResolvedSource>> {
  const wanted = (sourceUnitId ?? '').trim();
  if (wanted) {
    const unit = await prisma.productionUnit.findUnique({ where: { id: wanted } });
    if (!unit) return { ok: false, error: 'Selected cage/pond was not found - refresh and pick it again.' };
    if (!unit.active) return { ok: false, error: `${sourceLabel(unit.type, unit.number)} is inactive.` };
    const label = sourceLabel(unit.type, unit.number);
    if (unit.type !== 'cage' && unit.type !== 'pond') {
      return { ok: false, error: `${label} is not a whole-tilapia source - pick a cage or pond.` };
    }
    const fs = freshSources.find((s) => s.id === unit.id);
    const availKg = fs?.outlets.find((o) => o.outletId === outletId)?.availableKg ?? 0;
    const availPieces = fs?.outlets.find((o) => o.outletId === outletId)?.availablePieces ?? 0;
    if (!fs || requiredKg > availKg + 0.0005) {
      return { ok: false, error: `Only ${availKg} kg from ${label} is at the ${outletName} outlet.` };
    }
    if (requiredPieces > 0 && requiredPieces > availPieces) {
      return { ok: false, error: `Only ${availPieces} pieces from ${label} are at the ${outletName} outlet.` };
    }
    return { ok: true, record: { id: unit.id, label } };
  }
  const candidates = freshSources
    .filter((s) => s.active)
    .map((s) => ({ s, avail: s.outlets.find((o) => o.outletId === outletId) }))
    .filter(({ avail }) => avail && avail.availableKg > 0 && (requiredKg <= 0 || avail.availableKg + 0.0005 >= requiredKg))
    .filter(({ avail }) => requiredPieces <= 0 || (avail?.availablePieces ?? 0) >= requiredPieces)
    .sort((a, b) => (b.avail?.availableKg ?? 0) - (a.avail?.availableKg ?? 0));
  if (candidates[0]) return { ok: true, record: { id: candidates[0].s.id, label: candidates[0].s.label } };
  return { ok: true, record: null };
}

export async function recordDistribution(
  input: {
    outletId?: string;
    outlet?: string;
    pieces: number;
    weightKg: number;
    sourceUnitId?: string | null;
    note?: string | null;
  },
  actor: StockActor
): Promise<StockResult<{ id: string; pieces: number; weightKg: number; estimated: boolean; outletName: string; sourceUnitId: string | null; sourceLabel: string | null }>> {
  const outlet = input.outletId
    ? await prisma.outlet.findUnique({ where: { id: input.outletId } })
    : await findOutlet(input.outlet || '');
  if (!outlet) return { ok: false, error: 'Outlet not found - pick one of the existing outlets.' };
  if (!outlet.active) return { ok: false, error: `Outlet "${outlet.name}" is inactive.` };

  const snapshot = await getStockSnapshot();
  const declaredPieces = Math.max(0, Math.round(Number(input.pieces) || 0));
  const declaredKg = Math.max(0, r2(Number(input.weightKg) || 0));
  if (declaredPieces <= 0 && declaredKg <= 0) return { ok: false, error: 'Enter the pieces and/or the weight being sent.' };

  const { pieces, weightKg, estimated } = deriveMissing(declaredPieces, declaredKg, snapshot.avgWeightKg);
  if (pieces <= 0 || weightKg <= 0)
    return { ok: false, error: 'Could not determine both pieces and weight - enter them explicitly.' };

  // Explicit dimensions may not overdraw farm stock; the derived one is
  // informational and never blocks a legitimate write.
  if (declaredPieces > snapshot.farm.pieces)
    return { ok: false, error: `Only ${snapshot.farm.pieces} pieces are left on the farm.` };
  if (declaredKg > snapshot.farm.kg) return { ok: false, error: `Only ${snapshot.farm.kg} kg are left on the farm.` };

  const sourceRes = await resolveFarmSource(
    input.sourceUnitId,
    weightKg,
    declaredPieces,
    snapshot.freshSources
  );
  if (!sourceRes.ok) return sourceRes;
  const source = sourceRes.record;

  const dist = await prisma.stockDistribution.create({
    data: {
      outletId: outlet.id,
      sourceUnitId: source?.id ?? null,
      sourceLabel: source?.label ?? null,
      pieces,
      weightKg,
      estimated,
      note: input.note?.trim() || null,
      recordedBy: actor.name
    }
  });
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.distribute',
    entityType: 'StockDistribution',
    entityId: dist.id,
    summary: `sent ${pieces} pieces (${weightKg} kg) to the ${outlet.name} outlet${source ? ` from ${source.label}` : ''}`
  });
  return {
    ok: true,
    record: {
      id: dist.id,
      pieces,
      weightKg,
      estimated,
      outletName: outlet.name,
      sourceUnitId: source?.id ?? null,
      sourceLabel: source?.label ?? null
    }
  };
}

/**
 * Removes a mistaken send-out and returns that stock to the farm. Blocked once
 * any of the fish from that cage/pond have already been sold at the outlet,
 * so removing a send-out can never push the outlet ledger negative.
 */
export async function deleteDistribution(id: string, actor: StockActor) {
  if (!id) return { ok: false as const, error: 'Distribution id is required.' };
  const existing = await prisma.stockDistribution.findUnique({
    where: { id },
    include: { outlet: { select: { name: true } }, sourceUnit: { select: { type: true } } }
  });
  if (!existing) return { ok: false as const, error: 'Send-out record not found.' };
  const outletName = existing.outlet?.name ?? 'selected';
  const source = existing.sourceLabel || (existing.sourceUnitId ? 'the selected cage/pond' : '');

  const snap = await getStockSnapshot();
  const outletStock = snap.outlets.find((o) => o.id === existing.outletId);
  const soldAtOutlet = outletStock
    ? outletStock.soldKg > 0 || outletStock.soldPieces > 0
    : false;

  // For cage/pond send-outs, check the source's own unsold balance at this
  // outlet (another cage's stock cannot cover for this one).
  if (existing.sourceUnitId) {
    const fs = snap.freshSources.find((s) => s.id === existing.sourceUnitId);
    if (fs) {
      const avail = fs.outlets.find((o) => o.outletId === existing.outletId);
      const availKg = avail?.availableKg ?? 0;
      const availPieces = avail?.availablePieces ?? 0;
      if (availKg + 0.0005 < existing.weightKg || availPieces + 0.5 < existing.pieces) {
        return {
          ok: false as const,
          error: `Cannot remove this send-out - only ${availKg} kg / ${availPieces} pieces from ${source} are still unsold at ${outletName}. Undo the outlet sales or POS sales from ${source} first.`
        };
      }
    }
  }

  // The outlet as a whole must still be able to cover the removal.
  if (outletStock) {
    if (outletStock.kg + 0.0005 < existing.weightKg || outletStock.pieces + 0.5 < existing.pieces) {
      return {
        ok: false as const,
        error: `Cannot remove this send-out - ${outletName} has already sold some of that stock (${outletStock.kg} kg / ${outletStock.pieces} pieces left). Undo the outlet sales first.`
      };
    }
  } else if (soldAtOutlet) {
    return {
      ok: false as const,
      error: `Cannot remove this send-out - ${outletName} already has sales recorded against its stock.`
    };
  }

  await prisma.stockDistribution.delete({ where: { id } });
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.distribution_delete',
    entityType: 'StockDistribution',
    entityId: id,
    summary: `removed send-out of ${existing.pieces} pieces (${r3(existing.weightKg)} kg) to the ${outletName} outlet${source ? ` from ${source}` : ''} - stock returned to the farm`
  });
  return {
    ok: true as const,
    record: {
      id,
      outletId: existing.outletId,
      outletName,
      sourceUnitId: existing.sourceUnitId,
      sourceLabel: existing.sourceLabel,
      pieces: existing.pieces,
      weightKg: r3(existing.weightKg)
    }
  };
}

export async function recordSale(
  input: {
    outletId?: string;
    outlet?: string;
    pieces: number;
    weightKg: number;
    amountKsh?: number;
    channel?: string;
    sourceUnitId?: string | null;
    note?: string | null;
  },
  actor: StockActor
): Promise<
  StockResult<{
    id: string;
    pieces: number;
    weightKg: number;
    estimated: boolean;
    amountKsh: number;
    outletName: string;
    sourceUnitId: string | null;
    sourceLabel: string | null;
  }>
> {
  const outlet = input.outletId
    ? await prisma.outlet.findUnique({ where: { id: input.outletId } })
    : await findOutlet(input.outlet || '');
  if (!outlet) return { ok: false, error: 'Outlet not found - pick one of the existing outlets.' };
  if (!outlet.active) return { ok: false, error: `Outlet "${outlet.name}" is inactive.` };

  const declaredPieces = Math.max(0, Math.round(Number(input.pieces) || 0));
  const declaredKg = Math.max(0, r2(Number(input.weightKg) || 0));
  const amountKsh = Math.max(0, Math.round(Number(input.amountKsh) || 0));
  if (declaredPieces <= 0 && declaredKg <= 0) return { ok: false, error: 'Enter the pieces and/or the weight sold.' };

  const snapshot = await getStockSnapshot();
  const outletStock = snapshot.outlets.find((o) => o.id === outlet.id);
  if (!outletStock)
    return { ok: false, error: `The ${outlet.name} outlet has no stock yet - distribute fish to it first.` };

  const { pieces, weightKg, estimated } = deriveMissing(declaredPieces, declaredKg, snapshot.avgWeightKg);
  if (pieces <= 0 || weightKg <= 0)
    return { ok: false, error: 'Could not determine both pieces and weight - enter them explicitly.' };

  if (declaredPieces > outletStock.pieces)
    return { ok: false, error: `Only ${outletStock.pieces} pieces are at the ${outlet.name} outlet.` };
  if (declaredKg > outletStock.kg)
    return { ok: false, error: `Only ${outletStock.kg} kg are at the ${outlet.name} outlet.` };

  const sourceRes = await resolveOutletSource(
    input.sourceUnitId,
    weightKg,
    declaredPieces,
    snapshot.freshSources,
    outlet.id,
    outlet.name
  );
  if (!sourceRes.ok) return sourceRes;
  const source = sourceRes.record;

  const channel = (input.channel || 'counter').trim();
  const sale = await prisma.outletSale.create({
    data: {
      outletId: outlet.id,
      sourceUnitId: source?.id ?? null,
      sourceLabel: source?.label ?? null,
      pieces,
      weightKg,
      estimated,
      amountKsh,
      channel,
      note: input.note?.trim() || null,
      recordedBy: actor.name
    }
  });
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.sale',
    entityType: 'OutletSale',
    entityId: sale.id,
    summary: `sold ${pieces} pieces (${weightKg} kg) at the ${outlet.name} outlet for KSh ${amountKsh.toLocaleString('en-KE')}${source ? ` from ${source.label}` : ''}`
  });
  return {
    ok: true,
    record: {
      id: sale.id,
      pieces,
      weightKg,
      estimated,
      amountKsh,
      outletName: outlet.name,
      sourceUnitId: source?.id ?? null,
      sourceLabel: source?.label ?? null
    }
  };
}

export async function createOutlet(name: string, actor: StockActor): Promise<StockResult<{ id: string; name: string }>> {
  const clean = (name || '').trim();
  if (!clean) return { ok: false, error: 'Outlet name is required.' };
  const existing = await findOutlet(clean);
  if (existing) return { ok: false, error: `An outlet called "${existing.name}" already exists.` };
  const outlet = await prisma.outlet.create({ data: { name: clean } });
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.outlet_create',
    entityType: 'Outlet',
    entityId: outlet.id,
    summary: `added the ${outlet.name} outlet`
  });
  return { ok: true, record: outlet };
}

/**
 * Admin-only tuning of one outlet's low-stock alert thresholds.
 * A threshold of 0 turns that dimension's alert off (useful for an outlet
 * that trades purely by weight or purely by count).
 */
export async function updateOutletThresholds(
  input: { outletId: string; lowStockPieces: number; lowStockKg: number },
  actor: StockActor
): Promise<StockResult<{ id: string; name: string; lowStockPieces: number; lowStockKg: number }>> {
  const outlet = await prisma.outlet.findUnique({ where: { id: input.outletId } });
  if (!outlet) return { ok: false, error: 'Outlet not found.' };

  const pieces = Math.round(Number(input.lowStockPieces));
  const kg = r2(Number(input.lowStockKg));
  if (!Number.isFinite(pieces) || pieces < 0) return { ok: false, error: 'Piece threshold must be 0 or more.' };
  if (!Number.isFinite(kg) || kg < 0) return { ok: false, error: 'Kg threshold must be 0 or more.' };

  const updated = await prisma.outlet.update({
    where: { id: outlet.id },
    data: { lowStockPieces: pieces, lowStockKg: kg }
  });
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.outlet_thresholds',
    entityType: 'Outlet',
    entityId: outlet.id,
    summary: `set low-stock alerts for the ${outlet.name} outlet at ${pieces} pcs / ${kg} kg`
  });
  return { ok: true, record: { id: updated.id, name: updated.name, lowStockPieces: pieces, lowStockKg: kg } };
}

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
//   farm stock   = harvests - distributions
//   outlet stock = distributions - sales
//
// This file is the single place those numbers are computed and validated.
// Both the REST routes (/api/admin/stock/*) and the stockist agent's tool
// calls go through it, so the chat can never record something the forms
// would have rejected. Every write lands in the audit trail.
import { prisma } from './prisma';
import { logActivity, type ActorType } from './audit';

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
  pieces: number; // in stock at the outlet
  kg: number;
  lowStockPieces: number; // alert threshold (0 = off)
  lowStockKg: number; // alert threshold (0 = off)
  isLow: boolean; // at/below either active threshold
}

export interface StockSnapshot {
  harvested: { pieces: number; kg: number; count: number };
  distributed: { pieces: number; kg: number; count: number };
  sold: { pieces: number; kg: number; amountKsh: number; count: number };
  farm: { pieces: number; kg: number }; // still on the farm, undistributed
  /** Average weight of a food-fish piece, from cage + pond harvests only. */
  avgWeightKg: number;
  today: { harvests: number; pieces: number; kg: number };
  sources: SourceStock[];
  byType: Record<SourceType, { pieces: number; kg: number; units: number; harvests: number }>;
  outlets: OutletStock[];
  /** Outlets currently at/below their low-stock thresholds - the alert list. */
  lowStock: { count: number; outlets: OutletStock[] };
  /** All production units (active and inactive), with their harvest roll-ups. */
  units: UnitStock[];
  /** Most recent harvests (pieces counted per unit). */
  harvests: HarvestRecord[];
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
function startOfTodayEAT() {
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
  }[]
): UnitStock {
  const type = coerceUnitType(u.type);
  const mine = allHarvests.filter(
    (h) => h.unitId === u.id || (h.sourceType === type && h.sourceNumber === u.number)
  );
  const piecesHarvested = mine.reduce((n, h) => n + h.pieces, 0);
  const kgHarvested = r3(mine.reduce((n, h) => n + h.weightKg, 0));
  const latest = mine[0];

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

export async function listUnits(): Promise<UnitStock[]> {
  const snap = await getStockSnapshot();
  return snap.units;
}

export async function getStockSnapshot(): Promise<StockSnapshot> {
  const [outlets, allHarvests, distAgg, saleAgg, unitsRaw, distByOutlet, saleByOutlet] = await Promise.all([
    prisma.outlet.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    prisma.harvest.findMany({
      orderBy: [{ harvestDate: 'desc' }, { createdAt: 'desc' }],
      include: { unit: { select: { name: true } } }
    }),
    prisma.stockDistribution.aggregate({ _sum: { pieces: true, weightKg: true }, _count: true }),
    prisma.outletSale.aggregate({ _sum: { pieces: true, weightKg: true, amountKsh: true }, _count: true }),
    prisma.productionUnit.findMany({ orderBy: [{ type: 'asc' }, { number: 'asc' }] }),
    prisma.stockDistribution.groupBy({ by: ['outletId'], _sum: { pieces: true, weightKg: true } }),
    prisma.outletSale.groupBy({ by: ['outletId'], _sum: { pieces: true, weightKg: true, amountKsh: true }, _count: true })
  ]);

  const harvestedPieces = allHarvests.reduce((n, h) => n + h.pieces, 0);
  const harvestedKg = r3(allHarvests.reduce((n, h) => n + h.weightKg, 0));
  const distributedPieces = distAgg._sum.pieces ?? 0;
  const distributedKg = r3(distAgg._sum.weightKg ?? 0);
  const soldPieces = saleAgg._sum.pieces ?? 0;
  const soldKg = r3(saleAgg._sum.weightKg ?? 0);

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

  const units = sortUnits(unitsRaw.map((u) => toUnitStock(u, allHarvests)));
  const harvests = allHarvests.slice(0, 60).map(toHarvestRecord);

  const outletRows: OutletStock[] = outlets.map((o) => {
    const d = distByOutlet.find((x) => x.outletId === o.id)?._sum;
    const s = saleByOutlet.find((x) => x.outletId === o.id);
    const sSum = s?._sum;
    const distPieces = d?.pieces ?? 0;
    const distKg = r3(d?.weightKg ?? 0);
    const outPieces = sSum?.pieces ?? 0;
    const outKg = r3(sSum?.weightKg ?? 0);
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
      revenueKsh: sSum?.amountKsh ?? 0,
      salesCount: s?._count ?? 0,
      pieces,
      kg,
      lowStockPieces: o.lowStockPieces,
      lowStockKg: o.lowStockKg,
      isLow: everStocked && (lowPieces || lowKg)
    };
  });

  const lowOutlets = outletRows.filter((o) => o.isLow);
  const startToday = startOfTodayEAT();
  const todayHarvests = allHarvests.filter((h) => h.harvestDate >= startToday);

  return {
    harvested: { pieces: harvestedPieces, kg: harvestedKg, count: allHarvests.length },
    distributed: { pieces: distributedPieces, kg: distributedKg, count: distAgg._count },
    sold: { pieces: soldPieces, kg: soldKg, amountKsh: saleAgg._sum.amountKsh ?? 0, count: saleAgg._count },
    farm: {
      pieces: Math.max(0, harvestedPieces - distributedPieces),
      kg: nonNeg(harvestedKg - distributedKg)
    },
    avgWeightKg,
    today: {
      harvests: todayHarvests.length,
      pieces: todayHarvests.reduce((n, h) => n + h.pieces, 0),
      kg: r3(todayHarvests.reduce((n, h) => n + h.weightKg, 0))
    },
    sources,
    byType,
    outlets: outletRows,
    lowStock: { count: lowOutlets.length, outlets: lowOutlets },
    units,
    harvests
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

export async function recordDistribution(
  input: { outletId?: string; outlet?: string; pieces: number; weightKg: number; note?: string | null },
  actor: StockActor
): Promise<StockResult<{ id: string; pieces: number; weightKg: number; estimated: boolean; outletName: string }>> {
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

  const dist = await prisma.stockDistribution.create({
    data: { outletId: outlet.id, pieces, weightKg, estimated, note: input.note?.trim() || null, recordedBy: actor.name }
  });
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'stock.distribute',
    entityType: 'StockDistribution',
    entityId: dist.id,
    summary: `sent ${pieces} pieces (${weightKg} kg) to the ${outlet.name} outlet`
  });
  return { ok: true, record: { id: dist.id, pieces, weightKg, estimated, outletName: outlet.name } };
}

export async function recordSale(
  input: {
    outletId?: string;
    outlet?: string;
    pieces: number;
    weightKg: number;
    amountKsh?: number;
    channel?: string;
    note?: string | null;
  },
  actor: StockActor
): Promise<
  StockResult<{ id: string; pieces: number; weightKg: number; estimated: boolean; amountKsh: number; outletName: string }>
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

  const channel = (input.channel || 'counter').trim();
  const sale = await prisma.outletSale.create({
    data: {
      outletId: outlet.id,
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
    summary: `sold ${pieces} pieces (${weightKg} kg) at the ${outlet.name} outlet for KSh ${amountKsh.toLocaleString('en-KE')}`
  });
  return { ok: true, record: { id: sale.id, pieces, weightKg, estimated, amountKsh, outletName: outlet.name } };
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

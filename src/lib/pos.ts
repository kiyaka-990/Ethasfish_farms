// Point-of-sale pricing by selling point.
//
// Whole tilapia is sold by weight at the till. The farm gate (Othany) sells
// at the catalog price - KSh 380 per kg (1,000 g) for whole tilapia. Outlets
// (Kisumu, Nairobi, or any added later) sell whole tilapia at KSh 400 per kg
// by default. Admins can override the price of any product/variant at any
// selling point from the till ("prices will vary").
//
// Resolution order for a variant at a location:
//   1. PosPrice override for (location, variant), if one was saved
//   2. Outlet default for whole tilapia (KSh 400/kg) when at an outlet
//   3. The catalog price (farm-gate price, KSh 380/kg for whole tilapia)
import { prisma } from './prisma';
import { logActivity } from './audit';
import {
  ensureDefaultOutlets,
  getFreshFishLedger,
  freshSourceAvailableKg,
  startOfTodayEAT,
  type StockActor
} from './stock';
import { getTaxSettings } from './settings';
import { farmPaybillFromSettings, normalizePaybill } from './paybill';
import { FARM_WHOLE_PRICE, OUTLET_WHOLE_PRICE } from './pos-pricing';

export const FARM_LOCATION_KEY = 'farm';
export const FARM_LOCATION_NAME = 'Farm (Othany)';
export const DEFAULT_FARM_WHOLE_PRICE = FARM_WHOLE_PRICE;
export const DEFAULT_OUTLET_WHOLE_PRICE = OUTLET_WHOLE_PRICE;

export interface PosLocation {
  key: string; // "farm" or Outlet.id
  name: string;
  kind: 'farm' | 'outlet';
  subtitle: string;
  /** M-Pesa Paybill customers pay to at this selling point. Null = outlet not configured yet. */
  paybill: string | null;
}

export interface PosVariant {
  id: string;
  label: string;
  weight: string;
  pieces: number;
  perItem: string | null;
  priceKsh: number; // effective price at this selling point
  basePriceKsh: number; // catalog price
  isOverride: boolean;
  stock: number;
  active: boolean;
  sortOrder: number;
}

export interface PosProduct {
  id: string;
  name: string;
  type: string;
  imageUrl: string | null;
  active: boolean;
  sortOrder: number;
  variants: PosVariant[];
}

/** A cage/pond that has whole tilapia available at the selected selling point. */
export interface PosFreshSource {
  id: string;
  label: string;
  name: string | null;
  availableKg: number;
}

export interface PosTodaySales {
  total: number;
  count: number;
  cash: number;
  mpesa: number;
  credit: number;
}

export interface PosCatalog {
  location: PosLocation;
  locations: PosLocation[];
  products: PosProduct[];
  /** Cage/pond sources for whole-tilapia sales, largest availability first. */
  freshSources: PosFreshSource[];
}

function farmLocation(paybill: string): PosLocation {
  return {
    key: FARM_LOCATION_KEY,
    name: FARM_LOCATION_NAME,
    kind: 'farm',
    subtitle: 'Farm gate · Othany East',
    paybill
  };
}

function outletLocation(outlet: { id: string; name: string; mpesaPaybill?: string | null }): PosLocation {
  return {
    key: outlet.id,
    name: outlet.name,
    kind: 'outlet',
    subtitle: `${outlet.name} outlet`,
    paybill: normalizePaybill(outlet.mpesaPaybill)
  };
}

export function effectivePosPrice(
  locationKind: 'farm' | 'outlet',
  productType: string,
  basePriceKsh: number,
  overridePriceKsh?: number | null
): number {
  if (typeof overridePriceKsh === 'number' && overridePriceKsh > 0) return overridePriceKsh;
  if (locationKind === 'outlet' && productType === 'whole') return DEFAULT_OUTLET_WHOLE_PRICE;
  return basePriceKsh;
}

export async function getPosLocations(): Promise<PosLocation[]> {
  await ensureDefaultOutlets();
  const [outlets, settings] = await Promise.all([
    prisma.outlet.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    getTaxSettings()
  ]);
  return [farmLocation(farmPaybillFromSettings(settings)), ...outlets.map(outletLocation)];
}

/**
 * Resolves "farm", an outlet id, or an outlet name into a selling point.
 * Returns null if an explicit key doesn't match an active selling point.
 */
export async function resolvePosLocation(key?: string | null): Promise<{ location: PosLocation; outletId: string | null } | null> {
  const raw = (key ?? '').trim();
  if (!raw || raw.toLowerCase() === FARM_LOCATION_KEY || raw.toLowerCase() === 'farm gate') {
    const settings = await getTaxSettings();
    return { location: farmLocation(farmPaybillFromSettings(settings)), outletId: null };
  }
  await ensureDefaultOutlets();
  const outlet = await prisma.outlet.findFirst({
    where: {
      active: true,
      OR: [{ id: raw }, { name: { equals: raw, mode: 'insensitive' } }]
    }
  });
  if (!outlet) return null;
  return { location: outletLocation(outlet), outletId: outlet.id };
}

export async function getPosCatalog(locationKey?: string | null): Promise<PosCatalog> {
  const resolved = await resolvePosLocation(locationKey);
  if (!resolved) throw new Error('Selling point not found. Pick the farm or an active outlet.');
  const [locations, products, overrides, ledger] = await Promise.all([
    getPosLocations(),
    prisma.product.findMany({
      where: { active: true },
      orderBy: { sortOrder: 'asc' },
      include: {
        variants: { where: { active: true }, orderBy: { sortOrder: 'asc' } }
      }
    }),
    prisma.posPrice.findMany({ where: { locationKey: resolved.location.key } }),
    getFreshFishLedger()
  ]);
  const overrideMap = new Map(overrides.map((o) => [o.variantId, o.priceKsh]));
  const round3 = (n: number) => Math.round(n * 1000) / 1000;

  // Whole tilapia availability comes from harvested cage/pond stock at this
  // selling point - never from the separate catalog variant counter.
  const freshSources: PosFreshSource[] = ledger.sources
    .filter((s) => s.active)
    .map((s) => ({
      id: s.id,
      label: s.label,
      name: s.name,
      availableKg: round3(Math.max(0, freshSourceAvailableKg(s, resolved.outletId)))
    }))
    .filter((s) => s.availableKg > 0)
    .sort((a, b) => b.availableKg - a.availableKg || a.label.localeCompare(b.label, undefined, { numeric: true }));
  const totalFreshKg = round3(freshSources.reduce((n, s) => n + s.availableKg, 0));

  const mappedProducts: PosProduct[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    imageUrl: p.imageUrl,
    active: p.active,
    sortOrder: p.sortOrder,
    variants: p.variants.map((v) => ({
      id: v.id,
      label: v.label,
      weight: v.weight,
      pieces: v.pieces,
      perItem: v.perItem,
      priceKsh: effectivePosPrice(
        resolved.location.kind,
        p.type,
        v.priceKsh,
        overrideMap.get(v.id) ?? null
      ),
      basePriceKsh: v.priceKsh,
      isOverride: overrideMap.has(v.id),
      stock: p.type === 'whole' ? totalFreshKg : v.stock,
      active: v.active,
      sortOrder: v.sortOrder
    }))
  }));

  return {
    location: resolved.location,
    locations,
    products: mappedProducts,
    freshSources
  };
}

/** Today's (EAT) POS takings at one selling point, excluding cancelled orders. */
export async function getPosTodaySales(locationKey: string): Promise<PosTodaySales> {
  const rows = await prisma.order.findMany({
    where: {
      channel: 'pos',
      status: { not: 'cancelled' },
      salesPoint: locationKey,
      createdAt: { gte: startOfTodayEAT() }
    },
    select: { total: true, paymentMethod: true }
  });
  const out: PosTodaySales = { total: 0, count: 0, cash: 0, mpesa: 0, credit: 0 };
  for (const r of rows) {
    out.total += r.total;
    out.count += 1;
    if (r.paymentMethod === 'cash') out.cash += r.total;
    else if (r.paymentMethod === 'mpesa') out.mpesa += r.total;
    else if (r.paymentMethod === 'credit') out.credit += r.total;
  }
  return out;
}

/** Admin-only: save price overrides for every variant at one selling point. */
export async function savePosPrices(
  locationKey: string | null | undefined,
  prices: { variantId?: string; priceKsh?: number | string }[],
  actor: StockActor
): Promise<{ ok: true; count: number; location: PosLocation } | { ok: false; error: string }> {
  const resolved = await resolvePosLocation(locationKey);
  if (!resolved) return { ok: false, error: 'Selling point not found.' };
  if (!Array.isArray(prices) || prices.length === 0) {
    return { ok: false, error: 'No prices were sent.' };
  }

  const clean = new Map<string, number>();
  for (const row of prices) {
    const variantId = typeof row?.variantId === 'string' ? row.variantId : '';
    if (!variantId) return { ok: false, error: 'Invalid price row.' };
    const priceKsh = Number(row.priceKsh);
    if (!Number.isInteger(priceKsh) || priceKsh <= 0) {
      return { ok: false, error: 'Every price must be a positive whole number of shillings.' };
    }
    if (priceKsh > 10_000_000) return { ok: false, error: 'Price looks too large - check it.' };
    clean.set(variantId, priceKsh);
  }

  const ids = [...clean.keys()];
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: ids }, active: true, product: { active: true } },
    include: { product: true }
  });
  if (variants.length !== ids.length) {
    return { ok: false, error: 'Some products are no longer available - refresh the till and try again.' };
  }

  await prisma.$transaction(
    [...clean.entries()].map(([variantId, priceKsh]) =>
      prisma.posPrice.upsert({
        where: { locationKey_variantId: { locationKey: resolved.location.key, variantId } },
        create: { locationKey: resolved.location.key, variantId, priceKsh, updatedBy: actor.name },
        update: { priceKsh, updatedBy: actor.name }
      })
    )
  );

  const whole = variants.find((v) => v.product.type === 'whole');
  const wholePrice = whole ? clean.get(whole.id) : undefined;
  await logActivity({
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorName: actor.name,
    action: 'pos.prices',
    entityType: 'PosPrice',
    entityId: resolved.location.key,
    summary: `updated POS prices for ${resolved.location.name} (${ids.length} item${ids.length === 1 ? '' : 's'}${wholePrice ? `, whole tilapia KSh ${wholePrice}/kg` : ''})`
  });
  return { ok: true, count: ids.length, location: resolved.location };
}

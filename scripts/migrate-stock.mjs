// Idempotent backfill for the per-unit fish-stock model.
//
// Run after `prisma db push` creates ProductionUnit / HarvestSize and the new
// Harvest columns. Legacy harvest rows had no unit, no size breakdown and no
// explicit harvest time:
//   - every distinct legacy sourceType + sourceNumber becomes a ProductionUnit
//   - the harvest is linked to that unit
//   - harvestDate is anchored to createdAt (the time it was actually recorded)
// Safe to run repeatedly; a second run changes nothing.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const VALID_TYPES = new Set(['cage', 'pond', 'hatchery']);

async function main() {
  const harvests = await prisma.harvest.findMany({
    select: {
      id: true,
      unitId: true,
      sourceType: true,
      sourceNumber: true,
      createdAt: true,
      harvestDate: true,
      sizes: { select: { id: true }, take: 1 }
    }
  });
  if (harvests.length === 0) {
    console.log('[migrate-stock] no harvests to backfill');
    return;
  }

  const unitCache = new Map();
  let linked = 0;
  let redated = 0;
  let normalized = 0;

  async function getUnitId(type, number) {
    const key = `${type}:${number}`;
    if (unitCache.has(key)) return unitCache.get(key);
    const unit = await prisma.productionUnit.upsert({
      where: { type_number: { type, number } },
      update: {},
      create: { type, number },
      select: { id: true }
    });
    unitCache.set(key, unit.id);
    return unit.id;
  }

  for (const h of harvests) {
    const type = VALID_TYPES.has(h.sourceType) ? h.sourceType : 'cage';
    const number = (h.sourceNumber || '').trim() || (type === 'hatchery' ? '1' : '0');
    const unitId = await getUnitId(type, number);

    const data = {};
    if (h.unitId !== unitId) {
      data.unitId = unitId;
      linked++;
    }
    if (h.sourceType !== type || h.sourceNumber !== number) {
      data.sourceType = type;
      data.sourceNumber = number;
      normalized++;
    }
    if (h.sizes.length === 0) {
      const created = new Date(h.createdAt);
      const current = h.harvestDate ? new Date(h.harvestDate).getTime() : 0;
      if (Math.abs(current - created.getTime()) > 60_000) {
        data.harvestDate = created;
        redated++;
      }
    }
    if (Object.keys(data).length > 0) {
      await prisma.harvest.update({ where: { id: h.id }, data });
    }
  }

  console.log(
    `[migrate-stock] checked ${harvests.length} harvests: linked ${linked}, normalized ${normalized}, re-dated ${redated}`
  );
}

main()
  .catch((e) => {
    console.error('[migrate-stock] failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

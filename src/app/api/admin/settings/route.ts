import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, identityErrorStatus } from '@/lib/identity';
import { getTaxSettings } from '@/lib/settings';
import { prisma } from '@/lib/prisma';
import { logActivity } from '@/lib/audit';
import { ensureDefaultOutlets } from '@/lib/stock';
import {
  DEFAULT_FARM_PAYBILL,
  farmPaybillFromSettings,
  isValidPaybillInput,
  normalizePaybill
} from '@/lib/paybill';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAdmin();
    await ensureDefaultOutlets();
    const [settings, outlets] = await Promise.all([
      getTaxSettings(),
      prisma.outlet.findMany({
        where: { active: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, mpesaPaybill: true }
      })
    ]);
    return NextResponse.json({
      settings,
      outlets: outlets.map((o) => ({
        id: o.id,
        name: o.name,
        paybill: normalizePaybill(o.mpesaPaybill)
      })),
      defaultFarmPaybill: DEFAULT_FARM_PAYBILL,
      effectiveFarmPaybill: farmPaybillFromSettings(settings)
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const { vatRate, kraPin, farmMpesaPaybill, outletPaybills } = await req.json();

    if (vatRate !== undefined && (typeof vatRate !== 'number' || vatRate < 0 || vatRate > 100)) {
      return NextResponse.json({ error: 'vatRate must be between 0 and 100' }, { status: 400 });
    }
    if (farmMpesaPaybill !== undefined && !isValidPaybillInput(farmMpesaPaybill)) {
      return NextResponse.json({ error: 'Farm M-Pesa Paybill must be 5-9 digits' }, { status: 400 });
    }

    // Per-outlet Paybills: blank clears (POS M-Pesa stays disabled at that
    // outlet until a real Paybill is saved); anything non-blank must be a
    // valid 5-9 digit Paybill. We never invent a number for an outlet.
    const outletUpdates: { id: string; name: string; paybill: string | null }[] = [];
    if (outletPaybills !== undefined) {
      if (!Array.isArray(outletPaybills)) {
        return NextResponse.json({ error: 'outletPaybills must be an array' }, { status: 400 });
      }
      const ids = new Set<string>();
      for (const row of outletPaybills) {
        const id = typeof row?.outletId === 'string' ? row.outletId : '';
        if (!id) return NextResponse.json({ error: 'Invalid outlet in paybill list' }, { status: 400 });
        ids.add(id);
      }
      const outlets = await prisma.outlet.findMany({ where: { id: { in: [...ids] } } });
      if (outlets.length !== ids.size) {
        return NextResponse.json({ error: 'One of the outlets no longer exists — refresh settings and try again' }, { status: 400 });
      }
      for (const row of outletPaybills) {
        const outlet = outlets.find((o) => o.id === row.outletId)!;
        if (!isValidPaybillInput(row?.paybill)) {
          return NextResponse.json({ error: `${outlet.name} M-Pesa Paybill must be 5-9 digits` }, { status: 400 });
        }
        outletUpdates.push({ id: outlet.id, name: outlet.name, paybill: normalizePaybill(row.paybill) });
      }
    }

    await getTaxSettings(); // ensures the row exists before updating
    const data: {
      vatRate?: number;
      kraPin?: string | null;
      farmMpesaPaybill?: string | null;
    } = {};
    if (vatRate !== undefined) data.vatRate = vatRate;
    if (kraPin !== undefined) data.kraPin = kraPin?.trim() || null;
    if (farmMpesaPaybill !== undefined) data.farmMpesaPaybill = normalizePaybill(farmMpesaPaybill);

    const updated = await prisma.$transaction(async (tx) => {
      for (const u of outletUpdates) {
        await tx.outlet.update({ where: { id: u.id }, data: { mpesaPaybill: u.paybill } });
      }
      return tx.businessSettings.update({ where: { id: 'singleton' }, data });
    });

    const changes: string[] = [];
    if (vatRate !== undefined) changes.push(`VAT ${vatRate}%`);
    if (kraPin !== undefined) changes.push(`KRA PIN ${kraPin ? 'set' : 'cleared'}`);
    if (farmMpesaPaybill !== undefined) changes.push(`farm M-Pesa Paybill → ${normalizePaybill(farmMpesaPaybill) || `${DEFAULT_FARM_PAYBILL} (default)`}`);
    for (const u of outletUpdates) {
      changes.push(`${u.name} outlet Paybill → ${u.paybill || 'not set'}`);
    }
    await logActivity({
      actorType: 'staff', actorId: admin.clerkUserId, actorName: admin.name,
      action: 'settings.update', entityType: 'BusinessSettings', entityId: 'singleton',
      summary: `updated settings${changes.length ? `: ${changes.join(', ')}` : ''}`
    });
    return NextResponse.json({ settings: updated });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

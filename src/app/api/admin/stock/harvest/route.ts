import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, requireStaff, identityErrorStatus } from '@/lib/identity';
import { recordHarvest, listHarvests, updateHarvest, deleteHarvest, type StockActor } from '@/lib/stock';

export const dynamic = 'force-dynamic';

function actorOf(staff: { clerkUserId: string; name: string }): StockActor {
  return { type: 'staff', id: staff.clerkUserId, name: staff.name };
}

// List recent harvests (pieces counted per unit - no size breakdown) (staff).
export async function GET(req: NextRequest) {
  try {
    await requireStaff();
    const limit = Number(req.nextUrl.searchParams.get('limit') || 100);
    const harvests = await listHarvests(Number.isFinite(limit) ? limit : 100);
    return NextResponse.json({ harvests });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

// Record a harvest from a unit: pieces counted (no sizes) + optional total
// weight in kg (blank = estimated from average piece weight), stock date,
// expected harvest date, actual harvest date + time.
export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaff();
    const body = await req.json();
    const result = await recordHarvest(
      {
        unitId: body.unitId,
        sourceType: body.sourceType,
        sourceNumber: body.sourceNumber,
        stockDate: body.stockDate,
        expectedHarvestDate: body.expectedHarvestDate,
        harvestDate: body.harvestDate,
        pieces: body.pieces,
        weightKg: body.weightKg,
        note: body.note
      },
      actorOf(staff)
    );
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ harvest: result.record }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

// Correct a harvest record (admin only - edits shift farm stock balances).
export async function PATCH(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    const body = await req.json();
    const result = await updateHarvest(body?.id, body || {}, actorOf(staff));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ harvest: result.record });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    let id = req.nextUrl.searchParams.get('id') || '';
    if (!id) {
      const body = await req.json().catch(() => null);
      id = body?.id || '';
    }
    const result = await deleteHarvest(id, actorOf(staff));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ deleted: result.record });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { requireStaff, requireAdmin, identityErrorStatus } from '@/lib/identity';
import { deleteDistribution, recordDistribution } from '@/lib/stock';

export const dynamic = 'force-dynamic';

// Send fish from farm stock to an outlet, in pieces and/or kg.
export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaff();
    const body = await req.json();
    const result = await recordDistribution(
      {
        outletId: body.outletId,
        outlet: body.outlet,
        pieces: body.pieces,
        weightKg: body.weightKg,
        sourceUnitId: body.sourceUnitId,
        note: body.note
      },
      { type: 'staff', id: staff.clerkUserId, name: staff.name }
    );
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ distribution: result.record });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

// Remove a mistaken send-out (admin only) and return that stock to the farm.
export async function DELETE(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    let id = req.nextUrl.searchParams.get('id') || '';
    if (!id) {
      const body = await req.json().catch(() => null);
      id = body?.id || '';
    }
    const result = await deleteDistribution(id, { type: 'staff', id: staff.clerkUserId, name: staff.name });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ deleted: result.record });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, requireStaff, identityErrorStatus } from '@/lib/identity';
import {
  listUnits,
  createUnit,
  bulkCreateUnits,
  updateUnit,
  deleteUnit,
  type StockActor
} from '@/lib/stock';

export const dynamic = 'force-dynamic';

function actorOf(staff: { clerkUserId: string; name: string }): StockActor {
  return { type: 'staff', id: staff.clerkUserId, name: staff.name };
}

// Any staff member can read the cages/ponds/hatcheries list (needed by the
// harvest form and dashboard); changing the farm structure is admin-only.
export async function GET() {
  try {
    await requireStaff();
    const units = await listUnits();
    return NextResponse.json({ units });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    const body = await req.json();
    if (body?.action === 'bulk') {
      const result = await bulkCreateUnits(
        { type: body.type, from: body.from, to: body.to },
        actorOf(staff)
      );
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ created: result.record.created, skipped: result.record.skipped }, { status: 201 });
    }
    const result = await createUnit(body || {}, actorOf(staff));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ unit: result.record }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    const body = await req.json();
    const result = await updateUnit(body?.id, body || {}, actorOf(staff));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ unit: result.record });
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
    const result = await deleteUnit(id, actorOf(staff));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ deleted: result.record });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

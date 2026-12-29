import { NextResponse } from 'next/server';
import { getStaffSession } from '@/lib/identity';

export const dynamic = 'force-dynamic';

// Lightweight "who am I" check for the storefront navbar so it can show a
// direct Staff Portal link only to signed-in staff. Returns no sensitive
// fields and never writes lastSeenAt (that's reserved for portal visits).
export async function GET() {
  try {
    const staff = await getStaffSession({ touch: false });
    if (!staff) {
      return NextResponse.json(
        { staff: false, admin: false, role: null, name: null },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { staff: true, admin: staff.role === 'admin', role: staff.role, name: staff.name },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { staff: false, admin: false, role: null, name: null },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

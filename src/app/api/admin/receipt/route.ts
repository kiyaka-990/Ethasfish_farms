import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaff, identityErrorStatus } from '@/lib/identity';
import { logActivity } from '@/lib/audit';
import { dispatchReceipt } from '@/lib/receipt';
import { getTaxSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaff();

    const { orderId } = await req.json();
    const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const { kraPin } = await getTaxSettings();
    const result = await dispatchReceipt({
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      orderNumber: order.orderNumber,
      // Credit orders carry status 'pending' (nothing collected yet) - the
      // receipt must still spell out the credit terms, not "PENDING".
      status: order.paymentMethod === 'credit' && order.paymentStatus !== 'paid'
        ? 'credit'
        : order.status,
      dueDate: order.dueDate,
      items: order.items.map((it: any) => ({
        productName: it.productName,
        variantLabel: it.variantLabel,
        quantity: it.quantity,
        lineTotal: it.lineTotal,
        weightKg: it.weightKg ?? undefined,
        unitPrice: it.unitPrice,
        sourceLabel: it.sourceLabel ?? null
      })),
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      cashReceived: order.cashReceived ?? undefined,
      changeDue: order.changeDue ?? undefined,
      mpesaRef: order.mpesaRef,
      mpesaPaybill: order.mpesaPaybill,
      mpesaAccount: order.mpesaAccount || order.orderNumber,
      salesPointName: order.salesPointName,
      servedAt: order.deliveryAddress,
      vatRate: order.vatRate,
      vatAmount: order.vatAmount,
      kraPin
    }, order.customerEmail);

    await logActivity({ actorType: 'staff', actorId: staff.clerkUserId, actorName: staff.name, action: 'order.receipt_resent', entityType: 'Order', entityId: order.id, summary: `resent receipt for order ${order.orderNumber}` });
    return NextResponse.json({ ok: true, result });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

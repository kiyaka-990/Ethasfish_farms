import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaff, identityErrorStatus, Unauthorized, Forbidden } from '@/lib/identity';
import { logActivity } from '@/lib/audit';
import { generateOrderNumber, fmtKsh, normalizeKenyanPhone } from '@/lib/utils';
import { buildReceiptText } from '@/lib/receipt';
import { getTaxSettings, vatPortion } from '@/lib/settings';

export const dynamic = 'force-dynamic';

interface CartItemInput { variantId: string; quantity: number; }

// Staff-level (not admin-only) read of just the VAT rate, so the POS cart
// can show a live breakdown - editing it stays admin-only via /api/admin/settings.
export async function GET() {
  try {
    await requireStaff();
    const { vatRate } = await getTaxSettings();
    return NextResponse.json({ vatRate });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

// In-person counter sale: unlike the online checkout flow, payment is
// already confirmed face-to-face (cash in hand, or the customer showing
// their M-Pesa confirmation SMS) - so there's no async STK push/webhook,
// the order is created already paid, and there's no delivery fee.
// Exception: `credit` (buy now, pay later) hands the goods over now but
// records the order as unpaid with a due date, for staff to collect later.
export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaff();
    const body = await req.json();
    const { items, paymentMethod, cashReceived, mpesaRef, customerName, customerPhone, dueDate } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Cart is empty' }, { status: 400 });
    }
    if (paymentMethod !== 'cash' && paymentMethod !== 'mpesa' && paymentMethod !== 'credit') {
      return NextResponse.json({ error: 'paymentMethod must be cash, mpesa or credit' }, { status: 400 });
    }
    if (paymentMethod === 'mpesa' && !mpesaRef?.trim()) {
      return NextResponse.json({ error: 'M-Pesa reference is required' }, { status: 400 });
    }

    // Credit sales must be attributable to a real person with a deadline,
    // otherwise there's no way to chase the money later.
    let dueDateObj: Date | null = null;
    if (paymentMethod === 'credit') {
      if (!customerName?.trim() || !customerPhone?.trim()) {
        return NextResponse.json({ error: 'Credit sales need the customer name and phone' }, { status: 400 });
      }
      dueDateObj = dueDate ? new Date(dueDate) : null;
      if (!dueDateObj || isNaN(dueDateObj.getTime())) {
        return NextResponse.json({ error: 'Credit sales need a valid payment due date' }, { status: 400 });
      }
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      if (dueDateObj < startOfToday) {
        return NextResponse.json({ error: 'Due date cannot be in the past' }, { status: 400 });
      }
    }

    let normalPhone: string | null = null;
    if (customerPhone?.trim()) {
      try { normalPhone = normalizeKenyanPhone(customerPhone); }
      catch { return NextResponse.json({ error: 'Invalid Kenyan phone number' }, { status: 400 }); }
    }

    // Quantities must be positive whole numbers - negative/NaN values would
    // corrupt the sale total and increment stock instead of decrementing it.
    const requested = new Map<string, number>();
    for (const item of items as CartItemInput[]) {
      const variantId = item?.variantId;
      const quantity = item?.quantity;
      if (typeof variantId !== 'string' || !variantId) {
        return NextResponse.json({ error: 'Invalid cart item' }, { status: 400 });
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        return NextResponse.json({ error: 'Quantity must be a positive whole number' }, { status: 400 });
      }
      requested.set(variantId, (requested.get(variantId) || 0) + quantity);
    }

    const variantIds = [...requested.keys()];
    const variants = await prisma.productVariant.findMany({
      where: { id: { in: variantIds }, active: true },
      include: { product: true }
    });
    if (variants.length !== variantIds.length) {
      return NextResponse.json({ error: 'Some items are unavailable' }, { status: 400 });
    }

    let subtotal = 0;
    const orderItemData: {
      productId: string; variantId: string; productName: string; variantLabel: string;
      unitPrice: number; quantity: number; lineTotal: number;
    }[] = [];
    for (const [variantId, quantity] of requested) {
      const v = variants.find(x => x.id === variantId);
      if (!v) return NextResponse.json({ error: 'Some items are unavailable' }, { status: 400 });
      if (v.priceKsh <= 0) {
        return NextResponse.json({ error: `${v.product.name} (${v.label}) has no price set yet — set a price before selling it` }, { status: 400 });
      }
      if (v.stock < quantity) {
        return NextResponse.json({ error: `Insufficient stock for ${v.product.name} ${v.label}` }, { status: 400 });
      }
      const line = v.priceKsh * quantity;
      subtotal += line;
      orderItemData.push({
        productId: v.productId,
        variantId: v.id,
        productName: v.product.name,
        variantLabel: v.label,
        unitPrice: v.priceKsh,
        quantity,
        lineTotal: line
      });
    }

    const total = subtotal;
    if (paymentMethod === 'cash' && (typeof cashReceived !== 'number' || cashReceived < total)) {
      return NextResponse.json({ error: 'Cash received must cover the total' }, { status: 400 });
    }
    // Credit POS sales require a named customer (checked above); make sure
    // the phone normalized OK before anything is written.
    if (paymentMethod === 'credit' && !normalPhone) {
      return NextResponse.json({ error: 'Credit sales need a valid customer phone number' }, { status: 400 });
    }
    const taxSettings = await getTaxSettings();
    const { vatRate } = taxSettings;
    const vatAmount = vatPortion(subtotal, vatRate);

    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber: generateOrderNumber(),
          customerName: customerName?.trim() || 'Walk-in Customer',
          customerPhone: normalPhone || '',
          deliveryAddress: 'In-store pickup (POS)',
          subtotal,
          deliveryFee: 0,
          total,
          vatRate,
          vatAmount,
          channel: 'pos',
          status: paymentMethod === 'credit' ? 'pending' : 'paid',
          paymentStatus: paymentMethod === 'credit' ? 'unpaid' : 'paid',
          paymentMethod,
          mpesaRef: paymentMethod === 'mpesa' ? mpesaRef.trim() : null,
          dueDate: dueDateObj,
          items: { create: orderItemData },
          // No Payment row for credit - nothing has been received yet.
          // Recording the repayment later creates it (see /api/admin/orders PATCH).
          ...(paymentMethod === 'credit' ? {} : {
            payments: {
              create: {
                method: paymentMethod,
                amount: total,
                status: 'success',
                reference: paymentMethod === 'mpesa' ? mpesaRef.trim() : null
              }
            }
          })
        },
        include: { items: true }
      });
      for (const [variantId, quantity] of requested) {
        await tx.productVariant.update({
          where: { id: variantId },
          data: { stock: { decrement: quantity } }
        });
      }
      return created;
    });

    await logActivity({
      actorType: 'staff',
      actorId: staff.clerkUserId,
      actorName: staff.name,
      action: 'pos.sale',
      entityType: 'Order',
      entityId: order.id,
      summary: paymentMethod === 'credit'
        ? `POS credit sale ${order.orderNumber} - ${fmtKsh(total)} on credit, due ${dueDateObj!.toLocaleDateString('en-GB')} by ${staff.name}`
        : `POS sale ${order.orderNumber} - ${fmtKsh(total)} (${paymentMethod}) by ${staff.name}`
    });

    const receiptText = buildReceiptText({
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      orderNumber: order.orderNumber,
      status: paymentMethod === 'credit' ? 'credit' : 'paid',
      dueDate: dueDateObj,
      items: order.items.map(i => ({
        productName: i.productName,
        variantLabel: i.variantLabel,
        quantity: i.quantity,
        lineTotal: i.lineTotal,
        weight: variants.find(v => v.id === i.variantId)?.weight
      })),
      subtotal: order.subtotal,
      deliveryFee: 0,
      total: order.total,
      mpesaRef: order.mpesaRef,
      servedAt: staff.name,
      vatRate: order.vatRate,
      vatAmount: order.vatAmount,
      kraPin: taxSettings.kraPin
    });

    return NextResponse.json({ order, receiptText });
  } catch (e: any) {
    if (e instanceof Unauthorized || e instanceof Forbidden) {
      return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
    }
    console.error('POS sale error:', e);
    return NextResponse.json({ error: e.message || 'Failed to complete sale' }, { status: 500 });
  }
}

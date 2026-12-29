import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateOrderNumber, normalizeKenyanPhone } from '@/lib/utils';
import { getTaxSettings, vatPortion } from '@/lib/settings';
import { farmPaybillFromSettings } from '@/lib/paybill';

export const dynamic = 'force-dynamic';

interface CartItemInput { variantId: string; quantity: number; }

const MAX_QTY_PER_LINE = 1000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { customerName, customerPhone, customerEmail, deliveryAddress, notes, items } = body;
    if (!customerName || !customerPhone || !deliveryAddress) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Cart is empty' }, { status: 400 });
    }

    // Validate cart lines before touching the DB: quantities must be positive
    // whole numbers (a negative/NaN quantity would corrupt totals and stock).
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
      const combined = (requested.get(variantId) || 0) + quantity;
      if (combined > MAX_QTY_PER_LINE) {
        return NextResponse.json({ error: `Maximum ${MAX_QTY_PER_LINE} units per item` }, { status: 400 });
      }
      requested.set(variantId, combined);
    }

    let normalPhone: string;
    try { normalPhone = normalizeKenyanPhone(customerPhone); }
    catch { return NextResponse.json({ error: 'Invalid Kenyan phone number' }, { status: 400 }); }

    // Load variants and validate
    const variantIds = [...requested.keys()];
    const variants = await prisma.productVariant.findMany({
      where: { id: { in: variantIds }, active: true, product: { active: true } },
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
      // Quote-only / unpriced variants must never be sold as free items online.
      if (v.priceKsh <= 0) {
        return NextResponse.json({ error: `${v.product.name} (${v.label}) is not available for online purchase yet` }, { status: 400 });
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

    const deliveryFee = 200;
    const total = subtotal + deliveryFee;
    const taxSettings = await getTaxSettings();
    const { vatRate } = taxSettings;
    const vatAmount = vatPortion(subtotal, vatRate);
    // Online orders are fulfilled by the farm, so they always pay the farm
    // Paybill (default 4998292). Freeze it on the order at creation time so
    // the payment step and receipt agree even if settings change later.
    const paybill = farmPaybillFromSettings(taxSettings);
    const orderNumber = generateOrderNumber();

    // Create order with items, decrement stock atomically
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          orderNumber,
          customerName,
          customerPhone: normalPhone,
          customerEmail: customerEmail || null,
          deliveryAddress,
          notes: notes || null,
          subtotal,
          deliveryFee,
          total,
          vatRate,
          vatAmount,
          mpesaPaybill: paybill,
          mpesaAccount: orderNumber,
          items: { create: orderItemData }
        },
        include: { items: true }
      });
      // Decrement stock
      for (const [variantId, quantity] of requested) {
        await tx.productVariant.update({
          where: { id: variantId },
          data: { stock: { decrement: quantity } }
        });
      }
      return created;
    });

    return NextResponse.json({ order, mpesaPaybill: paybill });
  } catch (e: any) {
    console.error('Order create error:', e);
    return NextResponse.json({ error: e.message || 'Failed to create order' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const orderNumber = req.nextUrl.searchParams.get('orderNumber');
    if (!orderNumber) return NextResponse.json({ error: 'orderNumber required' }, { status: 400 });
    const order = await prisma.order.findUnique({
      where: { orderNumber },
      include: { items: true, payments: true }
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    return NextResponse.json({ order });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

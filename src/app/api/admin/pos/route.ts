import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaff, requireAdmin, identityErrorStatus, Unauthorized, Forbidden } from '@/lib/identity';
import { logActivity } from '@/lib/audit';
import { generateOrderNumber, fmtKsh, normalizeKenyanPhone } from '@/lib/utils';
import { buildReceiptText } from '@/lib/receipt';
import { getTaxSettings, vatPortion } from '@/lib/settings';
import {
  getPosCatalog,
  getPosTodaySales,
  resolvePosLocation,
  effectivePosPrice,
  savePosPrices,
  type PosCatalog
} from '@/lib/pos';
import {
  getFreshFishLedger,
  freshSourceAvailableKg,
  sourceLabel as unitSourceLabel
} from '@/lib/stock';
import { kgForAmount, amountForKg, roundKg, formatKg } from '@/lib/pos-pricing';

export const dynamic = 'force-dynamic';

// Whole tilapia lines carry the amount paid (amountKsh) or the weight in kg
// (weightKg) and the cage/pond they came from (sourceUnitId); every other
// product carries a whole-number quantity.
interface CartItemInput {
  variantId: string;
  quantity?: number;
  weightKg?: number;
  amountKsh?: number;
  sourceUnitId?: string;
}

/** A business-rule failure inside a sale (e.g. stock ran out mid-transaction). */
class SaleError extends Error {}

// Staff-level read: the till catalog priced for the selected selling point
// (farm gate or an outlet), plus the VAT rate, the list of selling points
// and the staff role (so admins see the price editor).
export async function GET(req: NextRequest) {
  try {
    const staff = await requireStaff();
    const locationKey = req.nextUrl.searchParams.get('location') || undefined;
    let catalog: PosCatalog;
    try {
      catalog = await getPosCatalog(locationKey);
    } catch (e: any) {
      return NextResponse.json({ error: e.message || 'Selling point not found' }, { status: 400 });
    }
    const [taxSettings, todaySales] = await Promise.all([
      getTaxSettings(),
      getPosTodaySales(catalog.location.key)
    ]);
    return NextResponse.json({ ...catalog, vatRate: taxSettings.vatRate, role: staff.role, todaySales });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

// Admin-only: set the prices charged at a selling point (farm or outlet).
export async function PATCH(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    const body = await req.json();
    const result = await savePosPrices(
      body?.locationKey ?? body?.location,
      body?.prices,
      { type: 'staff', id: staff.clerkUserId, name: staff.name }
    );
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, count: result.count, locationKey: result.location.key });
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
//
// Prices are resolved server-side for the selected selling point, so the
// till can never charge a client-tampered price.
export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaff();
    const body = await req.json();
    const { items, paymentMethod, cashReceived, mpesaRef, mpesaAccount, customerName, customerPhone, dueDate, locationKey, location } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Cart is empty' }, { status: 400 });
    }
    if (paymentMethod !== 'cash' && paymentMethod !== 'mpesa' && paymentMethod !== 'credit') {
      return NextResponse.json({ error: 'paymentMethod must be cash, mpesa or credit' }, { status: 400 });
    }
    if (paymentMethod === 'mpesa' && !mpesaRef?.trim()) {
      return NextResponse.json({ error: 'M-Pesa reference is required' }, { status: 400 });
    }

    const resolvedLocation = await resolvePosLocation(locationKey ?? location);
    if (!resolvedLocation) {
      return NextResponse.json({ error: 'Pick the selling point (farm or an active outlet) before charging.' }, { status: 400 });
    }
    const salesPoint = resolvedLocation.location;

    // M-Pesa sales are Paybill payments: the customer pays the Paybill for
    // this selling point (farm 4998292, or the outlet's own Paybill) using
    // the account reference shown at the till. The Paybill is always resolved
    // server-side from the selling point, never trusted from the client.
    const paybill = salesPoint.paybill;
    let cleanMpesaAccount: string | null = null;
    if (paymentMethod === 'mpesa') {
      if (!paybill) {
        return NextResponse.json({
          error: `No M-Pesa Paybill is set for ${salesPoint.name}. An admin can add it in Admin → Settings.`
        }, { status: 400 });
      }
      if (mpesaAccount !== undefined && mpesaAccount !== null) {
        if (typeof mpesaAccount !== 'string') {
          return NextResponse.json({ error: 'Invalid M-Pesa account reference' }, { status: 400 });
        }
        cleanMpesaAccount = mpesaAccount.trim().toUpperCase();
        if (cleanMpesaAccount && !/^[A-Z0-9][A-Z0-9._-]{1,19}$/.test(cleanMpesaAccount)) {
          return NextResponse.json({ error: 'M-Pesa account reference must be 2-20 letters, digits, dots, dashes or underscores' }, { status: 400 });
        }
        if (!cleanMpesaAccount) cleanMpesaAccount = null;
      }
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

    // Cart validation. Whole tilapia is sold by weight: the line carries the
    // amount the customer pays (amountKsh) or the weight in kg (weightKg), and
    // the server derives the kilograms from ITS OWN price per kg. Every other
    // product is still sold in positive whole units.
    const rawItems = items as CartItemInput[];
    if (rawItems.length > 100) {
      return NextResponse.json({ error: 'Too many items in one sale' }, { status: 400 });
    }
    const variantIds: string[] = [];
    for (const item of rawItems) {
      const variantId = item?.variantId;
      if (typeof variantId !== 'string' || !variantId) {
        return NextResponse.json({ error: 'Invalid cart item' }, { status: 400 });
      }
      if (!variantIds.includes(variantId)) variantIds.push(variantId);
    }

    const sourceIds = [
      ...new Set(
        rawItems
          .map((i) => (typeof i?.sourceUnitId === 'string' ? i.sourceUnitId.trim() : ''))
          .filter(Boolean)
      )
    ];
    const [variants, overrides, sourceUnits, ledger] = await Promise.all([
      prisma.productVariant.findMany({
        where: { id: { in: variantIds }, active: true },
        include: { product: true }
      }),
      prisma.posPrice.findMany({
        where: { locationKey: salesPoint.key, variantId: { in: variantIds } }
      }),
      prisma.productionUnit.findMany({ where: { id: { in: sourceIds } } }),
      getFreshFishLedger()
    ]);
    if (variants.length !== variantIds.length) {
      return NextResponse.json({ error: 'Some items are unavailable' }, { status: 400 });
    }
    const overrideMap = new Map(overrides.map((o) => [o.variantId, o.priceKsh]));
    const variantById = new Map(variants.map((v) => [v.id, v]));
    const sourceUnitById = new Map(sourceUnits.map((u) => [u.id, u]));
    const freshSourceById = new Map(ledger.sources.map((s) => [s.id, s]));

    const MAX_SALE_KSH = 100_000_000;
    const MAX_WEIGHT_KG = 1_000_000;

    let subtotal = 0;
    const requested = new Map<string, number>(); // variantId -> total units (non-whole products)
    const requestedSourceKg = new Map<string, number>(); // sourceUnitId -> total whole-tilapia kg
    const sourceLabelById = new Map<string, string>();
    const orderItemData: {
      productId: string; variantId: string; productName: string; variantLabel: string;
      unitPrice: number; quantity: number; weightKg: number | null; lineTotal: number;
      sourceUnitId: string | null; sourceLabel: string | null;
    }[] = [];

    for (const item of rawItems) {
      const v = variantById.get(item.variantId)!;
      if (!v.product.active) {
        return NextResponse.json({ error: `${v.product.name} is not available for sale` }, { status: 400 });
      }
      const unitPrice = effectivePosPrice(
        salesPoint.kind,
        v.product.type,
        v.priceKsh,
        overrideMap.get(v.id) ?? null
      );
      if (unitPrice <= 0) {
        return NextResponse.json({ error: `${v.product.name} (${v.label}) has no price set yet — set a price before selling it` }, { status: 400 });
      }

      if (v.product.type === 'whole') {
        // Weighed sale: work out kg from the money taken (or from the kg given).
        let amountKsh: number;
        if (item.amountKsh !== undefined && item.amountKsh !== null) {
          amountKsh = Number(item.amountKsh);
          if (!Number.isInteger(amountKsh) || amountKsh <= 0 || amountKsh > MAX_SALE_KSH) {
            return NextResponse.json({ error: `Enter a valid amount paid for ${v.product.name}` }, { status: 400 });
          }
        } else if (item.weightKg !== undefined && item.weightKg !== null) {
          const weight = Number(item.weightKg);
          if (!Number.isFinite(weight) || weight <= 0 || weight > MAX_WEIGHT_KG) {
            return NextResponse.json({ error: `Enter a valid weight in kg for ${v.product.name}` }, { status: 400 });
          }
          amountKsh = amountForKg(roundKg(weight), unitPrice);
          if (amountKsh <= 0) {
            return NextResponse.json({ error: `Enter a valid weight in kg for ${v.product.name}` }, { status: 400 });
          }
        } else if (item.quantity !== undefined && item.quantity !== null) {
          // Plain "1 kg" tap: quantity means kilograms for whole tilapia.
          const weight = Number(item.quantity);
          if (!Number.isFinite(weight) || weight <= 0 || weight > MAX_WEIGHT_KG) {
            return NextResponse.json({ error: `Enter a valid weight in kg for ${v.product.name}` }, { status: 400 });
          }
          amountKsh = amountForKg(roundKg(weight), unitPrice);
          if (amountKsh <= 0) {
            return NextResponse.json({ error: `Enter a valid weight in kg for ${v.product.name}` }, { status: 400 });
          }
        } else {
          return NextResponse.json({ error: `Enter the amount or weight sold for ${v.product.name}` }, { status: 400 });
        }
        // kg is always derived from the amount charged, so stock and money agree.
        const weightKg = kgForAmount(amountKsh, unitPrice);
        if (!(weightKg > 0)) {
          return NextResponse.json({ error: `Enter a valid amount paid for ${v.product.name}` }, { status: 400 });
        }
        // Every weighed whole-tilapia line must say which cage/pond it came from.
        const sourceId = typeof item.sourceUnitId === 'string' ? item.sourceUnitId.trim() : '';
        if (!sourceId) {
          return NextResponse.json({ error: `Pick the cage or pond the ${v.product.name} came from` }, { status: 400 });
        }
        const sourceUnit = sourceUnitById.get(sourceId);
        if (!sourceUnit || (sourceUnit.type !== 'cage' && sourceUnit.type !== 'pond')) {
          return NextResponse.json({ error: 'Pick an active cage or pond as the source of the whole tilapia' }, { status: 400 });
        }
        if (!sourceUnit.active) {
          return NextResponse.json({ error: `${unitSourceLabel(sourceUnit.type, sourceUnit.number)} is inactive` }, { status: 400 });
        }
        const srcLabel = unitSourceLabel(sourceUnit.type, sourceUnit.number);
        sourceLabelById.set(sourceUnit.id, srcLabel);
        subtotal += amountKsh;
        requestedSourceKg.set(sourceUnit.id, roundKg((requestedSourceKg.get(sourceUnit.id) ?? 0) + weightKg));
        orderItemData.push({
          productId: v.productId,
          variantId: v.id,
          productName: v.product.name,
          variantLabel: `${formatKg(weightKg)} kg @ ${fmtKsh(unitPrice)}/kg`,
          unitPrice,
          quantity: 1,
          weightKg,
          lineTotal: amountKsh,
          sourceUnitId: sourceUnit.id,
          sourceLabel: srcLabel
        });
        continue;
      }

      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) {
        return NextResponse.json({ error: 'Quantity must be a positive whole number' }, { status: 400 });
      }
      const line = unitPrice * quantity;
      subtotal += line;
      requested.set(v.id, (requested.get(v.id) ?? 0) + quantity);
      orderItemData.push({
        productId: v.productId,
        variantId: v.id,
        productName: v.product.name,
        variantLabel: v.label,
        unitPrice,
        quantity,
        weightKg: null,
        lineTotal: line,
        sourceUnitId: null,
        sourceLabel: null
      });
    }

    // Stock check up front (the transaction re-checks under the write lock).
    // Non-whole products use their own catalog stock.
    for (const [variantId, needed] of requested) {
      const v = variantById.get(variantId)!;
      if (v.stock + 1e-9 < needed) {
        const stockText = `${Math.floor(v.stock)} unit${Math.floor(v.stock) === 1 ? '' : 's'}`;
        return NextResponse.json({ error: `Insufficient stock for ${v.product.name} ${v.label} — only ${stockText} left` }, { status: 400 });
      }
    }
    // Whole tilapia draws from harvested cage/pond stock at this selling point.
    for (const [sourceId, neededKg] of requestedSourceKg) {
      const fs = freshSourceById.get(sourceId);
      const avail = fs ? freshSourceAvailableKg(fs, resolvedLocation.outletId) : 0;
      const label = sourceLabelById.get(sourceId) || fs?.label || 'that cage/pond';
      if (neededKg > avail + 0.0005) {
        const message = avail > 0
          ? `Only ${formatKg(avail)} kg of whole tilapia is available from ${label} at ${salesPoint.name} (you entered ${formatKg(neededKg)} kg)`
          : `No whole tilapia is available from ${label} at ${salesPoint.name}`;
        return NextResponse.json({ error: message }, { status: 400 });
      }
    }

    const total = subtotal;
    let cashGiven: number | null = null;
    if (paymentMethod === 'cash') {
      cashGiven = Number(cashReceived);
      if (!Number.isInteger(cashGiven) || cashGiven < total || cashGiven > MAX_SALE_KSH) {
        return NextResponse.json({ error: 'Cash received must cover the total' }, { status: 400 });
      }
    }
    const changeDue = cashGiven != null ? cashGiven - total : null;
    // Credit POS sales require a named customer (checked above); make sure
    // the phone normalized OK before anything is written.
    if (paymentMethod === 'credit' && !normalPhone) {
      return NextResponse.json({ error: 'Credit sales need a valid customer phone number' }, { status: 400 });
    }
    const taxSettings = await getTaxSettings();
    const { vatRate } = taxSettings;
    const vatAmount = vatPortion(subtotal, vatRate);

    const orderNumber = generateOrderNumber();
    const mpesaAccountUsed = paymentMethod === 'mpesa'
      ? (cleanMpesaAccount || normalPhone || orderNumber)
      : null;

    const order = await prisma.$transaction(async (tx) => {
      // Re-check whole-tilapia source balances inside the transaction so two
      // tills can never sell the same kilogram from the same cage/pond.
      if (requestedSourceKg.size > 0) {
        const txLedger = await getFreshFishLedger(tx);
        const txSourceById = new Map(txLedger.sources.map((s) => [s.id, s]));
        for (const [sourceId, neededKg] of requestedSourceKg) {
          const fs = txSourceById.get(sourceId);
          const avail = fs ? freshSourceAvailableKg(fs, resolvedLocation.outletId) : 0;
          if (neededKg > avail + 0.0005) {
            const label = sourceLabelById.get(sourceId) || fs?.label || 'that cage/pond';
            throw new SaleError(`Only ${formatKg(Math.max(0, avail))} kg of whole tilapia is left in ${label} at ${salesPoint.name}`);
          }
        }
      }
      // Non-whole variants are re-read under the write lock.
      for (const [variantId, needed] of requested) {
        const v = variantById.get(variantId)!;
        const fresh = await tx.productVariant.findUnique({ where: { id: variantId }, select: { stock: true } });
        if (!fresh || fresh.stock + 1e-9 < needed) {
          throw new SaleError(`Insufficient stock for ${v.product.name} ${v.label}`);
        }
      }
      const created = await tx.order.create({
        data: {
          orderNumber,
          customerName: customerName?.trim() || 'Walk-in Customer',
          customerPhone: normalPhone || '',
          deliveryAddress: `In-store pickup (POS - ${salesPoint.name})`,
          subtotal,
          deliveryFee: 0,
          total,
          vatRate,
          vatAmount,
          channel: 'pos',
          salesPoint: salesPoint.key,
          salesPointName: salesPoint.name,
          status: paymentMethod === 'credit' ? 'pending' : 'paid',
          paymentStatus: paymentMethod === 'credit' ? 'unpaid' : 'paid',
          paymentMethod,
          cashReceived: paymentMethod === 'cash' ? cashGiven : null,
          changeDue: paymentMethod === 'cash' ? changeDue : null,
          mpesaRef: paymentMethod === 'mpesa' ? mpesaRef.trim() : null,
          mpesaPaybill: paymentMethod === 'mpesa' ? paybill : null,
          mpesaAccount: mpesaAccountUsed,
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
      // Deduct catalog stock for non-whole products only. Whole tilapia stock
      // is derived from harvests minus distributions and POS sales (the order
      // items just written), so there is no separate counter to decrement.
      for (const [variantId, needed] of requested) {
        const fresh = await tx.productVariant.findUnique({ where: { id: variantId }, select: { stock: true } });
        const remaining = Math.max(0, Math.round((fresh?.stock ?? 0) - needed));
        await tx.productVariant.update({ where: { id: variantId }, data: { stock: remaining } });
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
        ? `POS credit sale ${order.orderNumber} at ${salesPoint.name} - ${fmtKsh(total)} on credit, due ${dueDateObj!.toLocaleDateString('en-GB')} by ${staff.name}`
        : `POS sale ${order.orderNumber} at ${salesPoint.name} - ${fmtKsh(total)} (${paymentMethod}) by ${staff.name}`
    });

    const receiptText = buildReceiptText({
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      orderNumber: order.orderNumber,
      status: paymentMethod === 'credit' ? 'credit' : 'paid',
      dueDate: dueDateObj,
      salesPointName: salesPoint.name,
      items: order.items.map(i => ({
        productName: i.productName,
        variantLabel: i.variantLabel,
        quantity: i.quantity,
        lineTotal: i.lineTotal,
        weight: variants.find(v => v.id === i.variantId)?.weight,
        weightKg: i.weightKg,
        unitPrice: i.unitPrice,
        sourceLabel: i.sourceLabel
      })),
      subtotal: order.subtotal,
      deliveryFee: 0,
      total: order.total,
      cashReceived: order.cashReceived,
      changeDue: order.changeDue,
      mpesaRef: order.mpesaRef,
      mpesaPaybill: order.mpesaPaybill,
      mpesaAccount: order.mpesaAccount,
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
    if (e instanceof SaleError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    console.error('POS sale error:', e);
    return NextResponse.json({ error: e.message || 'Failed to complete sale' }, { status: 500 });
  }
}

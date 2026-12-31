import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaff, requireAdmin, identityErrorStatus } from '@/lib/identity';
import { logActivity } from '@/lib/audit';
import { clearBotCache } from '@/lib/chatbot';

export const dynamic = 'force-dynamic';

const MAX_PRICE_KSH = 100_000_000;
const MAX_PIECES = 1_000_000;
const MAX_STOCK = 1_000_000;

// Shared validation for variant edits. Returns an error string, or null when valid.
function validateVariantInput(input: {
  productType: string;
  label: string;
  weight: string;
  perItem: string | null;
  pieces: number;
  priceKsh: number;
  stock: number;
}): string | null {
  if (!input.label || input.label.length > 60) return 'Label is required (max 60 characters)';
  if (!input.weight || input.weight.length > 60) return 'Weight / quantity note is required (max 60 characters)';
  if (input.perItem && input.perItem.length > 120) return 'Per-item note is too long (max 120 characters)';
  if (!Number.isInteger(input.pieces) || input.pieces < 1 || input.pieces > MAX_PIECES) {
    return 'Pieces must be a whole number of at least 1';
  }
  if (!Number.isInteger(input.priceKsh) || input.priceKsh > MAX_PRICE_KSH) {
    return 'Price must be a whole number of KSh';
  }
  // Only quote-based (consultancy) variants may be unpriced. A KSh 0 price on
  // any physical product would let customers check out for free.
  if (input.productType === 'consultancy' ? input.priceKsh < 0 : input.priceKsh < 1) {
    return input.productType === 'consultancy'
      ? 'Price cannot be negative'
      : 'Price must be at least KSh 1 (set the price before saving this product)';
  }
  // Whole tilapia stock is tracked in kilograms (decimals allowed), so any
  // variant may hold a fractional stock value.
  if (!Number.isFinite(input.stock) || input.stock < 0 || input.stock > MAX_STOCK) {
    return 'Stock must be 0 or more';
  }
  return null;
}

function variantChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
  const fields = ['label', 'pieces', 'weight', 'perItem', 'priceKsh', 'stock', 'active'] as const;
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const f of fields) {
    if (before[f] !== after[f]) changes[f] = { from: before[f], to: after[f] };
  }
  return changes;
}

export async function GET() {
  try {
    await requireStaff();
    const products = await prisma.product.findMany({
      include: { variants: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { sortOrder: 'asc' }
    });
    return NextResponse.json({ products });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    const body = await req.json();
    const { type, productId, variantId } = body;

    if (type === 'updateProduct' && productId) {
      const updated = await prisma.product.update({
        where: { id: productId },
        data: {
          name: body.name,
          description: body.description,
          badge: body.badge ?? null,
          active: body.active ?? true,
          imageUrl: body.imageUrl ?? null,
          videoUrl: body.videoUrl ?? null
        }
      });
      clearBotCache();
      await logActivity({ actorType: 'staff', actorId: staff.clerkUserId, actorName: staff.name, action: 'product.update', entityType: 'Product', entityId: updated.id, summary: `updated product "${updated.name}"` });
      return NextResponse.json({ product: updated });
    }

    if (type === 'updateVariant' && variantId) {
      const existing = await prisma.productVariant.findUnique({
        where: { id: variantId },
        include: { product: true }
      });
      if (!existing) return NextResponse.json({ error: 'Variant not found' }, { status: 404 });

      const label = typeof body.label === 'string' ? body.label.trim() : '';
      const weight = typeof body.weight === 'string' ? body.weight.trim() : '';
      const perItemRaw = typeof body.perItem === 'string' ? body.perItem.trim() : '';
      const pieces = body.pieces === undefined || body.pieces === null || body.pieces === ''
        ? existing.pieces
        : Number(body.pieces);
      const priceKsh = Number(body.priceKsh);
      const stock = Math.round(Number(body.stock) * 1000) / 1000;
      const active = body.active === undefined ? existing.active : Boolean(body.active);

      const input = { productType: existing.product.type, label, weight, perItem: perItemRaw || null, pieces, priceKsh, stock };
      const validationError = validateVariantInput(input);
      if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

      const before = {
        label: existing.label, pieces: existing.pieces, weight: existing.weight, perItem: existing.perItem,
        priceKsh: existing.priceKsh, stock: existing.stock, active: existing.active
      };
      const after = { label, weight, perItem: perItemRaw || null, pieces, priceKsh, stock, active };
      const changes = variantChanges(before, after);

      const updated = await prisma.productVariant.update({
        where: { id: variantId },
        data: after
      });
      clearBotCache(); // the bot picks up new prices instantly
      const changedKeys = Object.keys(changes);
      await logActivity({
        actorType: 'staff',
        actorId: staff.clerkUserId,
        actorName: staff.name,
        action: 'variant.update',
        entityType: 'ProductVariant',
        entityId: updated.id,
        summary: `updated variant "${updated.label}" → KSh ${updated.priceKsh}${changedKeys.length ? ` (changed: ${changedKeys.join(', ')})` : ''}`,
        metadata: { productId: existing.productId, before, after, changes }
      });
      return NextResponse.json({ variant: updated });
    }

    return NextResponse.json({ error: 'Unknown operation' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    const body = await req.json();

    if (body.type === 'createVariant') {
      const product = await prisma.product.findUnique({ where: { id: body.productId } });
      if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

      const label = typeof body.label === 'string' ? body.label.trim() : '';
      const weight = typeof body.weight === 'string' ? body.weight.trim() : '';
      const perItemRaw = typeof body.perItem === 'string' ? body.perItem.trim() : '';
      const pieces = Number(body.pieces);
      const priceKsh = Number(body.priceKsh);
      const stock = Math.round(Number(body.stock) * 1000) / 1000;

      const input = { productType: product.type, label, weight, perItem: perItemRaw || null, pieces, priceKsh, stock };
      const validationError = validateVariantInput(input);
      if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

      const created = await prisma.productVariant.create({
        data: {
          productId: product.id,
          label,
          pieces,
          weight,
          perItem: perItemRaw || null,
          priceKsh,
          stock,
          active: body.active === undefined ? true : Boolean(body.active),
          sortOrder: Number.isInteger(Number(body.sortOrder)) && Number(body.sortOrder) > 0 ? Number(body.sortOrder) : 99
        }
      });
      clearBotCache();
      await logActivity({ actorType: 'staff', actorId: staff.clerkUserId, actorName: staff.name, action: 'variant.create', entityType: 'ProductVariant', entityId: created.id, summary: `added variant "${created.label}" (${created.pieces} pcs, ${created.weight}) → KSh ${created.priceKsh}`, metadata: { productId: product.id, variant: input } });
      return NextResponse.json({ variant: created });
    }

    if (body.type === 'createProduct') {
      const created = await prisma.product.create({
        data: {
          slug: body.slug,
          name: body.name,
          type: body.type2 || body.productType || 'whole',
          description: body.description || '',
          imageUrl: body.imageUrl ?? null,
          videoUrl: body.videoUrl ?? null,
          badge: body.badge ?? null,
          sortOrder: parseInt(body.sortOrder, 10) || 99
        }
      });
      clearBotCache();
      await logActivity({ actorType: 'staff', actorId: staff.clerkUserId, actorName: staff.name, action: 'product.create', entityType: 'Product', entityId: created.id, summary: `created product "${created.name}"` });
      return NextResponse.json({ product: created });
    }

    return NextResponse.json({ error: 'Unknown operation' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const staff = await requireAdmin();
    const variantId = req.nextUrl.searchParams.get('variantId');
    const productId = req.nextUrl.searchParams.get('productId');

    if (variantId) {
      await prisma.productVariant.delete({ where: { id: variantId } });
      clearBotCache();
      await logActivity({ actorType: 'staff', actorId: staff.clerkUserId, actorName: staff.name, action: 'variant.delete', entityType: 'ProductVariant', entityId: variantId, summary: 'deleted a product variant' });
      return NextResponse.json({ ok: true });
    }
    if (productId) {
      await prisma.product.delete({ where: { id: productId } });
      clearBotCache();
      await logActivity({ actorType: 'staff', actorId: staff.clerkUserId, actorName: staff.name, action: 'product.delete', entityType: 'Product', entityId: productId, summary: 'deleted a product' });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'variantId or productId required' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: identityErrorStatus(e) });
  }
}

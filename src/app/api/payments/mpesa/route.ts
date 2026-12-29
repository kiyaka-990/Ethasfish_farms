import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { stkPush } from '@/lib/mpesa';
import { getTaxSettings } from '@/lib/settings';
import { farmPaybillFromSettings, normalizePaybill } from '@/lib/paybill';
import { fmtKsh } from '@/lib/utils';

export const dynamic = 'force-dynamic';

// Public: the farm Paybill customers should pay to for online orders.
// This is payment instructions, not a secret - the checkout page shows it
// before and after the order is placed.
export async function GET() {
  try {
    const settings = await getTaxSettings();
    return NextResponse.json({ paybill: farmPaybillFromSettings(settings) });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Could not load Paybill' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { orderId } = await req.json();
    if (!orderId || typeof orderId !== 'string') {
      return NextResponse.json({ error: 'Order id is required' }, { status: 400 });
    }
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    if (order.paymentStatus === 'paid') return NextResponse.json({ error: 'Already paid' }, { status: 400 });

    const settings = await getTaxSettings();
    const paybill = normalizePaybill(order.mpesaPaybill) || farmPaybillFromSettings(settings);
    const account = order.mpesaAccount || order.orderNumber;
    const amountText = fmtKsh(order.total);
    const manualMessage = `Pay ${amountText} via M-Pesa Paybill ${paybill}, account ${account}.`;

    // If M-Pesa creds are not configured, return manual Paybill instructions
    // so the customer can still pay from their phone.
    const consumerKey = process.env.MPESA_CONSUMER_KEY;
    const consumerSecret = process.env.MPESA_CONSUMER_SECRET;
    const passkey = process.env.MPESA_PASSKEY;
    const callbackUrl = process.env.MPESA_CALLBACK_URL;
    const callbackSecret = process.env.MPESA_CALLBACK_SECRET;
    const envShortcode = (process.env.MPESA_SHORTCODE || '').trim();
    if (!consumerKey || !consumerSecret || !passkey || !callbackUrl || !callbackSecret) {
      return NextResponse.json({
        configured: false,
        success: false,
        stkSent: false,
        paybill,
        account,
        amount: order.total,
        orderNumber: order.orderNumber,
        message: `Order saved. ${manualMessage}`
      });
    }

    // Never send an STK prompt for one Paybill while showing another. The
    // passkey env belongs to MPESA_SHORTCODE, so only push when that matches
    // the farm Paybill; otherwise the customer pays manually to the Paybill.
    if (envShortcode && envShortcode !== paybill) {
      console.warn(`[mpesa] MPESA_SHORTCODE (${envShortcode}) does not match farm Paybill (${paybill}) - skipping STK push, showing manual Paybill instructions.`);
      return NextResponse.json({
        configured: true,
        success: false,
        stkSent: false,
        manual: true,
        paybill,
        account,
        amount: order.total,
        orderNumber: order.orderNumber,
        message: `Order saved. ${manualMessage}`
      });
    }

    let stk;
    try {
      stk = await stkPush({
        phone: order.customerPhone,
        amount: order.total,
        reference: account,
        description: `Ethasfish ${account}`,
        shortcode: paybill
      });
    } catch (e: any) {
      // Daraja/network failure: the order is already saved, so fall back to
      // clear manual Paybill instructions instead of a dead-end error.
      console.error('M-Pesa STK error:', e);
      return NextResponse.json({
        configured: true,
        success: false,
        stkSent: false,
        manual: true,
        paybill,
        account,
        amount: order.total,
        orderNumber: order.orderNumber,
        message: `We couldn't send the M-Pesa prompt right now. ${manualMessage}`
      });
    }

    if (stk.ResponseCode === '0' && stk.CheckoutRequestID) {
      await prisma.$transaction([
        prisma.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: 'processing',
            mpesaCheckoutId: stk.CheckoutRequestID,
            mpesaPaybill: paybill,
            mpesaAccount: account
          }
        }),
        prisma.payment.create({
          data: {
            orderId: order.id,
            method: 'mpesa',
            amount: order.total,
            status: 'initiated',
            checkoutId: stk.CheckoutRequestID,
            rawResponse: JSON.stringify(stk)
          }
        })
      ]);

      // Don't leak CheckoutRequestID/MerchantRequestID to the client - the
      // callback route trusts whoever presents a valid CheckoutRequestID
      // (scoped by the callback secret), so the client only needs to know
      // whether the push was sent.
      return NextResponse.json({
        configured: true,
        success: true,
        stkSent: true,
        paybill,
        account,
        amount: order.total,
        orderNumber: order.orderNumber,
        message: stk.CustomerMessage || `Enter your M-Pesa PIN to pay ${amountText} via Paybill ${paybill}.`
      });
    }

    console.error('[mpesa] STK push rejected:', stk);
    const reason = stk.errorMessage || stk.ResponseDescription || 'please try again';
    return NextResponse.json({
      configured: true,
      success: false,
      stkSent: false,
      manual: true,
      paybill,
      account,
      amount: order.total,
      orderNumber: order.orderNumber,
      message: `The M-Pesa prompt couldn't be sent (${reason}). ${manualMessage}`
    });
  } catch (e: any) {
    console.error('M-Pesa STK error:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

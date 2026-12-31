// Till pricing helpers shared by the POS screen (client) and the POS API
// (server). Kept free of Prisma/server imports so the client bundle stays clean.
//
// Whole tilapia is sold by weight: the customer pays an amount (cash, M-Pesa
// or credit) and the kilograms are derived from the till's price per kg:
//   kg = amount / pricePerKg        (e.g. KSh 3,000 at 400/kg -> 7.5 kg)
// The server always re-does this sum from its own price so the stock
// deduction can never be faked by the browser.

/** Default till price per kg for whole tilapia at the farm gate (Othany). */
export const FARM_WHOLE_PRICE = 300;
/** Default till price per kg for whole tilapia at outlets (Kisumu, Nairobi, ...). */
export const OUTLET_WHOLE_PRICE = 400;

/** Rounds a weight to grams (3 decimal places of a kg). */
export function roundKg(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Formats kilograms without trailing zeros: 7.5 -> "7.5", 10 -> "10", 0.667 -> "0.667". */
export function formatKg(n: number): string {
  return String(roundKg(n));
}

/** Kilograms bought for a given amount paid at a price per kg. */
export function kgForAmount(amountKsh: number, pricePerKg: number): number {
  if (!(pricePerKg > 0) || !(amountKsh > 0)) return 0;
  return roundKg(amountKsh / pricePerKg);
}

/** Amount to charge for a given weight (whole shillings). */
export function amountForKg(weightKg: number, pricePerKg: number): number {
  if (!(pricePerKg > 0) || !(weightKg > 0)) return 0;
  return Math.round(weightKg * pricePerKg);
}

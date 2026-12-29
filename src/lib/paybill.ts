// M-Pesa Paybill configuration helpers shared by server routes and client UI.
// No secrets or server-only imports here - safe to import from client
// components (the Paybill number itself is public payment information).

/** Default farm Paybill: used for online checkout and the farm-gate POS. */
export const DEFAULT_FARM_PAYBILL = '4998292';

/**
 * Cleans a user-entered Paybill number. Returns null for blank input or
 * anything that isn't 5-9 digits (Safaricom Paybill numbers are numeric).
 */
export function normalizePaybill(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const digits = String(value).trim().replace(/[\s-]/g, '').replace(/^\+/, '');
  if (!digits) return null;
  return /^\d{5,9}$/.test(digits) ? digits : null;
}

/** True when an input is either blank (clears/resets) or a valid Paybill. */
export function isValidPaybillInput(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const raw = String(value).trim();
  if (!raw) return true;
  return normalizePaybill(raw) !== null;
}

/** The farm Paybill in effect: saved setting, else the 4998292 default. */
export function farmPaybillFromSettings(settings: { farmMpesaPaybill?: string | null } | null | undefined): string {
  return normalizePaybill(settings?.farmMpesaPaybill) || DEFAULT_FARM_PAYBILL;
}

/**
 * Fresh account/reference shown to a POS customer paying via Paybill, e.g.
 * "POS-7K3P9Q". Avoids 0/O/1/I so it's easy to read out loud or copy from
 * the till screen, and lets staff match the M-Pesa Paybill statement line
 * back to the order (it's stored on the order as mpesaAccount).
 */
export function newPosPaybillAccount(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `POS-${code}`;
}

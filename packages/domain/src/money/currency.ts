import { DomainError } from '../shared/domain-error.js';

/**
 * Supported assets and the number of decimal places each one uses.
 * Amounts are stored as integers in the smallest unit (cents, satoshis) to avoid
 * floating point errors.
 */
const SCALES = {
  ARS: 2,
  USD: 2,
  USDT: 6,
  BTC: 8,
} as const;

export type CurrencyCode = keyof typeof SCALES;

export const CURRENCY_CODES = Object.keys(SCALES) as CurrencyCode[];

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.hasOwn(SCALES, value);
}

export function toCurrencyCode(value: string): CurrencyCode {
  if (!isCurrencyCode(value)) {
    throw new DomainError('unsupported_currency', `Unsupported currency "${value}"`);
  }
  return value;
}

export function scaleOf(currency: CurrencyCode): number {
  return SCALES[currency];
}

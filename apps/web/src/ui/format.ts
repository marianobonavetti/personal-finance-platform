import type { Money } from '@pfp/domain';

const SYMBOLS: Record<string, string> = { ARS: '$', USD: 'US$' };

/** Formats money the Argentine way ("$ 1.234,56") without going through floats. */
export function formatMoney(money: Money): string {
  const [whole = '0', fraction] = money.toDecimalString().replace('-', '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const number = fraction ? `${grouped},${fraction}` : grouped;
  const sign = money.isNegative() ? '-' : '';
  const symbol = SYMBOLS[money.currency];
  return symbol ? `${sign}${symbol} ${number}` : `${sign}${number} ${money.currency}`;
}

/** Accepts "1.234,56", "1234,5" or "1234.50" and returns "1234.56"-style decimals. */
export function normalizeAmountInput(raw: string): string {
  const compact = raw.replace(/\s|\$/g, '');
  if (compact.includes(',')) {
    return compact.replace(/\./g, '').replace(',', '.');
  }
  // Only dots: a single dot followed by 1-2 digits is a decimal separator.
  return /^\d+\.\d{1,2}$/.test(compact) ? compact : compact.replace(/\./g, '');
}

/** Today's date on the device, as YYYY-MM-DD. */
export function todayLocal(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function monthRange(month: string): { from: string; to: string } {
  const [year = 0, m = 1] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` };
}

export function shiftMonth(month: string, delta: number): string {
  const [year = 0, m = 1] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, m - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

const MONTH_FORMAT = new Intl.DateTimeFormat('es-AR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const DAY_FORMAT = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export function formatMonth(month: string): string {
  const label = MONTH_FORMAT.format(new Date(`${month}-01T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatDay(day: string): string {
  return DAY_FORMAT.format(new Date(`${day}T00:00:00Z`));
}

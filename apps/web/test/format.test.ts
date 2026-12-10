import { Money } from '@pfp/domain';
import { describe, expect, it } from 'vitest';
import {
  formatMoney,
  monthRange,
  normalizeAmountInput,
  shiftMonth,
  todayLocal,
} from '../src/ui/format.js';

describe('format', () => {
  it('formats money in es-AR style', () => {
    expect(formatMoney(Money.parse('1234567.5', 'ARS'))).toBe('$ 1.234.567,50');
    expect(formatMoney(Money.parse('-10', 'USD'))).toBe('-US$ 10,00');
    expect(formatMoney(Money.parse('0.0001', 'BTC'))).toBe('0,00010000 BTC');
  });

  it('normalizes amounts typed with Argentine separators', () => {
    expect(normalizeAmountInput('1.234,56')).toBe('1234.56');
    expect(normalizeAmountInput('2500,5')).toBe('2500.5');
    expect(normalizeAmountInput('$ 1.500')).toBe('1500');
    expect(normalizeAmountInput('99.90')).toBe('99.90');
  });

  it('handles months and local dates', () => {
    expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(todayLocal(new Date(2026, 11, 9, 23, 30))).toBe('2026-12-09');
  });
});

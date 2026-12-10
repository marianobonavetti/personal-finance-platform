import { describe, expect, it } from 'vitest';
import { DomainError, Money } from '../src/index.js';

describe('Money', () => {
  it('parses decimal strings into minor units', () => {
    expect(Money.parse('1234.5', 'ARS').minorUnits).toBe(123450n);
    expect(Money.parse('-0.01', 'USD').minorUnits).toBe(-1n);
    expect(Money.parse('0.00000001', 'BTC').minorUnits).toBe(1n);
  });

  it('rejects more decimals than the currency supports', () => {
    expect(() => Money.parse('1.001', 'ARS')).toThrow(DomainError);
  });

  it('rejects malformed amounts and unknown currencies', () => {
    expect(() => Money.parse('1,5', 'ARS')).toThrow(/not a valid decimal/);
    expect(() => Money.parse('1e3', 'ARS')).toThrow(DomainError);
    expect(() => Money.zero('EUR')).toThrow(/Unsupported currency/);
  });

  it('adds and subtracts without floating point drift', () => {
    const total = Money.parse('0.1', 'USD').add(Money.parse('0.2', 'USD'));
    expect(total.toDecimalString()).toBe('0.30');
    expect(total.subtract(Money.parse('0.3', 'USD')).isZero()).toBe(true);
  });

  it('refuses to mix currencies', () => {
    expect(() => Money.parse('1', 'ARS').add(Money.parse('1', 'USD'))).toThrow(
      expect.objectContaining({ code: 'currency_mismatch' }),
    );
  });

  it('formats with the exact scale of the currency', () => {
    expect(Money.ofMinor(5n, 'ARS').toDecimalString()).toBe('0.05');
    expect(Money.ofMinor(-123456n, 'ARS').toString()).toBe('-1234.56 ARS');
  });
});

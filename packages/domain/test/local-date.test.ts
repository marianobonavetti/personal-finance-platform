import { describe, expect, it } from 'vitest';
import { LocalDate } from '../src/index.js';

describe('LocalDate', () => {
  it('accepts real calendar dates', () => {
    expect(LocalDate.parse('2024-02-29').toString()).toBe('2024-02-29');
  });

  it('rejects impossible dates and other formats', () => {
    expect(() => LocalDate.parse('2025-02-29')).toThrow(/real calendar date/);
    expect(() => LocalDate.parse('10/12/2026')).toThrow(/YYYY-MM-DD/);
  });

  it('compares chronologically', () => {
    expect(LocalDate.parse('2026-12-10').isAfter(LocalDate.parse('2026-11-30'))).toBe(true);
  });
});

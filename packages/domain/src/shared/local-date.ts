import { DomainError } from './domain-error.js';

/**
 * A calendar date without time zone (YYYY-MM-DD).
 * Expenses happen on a day, not at an instant, so we never store them as timestamps.
 */
export class LocalDate {
  private constructor(readonly value: string) {}

  static parse(value: string): LocalDate {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      throw new DomainError('invalid_date', `Expected YYYY-MM-DD, got "${value}"`);
    }
    const [, year, month, day] = match.map(Number) as [number, number, number, number];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new DomainError('invalid_date', `"${value}" is not a real calendar date`);
    }
    return new LocalDate(value);
  }

  isAfter(other: LocalDate): boolean {
    return this.value > other.value;
  }

  equals(other: LocalDate): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}

import { DomainError } from '../shared/domain-error.js';
import { scaleOf, toCurrencyCode, type CurrencyCode } from './currency.js';

/**
 * Immutable amount of a given currency, kept as an integer number of minor units.
 */
export class Money {
  private constructor(
    readonly minorUnits: bigint,
    readonly currency: CurrencyCode,
  ) {}

  static ofMinor(minorUnits: bigint, currency: string): Money {
    return new Money(minorUnits, toCurrencyCode(currency));
  }

  static zero(currency: string): Money {
    return Money.ofMinor(0n, currency);
  }

  /** Parses a decimal string such as "1234.5" or "-0.01". Never accepts floats. */
  static parse(amount: string, currency: string): Money {
    const code = toCurrencyCode(currency);
    const scale = scaleOf(code);
    const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(amount.trim());
    if (!match) {
      throw new DomainError('invalid_amount', `"${amount}" is not a valid decimal amount`);
    }
    const [, sign, whole = '0', fraction = ''] = match;
    if (fraction.length > scale) {
      throw new DomainError(
        'invalid_amount',
        `${code} supports at most ${scale} decimal places, got "${amount}"`,
      );
    }
    const minor = BigInt(whole + fraction.padEnd(scale, '0'));
    return new Money(sign ? -minor : minor, code);
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.minorUnits + other.minorUnits, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.minorUnits - other.minorUnits, this.currency);
  }

  negate(): Money {
    return new Money(-this.minorUnits, this.currency);
  }

  isZero(): boolean {
    return this.minorUnits === 0n;
  }

  isPositive(): boolean {
    return this.minorUnits > 0n;
  }

  isNegative(): boolean {
    return this.minorUnits < 0n;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.minorUnits === other.minorUnits;
  }

  /** Decimal representation with exactly the currency's scale, e.g. "1234.50". */
  toDecimalString(): string {
    const scale = scaleOf(this.currency);
    const negative = this.minorUnits < 0n;
    const digits = (negative ? -this.minorUnits : this.minorUnits)
      .toString()
      .padStart(scale + 1, '0');
    const whole = digits.slice(0, digits.length - scale);
    const fraction = digits.slice(digits.length - scale);
    return `${negative ? '-' : ''}${whole}${scale > 0 ? `.${fraction}` : ''}`;
  }

  toString(): string {
    return `${this.toDecimalString()} ${this.currency}`;
  }

  private assertSameCurrency(other: Money): void {
    if (other.currency !== this.currency) {
      throw new DomainError(
        'currency_mismatch',
        `Cannot combine ${this.currency} with ${other.currency}`,
      );
    }
  }
}

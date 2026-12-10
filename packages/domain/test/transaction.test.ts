import { describe, expect, it } from 'vitest';
import { LocalDate, Money, Transaction } from '../src/index.js';
import { accountId, categoryId, transactionId, userId } from './fixtures.js';

const base = {
  id: transactionId,
  ownerId: userId,
  accountId,
  occurredOn: LocalDate.parse('2026-12-10'),
  description: '  Verdulería   del barrio ',
};

describe('Transaction', () => {
  it('records an expense with a negative signed amount', () => {
    const tx = Transaction.recordExpense({ ...base, amount: Money.parse('2500', 'ARS') });
    expect(tx.kind).toBe('EXPENSE');
    expect(tx.signedAmount().toDecimalString()).toBe('-2500.00');
    expect(tx.toSnapshot()).toMatchObject({
      description: 'Verdulería del barrio',
      source: 'MANUAL',
      categoryId: null,
    });
  });

  it('records income with a positive signed amount', () => {
    const tx = Transaction.recordIncome({ ...base, amount: Money.parse('1000', 'USD') });
    expect(tx.signedAmount().isPositive()).toBe(true);
  });

  it('requires a positive amount', () => {
    expect(() => Transaction.recordExpense({ ...base, amount: Money.zero('ARS') })).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
  });

  it('rejects overly long descriptions', () => {
    expect(() =>
      Transaction.recordExpense({
        ...base,
        amount: Money.parse('1', 'ARS'),
        description: 'x'.repeat(201),
      }),
    ).toThrow(expect.objectContaining({ code: 'invalid_description' }));
  });

  it('cannot be changed once voided', () => {
    const tx = Transaction.recordExpense({ ...base, amount: Money.parse('1', 'ARS') }).void();
    expect(tx.isVoided).toBe(true);
    expect(() => tx.categorize(categoryId)).toThrow(
      expect.objectContaining({ code: 'transaction_voided' }),
    );
  });
});

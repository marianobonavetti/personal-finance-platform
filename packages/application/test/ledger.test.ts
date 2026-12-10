import { describe, expect, it } from 'vitest';
import { createWorld } from './helpers.js';

async function setup() {
  const { device } = createWorld();
  const phone = device();
  const cash = await phone.ledger.openAccount({ name: 'Efectivo', type: 'CASH', currency: 'ARS' });
  const food = await phone.ledger.createCategory({ name: 'Comida', kind: 'EXPENSE' });
  return { phone, cash, food };
}

describe('Ledger', () => {
  it('records an expense locally and queues it for sync', async () => {
    const { phone, cash, food } = await setup();
    await phone.ledger.recordTransaction({
      kind: 'EXPENSE',
      accountId: cash,
      amount: '2500.50',
      occurredOn: '2026-12-10',
      description: 'Verdulería',
      categoryId: food,
    });

    const [tx] = await phone.ledger.listTransactions();
    expect(tx?.signedAmount().toString()).toBe('-2500.50 ARS');
    expect(tx?.toSnapshot().categoryId).toBe(food);
    expect(await phone.ledger.pendingChanges()).toBe(3);
  });

  it('uses the account currency and validates amounts', async () => {
    const { phone, cash } = await setup();
    const base = {
      kind: 'EXPENSE' as const,
      accountId: cash,
      occurredOn: '2026-12-10',
      description: '',
    };
    await expect(phone.ledger.recordTransaction({ ...base, amount: '1.234' })).rejects.toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
    await expect(phone.ledger.recordTransaction({ ...base, amount: '0' })).rejects.toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
    expect(await phone.ledger.pendingChanges()).toBe(2);
  });

  it('refuses movements on unknown or archived accounts', async () => {
    const { phone, cash } = await setup();
    const input = {
      kind: 'EXPENSE' as const,
      amount: '1',
      occurredOn: '2026-12-10',
      description: '',
    };
    await expect(
      phone.ledger.recordTransaction({
        ...input,
        accountId: '0193b9a0-0000-7000-8000-0000000000ff',
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'not_found' }));
    await phone.ledger.archiveAccount(cash);
    await expect(phone.ledger.recordTransaction({ ...input, accountId: cash })).rejects.toThrow(
      expect.objectContaining({ code: 'account_archived' }),
    );
  });

  it('edits, voids and deletes movements', async () => {
    const { phone, cash } = await setup();
    const id = await phone.ledger.recordTransaction({
      kind: 'EXPENSE',
      accountId: cash,
      amount: '100',
      occurredOn: '2026-12-01',
      description: 'Café',
    });
    await phone.ledger.updateTransaction(id, { amount: '120', description: '  Café  con leche ' });
    let [tx] = await phone.ledger.listTransactions();
    expect(tx?.toSnapshot()).toMatchObject({ description: 'Café con leche' });
    expect(tx?.amount.toDecimalString()).toBe('120.00');

    await phone.ledger.voidTransaction(id);
    [tx] = await phone.ledger.listTransactions();
    expect(tx?.isVoided).toBe(true);

    await phone.ledger.delete('transaction', id);
    expect(await phone.ledger.listTransactions()).toEqual([]);
  });

  it('filters by date range, newest first', async () => {
    const { phone, cash } = await setup();
    for (const day of ['2026-11-30', '2026-12-05', '2026-12-01']) {
      await phone.ledger.recordTransaction({
        kind: 'EXPENSE',
        accountId: cash,
        amount: '1',
        occurredOn: day,
        description: day,
      });
    }
    const december = await phone.ledger.listTransactions({ from: '2026-12-01', to: '2026-12-31' });
    expect(december.map((t) => t.toSnapshot().description)).toEqual(['2026-12-05', '2026-12-01']);
  });
});

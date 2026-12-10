import { ManualClock, UuidV7Generator } from '@pfp/adapters-memory';
import { Ledger } from '@pfp/application';
import { UserId } from '@pfp/domain';
import { describe, expect, it } from 'vitest';
import { migrate } from '../src/infrastructure/sqlite/schema.js';
import { SqliteLocalStore } from '../src/infrastructure/sqlite/sqlite-local-store.js';
import { createMemoryDriver } from './node-sql-driver.js';

const userId = UserId('0193b9a0-0000-7000-8000-00000000000a');

async function createStore() {
  const driver = await createMemoryDriver();
  await migrate(driver);
  await migrate(driver); // idempotent
  return new SqliteLocalStore(driver);
}

describe('SqliteLocalStore', () => {
  it('runs the ledger use cases on SQLite', async () => {
    const store = await createStore();
    const clock = new ManualClock();
    const ledger = new Ledger(store, new UuidV7Generator(clock), clock, userId);

    const cash = await ledger.openAccount({ name: 'Efectivo', type: 'CASH', currency: 'ARS' });
    await ledger.recordTransaction({
      kind: 'EXPENSE',
      accountId: cash,
      amount: '1500',
      occurredOn: '2026-12-10',
      description: 'Panadería',
    });

    const [tx] = await ledger.listTransactions();
    expect(tx?.amount.toString()).toBe('1500.00 ARS');
    expect(await ledger.pendingChanges()).toBe(2);
    const pending = await store.transaction((t) => t.pendingChanges(10));
    expect(pending.map((c) => c.entity)).toEqual(['account', 'transaction']);

    await store.transaction((t) => t.removeChanges([pending[0]?.opId ?? '']));
    expect(await ledger.pendingChanges()).toBe(1);
  });

  it('rolls back everything when the work fails', async () => {
    const store = await createStore();
    await expect(
      store.transaction(async (t) => {
        await t.setMeta('cursor', '10');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await store.transaction((t) => t.getMeta('cursor'))).toBeNull();
  });
});

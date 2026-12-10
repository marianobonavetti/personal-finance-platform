import { serializeHlc } from '@pfp/domain';
import { describe, expect, it } from 'vitest';
import { MAX_CLOCK_SKEW_MS } from '../src/index.js';
import { alice, bob, createWorld } from './helpers.js';

describe('offline sync', () => {
  it('delivers an expense recorded offline once the network is back', async () => {
    const world = createWorld();
    const phone = world.device();
    const laptop = world.device();

    phone.api.online = false;
    const cash = await phone.ledger.openAccount({
      name: 'Efectivo',
      type: 'CASH',
      currency: 'ARS',
    });
    await phone.ledger.recordTransaction({
      kind: 'EXPENSE',
      accountId: cash,
      amount: '3500',
      occurredOn: '2026-12-10',
      description: 'Taxi',
    });
    await expect(phone.engine.sync()).rejects.toThrow('Failed to fetch');
    expect(await phone.ledger.pendingChanges()).toBe(2);

    phone.api.online = true;
    const report = await phone.engine.sync();
    expect(report).toMatchObject({ pushed: 2, rejected: [] });
    expect(await phone.ledger.pendingChanges()).toBe(0);

    await laptop.engine.sync();
    const [tx] = await laptop.ledger.listTransactions();
    expect(tx?.toSnapshot()).toMatchObject({ description: 'Taxi' });
  });

  it('applies the same push twice only once', async () => {
    const world = createWorld();
    const phone = world.device();
    await phone.ledger.openAccount({ name: 'Efectivo', type: 'CASH', currency: 'ARS' });
    const changes = await phone.store.transaction((tx) => tx.pendingChanges(10));

    await world.applyPush.execute(alice, changes);
    const again = await world.applyPush.execute(alice, changes);
    expect(again.results.map((r) => r.status)).toEqual(['applied']);

    const pulled = await world.pullChanges.execute(alice, 0, 100);
    expect(pulled.records).toHaveLength(1);
  });

  it('converges when two devices edit different fields of the same movement offline', async () => {
    const world = createWorld();
    const phone = world.device();
    const laptop = world.device();
    const cash = await phone.ledger.openAccount({
      name: 'Efectivo',
      type: 'CASH',
      currency: 'ARS',
    });
    const food = await phone.ledger.createCategory({ name: 'Comida', kind: 'EXPENSE' });
    const id = await phone.ledger.recordTransaction({
      kind: 'EXPENSE',
      accountId: cash,
      amount: '100',
      occurredOn: '2026-12-10',
      description: 'Super',
    });
    await phone.engine.sync();
    await laptop.engine.sync();

    world.clock.advance(1000);
    await phone.ledger.updateTransaction(id, { amount: '150' });
    world.clock.advance(1000);
    await laptop.ledger.updateTransaction(id, { categoryId: food, description: 'Supermercado' });

    await laptop.engine.sync();
    await phone.engine.sync();
    await laptop.engine.sync();

    for (const device of [phone, laptop]) {
      const [tx] = await device.ledger.listTransactions();
      expect(tx?.toSnapshot()).toMatchObject({ description: 'Supermercado', categoryId: food });
      expect(tx?.amount.toDecimalString()).toBe('150.00');
    }
  });

  it('lets the latest write win when both devices edit the same field', async () => {
    const world = createWorld();
    const phone = world.device();
    const laptop = world.device();
    const cash = await phone.ledger.openAccount({
      name: 'Efectivo',
      type: 'CASH',
      currency: 'ARS',
    });
    await phone.engine.sync();
    await laptop.engine.sync();

    world.clock.advance(1000);
    const later = await laptop.ledger.recordTransaction({
      kind: 'EXPENSE',
      accountId: cash,
      amount: '1',
      occurredOn: '2026-12-10',
      description: 'x',
    });
    await laptop.engine.sync();
    await phone.engine.sync();
    world.clock.advance(1000);
    await laptop.ledger.updateTransaction(later, { description: 'older' });
    world.clock.advance(1000);
    await phone.ledger.updateTransaction(later, { description: 'newer' });

    await phone.engine.sync();
    await laptop.engine.sync();
    const [tx] = await laptop.ledger.listTransactions();
    expect(tx?.toSnapshot().description).toBe('newer');
  });

  it('pages through large pulls', async () => {
    const world = createWorld();
    const phone = world.device();
    for (let i = 0; i < 5; i++) {
      await phone.ledger.createCategory({ name: `Cat ${i}`, kind: 'EXPENSE' });
    }
    await phone.engine.sync();
    const tablet = world.device();
    const report = await tablet.engine.sync();
    expect(report.pulled).toBe(5);
    expect(await tablet.ledger.listCategories()).toHaveLength(5);
  });

  it('keeps users apart', async () => {
    const world = createWorld();
    const alicePhone = world.device(alice);
    const bobPhone = world.device(bob);
    await alicePhone.ledger.openAccount({ name: 'Secreta', type: 'CASH', currency: 'ARS' });
    await alicePhone.engine.sync();
    await bobPhone.engine.sync();
    expect(await bobPhone.ledger.listAccounts()).toEqual([]);
    expect(await world.pullChanges.execute(bob, 0, 100)).toMatchObject({ records: [] });
  });
});

describe('ApplyPush validation', () => {
  const hlc = (wallTime: number) => serializeHlc({ wallTime, counter: 0, nodeId: 'phone' });
  const accountId = '0193b9a0-0000-7000-8000-0000000000a1';
  const opId = '0193b9a0-0000-7000-8000-0000000000f1';

  it('rejects changes that break domain rules', async () => {
    const world = createWorld();
    const { results } = await world.applyPush.execute(alice, [
      { opId, entity: 'account', id: accountId, fields: { name: '' }, hlc: hlc(world.clock.now()) },
    ]);
    expect(results).toEqual([{ opId, status: 'rejected', code: 'invalid_field' }]);
  });

  it('rejects movements on accounts of another user', async () => {
    const world = createWorld();
    const now = world.clock.now();
    await world.applyPush.execute(bob, [
      {
        opId,
        entity: 'account',
        id: accountId,
        fields: { name: 'Bob', type: 'CASH', currency: 'ARS', deleted: false },
        hlc: hlc(now),
      },
    ]);
    const { results } = await world.applyPush.execute(alice, [
      {
        opId: '0193b9a0-0000-7000-8000-0000000000f2',
        entity: 'transaction',
        id: '0193b9a0-0000-7000-8000-0000000000f3',
        fields: {
          accountId,
          kind: 'EXPENSE',
          amountMinor: '100',
          currency: 'ARS',
          occurredOn: '2026-12-10',
          source: 'MANUAL',
        },
        hlc: hlc(now),
      },
      {
        opId: '0193b9a0-0000-7000-8000-0000000000f4',
        entity: 'account',
        id: accountId,
        fields: { name: 'Mine now', type: 'CASH', currency: 'ARS' },
        hlc: hlc(now + 1),
      },
    ]);
    expect(results.map((r) => r.code)).toEqual(['invalid_reference', 'id_conflict']);
  });

  it('rejects writes from a clock far in the future', async () => {
    const world = createWorld();
    const { results } = await world.applyPush.execute(alice, [
      {
        opId,
        entity: 'account',
        id: accountId,
        fields: { name: 'x', type: 'CASH', currency: 'ARS' },
        hlc: hlc(world.clock.now() + MAX_CLOCK_SKEW_MS + 1),
      },
    ]);
    expect(results[0]?.code).toBe('clock_skew');
  });
});

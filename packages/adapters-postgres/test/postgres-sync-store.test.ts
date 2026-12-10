import { ApplyPush, PullChanges, type SyncStore } from '@pfp/application';
import { UserId, serializeHlc } from '@pfp/domain';
import { createMigratedDatabase } from '@pfp/supabase/testing';
import { drizzle } from 'drizzle-orm/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import { PostgresSyncStore } from '../src/index.js';

const alice = UserId('0193b9a0-0000-7000-8000-00000000000a');
const bob = UserId('0193b9a0-0000-7000-8000-00000000000b');
const cash = '0193b9a0-0000-7000-8000-0000000000a1';
const food = '0193b9a0-0000-7000-8000-0000000000a2';
const coffee = '0193b9a0-0000-7000-8000-0000000000a3';

let counter = 0;
const opId = () => `0193b9a0-0000-7000-8000-${(++counter).toString(16).padStart(12, '0')}`;

describe('PostgresSyncStore', () => {
  const clock = { now: () => Date.UTC(2026, 11, 10, 12) };
  const hlc = (offset = 0) =>
    serializeHlc({ wallTime: clock.now() + offset, counter: 0, nodeId: 'phone' });
  let store: SyncStore;
  let push: ApplyPush;
  let pull: PullChanges;

  beforeEach(async () => {
    const pglite = await createMigratedDatabase();
    await pglite.query('insert into auth.users (id) values ($1), ($2)', [alice, bob]);
    store = new PostgresSyncStore(drizzle({ client: pglite }));
    push = new ApplyPush(store, clock);
    pull = new PullChanges(store);
  });

  async function seed() {
    return push.execute(alice, [
      {
        opId: opId(),
        entity: 'account',
        id: cash,
        fields: {
          name: 'Efectivo',
          type: 'CASH',
          currency: 'ARS',
          institution: null,
          archived: false,
          deleted: false,
        },
        hlc: hlc(),
      },
      {
        opId: opId(),
        entity: 'category',
        id: food,
        fields: { name: 'Comida', kind: 'EXPENSE', parentId: null, deleted: false },
        hlc: hlc(),
      },
      {
        opId: opId(),
        entity: 'transaction',
        id: coffee,
        fields: {
          accountId: cash,
          kind: 'EXPENSE',
          amountMinor: '250000',
          currency: 'ARS',
          occurredOn: '2026-12-10',
          description: 'Café',
          categoryId: food,
          source: 'MANUAL',
          voided: false,
          deleted: false,
        },
        hlc: hlc(),
      },
    ]);
  }

  it('stores pushed records and returns them on pull with their versions', async () => {
    const { results } = await seed();
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'applied']);

    const page = await pull.execute(alice, 0, 100);
    expect(page.hasMore).toBe(false);
    expect(page.records.map((r) => r.entity)).toEqual(['account', 'category', 'transaction']);
    const tx = page.records[2];
    expect(tx?.fields).toMatchObject({ amountMinor: '250000', occurredOn: '2026-12-10' });
    expect(tx?.versions['amountMinor']).toBe(hlc());
  });

  it('merges updates per field and moves the record past the cursor', async () => {
    await seed();
    const { cursor } = await pull.execute(alice, 0, 100);

    await push.execute(alice, [
      {
        opId: opId(),
        entity: 'transaction',
        id: coffee,
        fields: { description: 'Cortado' },
        hlc: hlc(10),
      },
      {
        opId: opId(),
        entity: 'transaction',
        id: coffee,
        fields: { description: 'Viejo' },
        hlc: hlc(5),
      },
    ]);

    const next = await pull.execute(alice, cursor, 100);
    expect(next.records).toHaveLength(1);
    expect(next.records[0]?.fields).toMatchObject({
      description: 'Cortado',
      amountMinor: '250000',
    });
  });

  it('pages with a cursor', async () => {
    await seed();
    const first = await pull.execute(alice, 0, 2);
    const second = await pull.execute(alice, first.cursor, 2);
    expect(first).toMatchObject({ hasMore: true });
    expect(first.records).toHaveLength(2);
    expect(second).toMatchObject({ hasMore: false });
    expect(second.records.map((r) => r.id)).toEqual([coffee]);
  });

  it('isolates users and rejects cross-tenant writes without aborting the push', async () => {
    await seed();
    expect((await pull.execute(bob, 0, 100)).records).toEqual([]);

    const { results } = await push.execute(bob, [
      {
        opId: opId(),
        entity: 'account',
        id: cash,
        fields: { name: 'Mía', type: 'CASH', currency: 'ARS' },
        hlc: hlc(100),
      },
      {
        opId: opId(),
        entity: 'transaction',
        id: '0193b9a0-0000-7000-8000-0000000000b9',
        fields: {
          accountId: cash,
          kind: 'EXPENSE',
          amountMinor: '1',
          currency: 'ARS',
          occurredOn: '2026-12-10',
          source: 'MANUAL',
        },
        hlc: hlc(100),
      },
      {
        opId: opId(),
        entity: 'category',
        id: '0193b9a0-0000-7000-8000-0000000000ba',
        fields: { name: 'Bob', kind: 'EXPENSE' },
        hlc: hlc(100),
      },
    ]);
    expect(results.map((r) => r.code ?? r.status)).toEqual([
      'id_conflict',
      'invalid_reference',
      'applied',
    ]);

    const aliceAccount = (await pull.execute(alice, 0, 100)).records.find((r) => r.id === cash);
    expect(aliceAccount?.fields['name']).toBe('Efectivo');
  });

  it('stores tombstones', async () => {
    await seed();
    await push.execute(alice, [
      { opId: opId(), entity: 'transaction', id: coffee, fields: { deleted: true }, hlc: hlc(1) },
    ]);
    const records = (await pull.execute(alice, 0, 100)).records;
    expect(records.find((r) => r.id === coffee)?.fields['deleted']).toBe(true);
  });
});

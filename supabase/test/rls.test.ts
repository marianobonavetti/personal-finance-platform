import type { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import { asUser, createMigratedDatabase } from './database.js';

const alice = '0193b9a0-0000-7000-8000-00000000000a';
const bob = '0193b9a0-0000-7000-8000-00000000000b';
const aliceCash = '0193b9a0-0000-7000-8000-0000000000a1';
const bobBank = '0193b9a0-0000-7000-8000-0000000000b1';

async function openAccount(db: PGlite, owner: string, id: string, name: string) {
  await asUser(db, owner, (tx) =>
    tx.query(`insert into accounts (id, name, type, currency) values ($1, $2, 'CASH', 'ARS')`, [
      id,
      name,
    ]),
  );
}

describe('row level security', () => {
  let db: PGlite;

  beforeEach(async () => {
    db = await createMigratedDatabase();
    await db.query('insert into auth.users (id) values ($1), ($2)', [alice, bob]);
    await openAccount(db, alice, aliceCash, 'Efectivo');
    await openAccount(db, bob, bobBank, 'Banco');
  });

  it('fills user_id from the JWT and only returns the caller rows', async () => {
    const rows = await asUser(db, alice, (tx) =>
      tx.query<{ id: string; user_id: string }>('select id, user_id from accounts'),
    );
    expect(rows.rows).toEqual([{ id: aliceCash, user_id: alice }]);
  });

  it('does not let a user insert rows on behalf of someone else', async () => {
    await expect(
      asUser(db, alice, (tx) =>
        tx.query(
          `insert into accounts (id, user_id, name, type, currency)
           values ('0193b9a0-0000-7000-8000-0000000000a2', $1, 'Robada', 'CASH', 'ARS')`,
          [bob],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('silently ignores updates on other users rows', async () => {
    await asUser(db, alice, async (tx) => {
      const updated = await tx.query(`update accounts set name = 'x' where id = $1`, [bobBank]);
      expect(updated.affectedRows).toBe(0);
    });
    const bobRows = await asUser(db, bob, (tx) =>
      tx.query<{ name: string }>('select name from accounts'),
    );
    expect(bobRows.rows).toEqual([{ name: 'Banco' }]);
  });

  it('rejects a transaction that points at another user account', async () => {
    await expect(
      asUser(db, alice, (tx) =>
        tx.query(
          `insert into transactions (id, account_id, kind, amount_minor, currency, occurred_on)
           values ('0193b9a0-0000-7000-8000-0000000000a9', $1, 'EXPENSE', 100, 'ARS', '2026-12-10')`,
          [bobBank],
        ),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it('gives anonymous callers no access at all', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon');
        return tx.query('select * from accounts');
      }),
    ).rejects.toThrow(/permission denied/);
  });

  it('enforces domain invariants as constraints', async () => {
    await expect(
      asUser(db, alice, (tx) =>
        tx.query(
          `insert into transactions (id, account_id, kind, amount_minor, currency, occurred_on)
           values ('0193b9a0-0000-7000-8000-0000000000a8', $1, 'EXPENSE', 0, 'ARS', '2026-12-10')`,
          [aliceCash],
        ),
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('sync columns', () => {
  it('moves a row to a new sync position on every update', async () => {
    const db = await createMigratedDatabase();
    await db.query('insert into auth.users (id) values ($1)', [alice]);
    await openAccount(db, alice, aliceCash, 'Efectivo');

    const seqOf = async () =>
      (
        await asUser(db, alice, (tx) =>
          tx.query<{ sync_seq: string }>('select sync_seq from accounts where id = $1', [
            aliceCash,
          ]),
        )
      ).rows[0]?.sync_seq;

    const before = Number(await seqOf());
    await asUser(db, alice, (tx) =>
      tx.query(`update accounts set name = 'Billetera' where id = $1`, [aliceCash]),
    );
    expect(Number(await seqOf())).toBeGreaterThan(before);
  });

  it('does not allow physical deletes from the app role', async () => {
    const db = await createMigratedDatabase();
    await db.query('insert into auth.users (id) values ($1)', [alice]);
    await openAccount(db, alice, aliceCash, 'Efectivo');
    await expect(
      asUser(db, alice, (tx) => tx.query('delete from accounts where id = $1', [aliceCash])),
    ).rejects.toThrow(/permission denied/);
  });
});

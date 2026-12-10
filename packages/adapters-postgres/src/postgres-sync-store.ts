import {
  IdConflictError,
  ReferenceNotFoundError,
  type SyncStore,
  type SyncUnitOfWork,
  type SyncedRecord,
} from '@pfp/application';
import type { FieldValue, Fields, LwwRecord, SyncedEntity, UserId } from '@pfp/domain';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { accounts, categories, transactions } from './schema.js';

// Any Drizzle Postgres database: postgres-js in production, PGlite in tests.
type Database = PgDatabase<PgQueryResultHKT>;
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

type Row = Record<string, unknown> & {
  id: string;
  fieldVersions: Record<string, string>;
  syncSeq: number;
};

interface EntityMapping {
  readonly table: typeof accounts | typeof categories | typeof transactions;
  /** Synced field name -> Drizzle column key. */
  readonly columns: Readonly<Record<string, string>>;
}

const MAPPINGS: Record<SyncedEntity, EntityMapping> = {
  account: {
    table: accounts,
    columns: {
      name: 'name',
      type: 'type',
      currency: 'currency',
      institution: 'institution',
      archived: 'archived',
      deleted: 'deleted',
    },
  },
  category: {
    table: categories,
    columns: { name: 'name', kind: 'kind', parentId: 'parentId', deleted: 'deleted' },
  },
  transaction: {
    table: transactions,
    columns: {
      accountId: 'accountId',
      kind: 'kind',
      amountMinor: 'amountMinor',
      currency: 'currency',
      occurredOn: 'occurredOn',
      description: 'description',
      categoryId: 'categoryId',
      source: 'source',
      voided: 'voided',
      deleted: 'deleted',
    },
  },
};

// Postgres SQLSTATE codes.
const FOREIGN_KEY_VIOLATION = '23503';
const UNIQUE_VIOLATION = '23505';
const INSUFFICIENT_PRIVILEGE = '42501';

/**
 * SyncStore on Supabase Postgres. Every unit of work runs in one transaction as
 * the `authenticated` role with the caller's JWT claims, so RLS policies apply to
 * the BFF too, and takes a per-user advisory lock so that change positions are
 * assigned in commit order.
 */
export class PostgresSyncStore implements SyncStore {
  constructor(private readonly db: Database) {}

  withUser<T>(userId: UserId, work: (uow: SyncUnitOfWork) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: userId, role: 'authenticated' });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
      return work(new PostgresUnitOfWork(tx, userId));
    });
  }
}

class PostgresUnitOfWork implements SyncUnitOfWork {
  constructor(
    private readonly tx: Tx,
    private readonly userId: UserId,
  ) {}

  async load(entity: SyncedEntity, id: string): Promise<LwwRecord | null> {
    const { table } = MAPPINGS[entity];
    const [row] = await this.tx
      .select()
      .from(table)
      .where(and(eq(table.id, id), eq(table.userId, this.userId)))
      .limit(1);
    return row ? toRecord(entity, row) : null;
  }

  async save(entity: SyncedEntity, id: string, record: LwwRecord, isNew: boolean): Promise<void> {
    const { table } = MAPPINGS[entity];
    const values = { ...toColumns(entity, record.fields), fieldVersions: record.versions };
    try {
      // Savepoint: a failed row must not abort the rest of the push.
      await this.tx.transaction(async (savepoint) => {
        if (isNew) {
          await savepoint.insert(table).values({ ...values, id, userId: this.userId } as never);
          return;
        }
        const updated = await savepoint
          .update(table)
          .set(values)
          .where(and(eq(table.id, id), eq(table.userId, this.userId)))
          .returning({ id: table.id });
        if (updated.length === 0) {
          throw new IdConflictError(`${entity} ${id} is not writable`);
        }
      });
    } catch (error) {
      throw translateError(error, entity, id);
    }
  }

  async changesSince(cursor: number, limit: number) {
    const pages = await Promise.all(
      (Object.keys(MAPPINGS) as SyncedEntity[]).map(async (entity) => {
        const { table } = MAPPINGS[entity];
        const rows = await this.tx
          .select()
          .from(table)
          .where(and(eq(table.userId, this.userId), gt(table.syncSeq, cursor)))
          .orderBy(asc(table.syncSeq))
          .limit(limit + 1);
        return rows.map((row) => ({ entity, row: row }));
      }),
    );
    const all = pages.flat().sort((a, b) => a.row.syncSeq - b.row.syncSeq);
    const page = all.slice(0, limit);
    const records: SyncedRecord[] = page.map(({ entity, row }) => ({
      entity,
      id: row.id,
      ...toRecord(entity, row),
    }));
    return {
      records,
      cursor: page.at(-1)?.row.syncSeq ?? cursor,
      hasMore: all.length > limit,
    };
  }
}

function toRecord(entity: SyncedEntity, row: Row): LwwRecord {
  const fields: Record<string, FieldValue> = {};
  for (const [field, column] of Object.entries(MAPPINGS[entity].columns)) {
    fields[field] = toFieldValue(row[column]);
  }
  return { fields, versions: row.fieldVersions };
}

function toColumns(entity: SyncedEntity, fields: Fields): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [field, column] of Object.entries(MAPPINGS[entity].columns)) {
    if (!Object.hasOwn(fields, field)) continue;
    const value = fields[field];
    values[column] = field === 'amountMinor' && typeof value === 'string' ? BigInt(value) : value;
  }
  return values;
}

function toFieldValue(value: unknown): FieldValue {
  if (typeof value === 'bigint') return value.toString();
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  throw new TypeError(`Unsupported column value of type ${typeof value}`);
}

function translateError(error: unknown, entity: SyncedEntity, id: string): unknown {
  if (error instanceof IdConflictError) return error;
  switch (sqlState(error)) {
    case FOREIGN_KEY_VIOLATION:
      return new ReferenceNotFoundError(`${entity} ${id} references a missing record`, {
        cause: error,
      });
    case UNIQUE_VIOLATION:
    case INSUFFICIENT_PRIVILEGE:
      return new IdConflictError(`${entity} ${id} already exists`, { cause: error });
    default:
      return error;
  }
}

/** Drizzle wraps driver errors; the SQLSTATE lives on the error or its cause. */
function sqlState(error: unknown): string | undefined {
  for (let current = error; current instanceof Error; current = current.cause) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
  }
  return undefined;
}

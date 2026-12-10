import type { LocalRecordEntry, LocalStore, LocalUnitOfWork } from '@pfp/application';
import {
  isSyncedEntity,
  type Change,
  type Fields,
  type LwwRecord,
  type SyncedEntity,
} from '@pfp/domain';
import type { SqlDriver, SqlRow } from './sql-driver.js';

/**
 * LocalStore on SQLite. Transactions are queued so only one runs at a time over
 * the single connection, and roll back if the work throws.
 */
export class SqliteLocalStore implements LocalStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly driver: SqlDriver) {}

  transaction<T>(work: (tx: LocalUnitOfWork) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      await this.driver.run('begin immediate');
      try {
        const result = await work(new SqliteUnitOfWork(this.driver));
        await this.driver.run('commit');
        return result;
      } catch (error) {
        await this.driver.run('rollback');
        throw error;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

class SqliteUnitOfWork implements LocalUnitOfWork {
  constructor(private readonly db: SqlDriver) {}

  async getRecord(entity: SyncedEntity, id: string): Promise<LwwRecord | null> {
    const [row] = await this.db.all(
      'select fields, versions from records where entity = ? and id = ?',
      [entity, id],
    );
    return row ? toRecord(row) : null;
  }

  async putRecord(entity: SyncedEntity, id: string, record: LwwRecord): Promise<void> {
    await this.db.run(
      `insert into records (entity, id, fields, versions) values (?, ?, ?, ?)
       on conflict (entity, id) do update set fields = excluded.fields, versions = excluded.versions`,
      [entity, id, JSON.stringify(record.fields), JSON.stringify(record.versions)],
    );
  }

  async listRecords(entity: SyncedEntity): Promise<LocalRecordEntry[]> {
    const rows = await this.db.all('select id, fields, versions from records where entity = ?', [
      entity,
    ]);
    return rows.map((row) => ({ id: String(row['id']), record: toRecord(row) }));
  }

  async enqueue(change: Change): Promise<void> {
    await this.db.run(
      'insert into outbox (op_id, entity, id, fields, hlc) values (?, ?, ?, ?, ?)',
      [change.opId, change.entity, change.id, JSON.stringify(change.fields), change.hlc],
    );
  }

  async pendingChanges(limit: number): Promise<Change[]> {
    const rows = await this.db.all(
      'select op_id, entity, id, fields, hlc from outbox order by seq limit ?',
      [limit],
    );
    return rows.map((row) => {
      const entity = String(row['entity']);
      if (!isSyncedEntity(entity)) throw new Error(`Corrupted outbox entry: ${entity}`);
      return {
        opId: String(row['op_id']),
        entity,
        id: String(row['id']),
        fields: JSON.parse(String(row['fields'])) as Fields,
        hlc: String(row['hlc']),
      };
    });
  }

  async removeChanges(opIds: readonly string[]): Promise<void> {
    if (opIds.length === 0) return;
    await this.db.run(
      `delete from outbox where op_id in (${opIds.map(() => '?').join(', ')})`,
      opIds,
    );
  }

  async countPending(): Promise<number> {
    const [row] = await this.db.all('select count(*) as pending from outbox');
    return Number(row?.['pending'] ?? 0);
  }

  async getMeta(key: string): Promise<string | null> {
    const [row] = await this.db.all('select value from meta where key = ?', [key]);
    return row ? String(row['value']) : null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.db.run(
      'insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value',
      [key, value],
    );
  }
}

function toRecord(row: SqlRow): LwwRecord {
  return {
    fields: JSON.parse(String(row['fields'])) as Fields,
    versions: JSON.parse(String(row['versions'])) as Record<string, string>,
  };
}

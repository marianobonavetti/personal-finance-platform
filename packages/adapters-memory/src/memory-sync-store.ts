import type { LwwRecord, SyncedEntity, UserId } from '@pfp/domain';
import {
  IdConflictError,
  ReferenceNotFoundError,
  type SyncStore,
  type SyncUnitOfWork,
  type SyncedRecord,
} from '@pfp/application';

interface StoredRow {
  readonly owner: UserId;
  readonly entity: SyncedEntity;
  readonly id: string;
  readonly record: LwwRecord;
  readonly seq: number;
}

/**
 * In-memory SyncStore with the same guarantees as the Postgres adapter: per-user
 * isolation, serialized units of work, atomic commit and reference checks.
 */
export class MemorySyncStore implements SyncStore {
  private rows = new Map<string, StoredRow>();
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();

  withUser<T>(userId: UserId, work: (uow: SyncUnitOfWork) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const draft = new Map(this.rows);
      const uow = new MemoryUnitOfWork(draft, userId, () => ++this.seq);
      const result = await work(uow);
      this.rows = draft;
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

class MemoryUnitOfWork implements SyncUnitOfWork {
  constructor(
    private readonly rows: Map<string, StoredRow>,
    private readonly owner: UserId,
    private readonly nextSeq: () => number,
  ) {}

  load(entity: SyncedEntity, id: string): Promise<LwwRecord | null> {
    const row = this.rows.get(key(entity, id));
    return Promise.resolve(row && row.owner === this.owner ? row.record : null);
  }

  save(entity: SyncedEntity, id: string, record: LwwRecord, isNew: boolean): Promise<void> {
    const existing = this.rows.get(key(entity, id));
    if (existing && (isNew || existing.owner !== this.owner)) {
      return Promise.reject(new IdConflictError(`${entity} ${id} already exists`));
    }
    const missing = this.missingReference(entity, record);
    if (missing) {
      return Promise.reject(new ReferenceNotFoundError(`${missing} does not exist`));
    }
    this.rows.set(key(entity, id), { owner: this.owner, entity, id, record, seq: this.nextSeq() });
    return Promise.resolve();
  }

  changesSince(cursor: number, limit: number) {
    const mine = [...this.rows.values()]
      .filter((row) => row.owner === this.owner && row.seq > cursor)
      .sort((a, b) => a.seq - b.seq);
    const page = mine.slice(0, limit);
    const records: SyncedRecord[] = page.map((row) => ({
      entity: row.entity,
      id: row.id,
      ...row.record,
    }));
    return Promise.resolve({
      records,
      cursor: page.at(-1)?.seq ?? cursor,
      hasMore: mine.length > limit,
    });
  }

  private missingReference(entity: SyncedEntity, record: LwwRecord): string | null {
    const refs: [SyncedEntity, unknown][] =
      entity === 'transaction'
        ? [
            ['account', record.fields['accountId']],
            ['category', record.fields['categoryId']],
          ]
        : entity === 'category'
          ? [['category', record.fields['parentId']]]
          : [];
    for (const [target, id] of refs) {
      if (typeof id !== 'string') continue;
      const row = this.rows.get(key(target, id));
      if (!row || row.owner !== this.owner) return `${target} ${id}`;
    }
    return null;
  }
}

function key(entity: SyncedEntity, id: string): string {
  return `${entity}:${id}`;
}

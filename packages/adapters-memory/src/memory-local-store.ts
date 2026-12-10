import type { Change, LwwRecord, SyncedEntity } from '@pfp/domain';
import type { LocalRecordEntry, LocalStore, LocalUnitOfWork } from '@pfp/application';

interface State {
  records: Map<string, LocalRecordEntry & { entity: SyncedEntity }>;
  outbox: Change[];
  meta: Map<string, string>;
}

/** In-memory device store. Transactions are serialized and roll back on error. */
export class MemoryLocalStore implements LocalStore {
  private state: State = { records: new Map(), outbox: [], meta: new Map() };
  private queue: Promise<unknown> = Promise.resolve();

  transaction<T>(work: (tx: LocalUnitOfWork) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const draft: State = {
        records: new Map(this.state.records),
        outbox: [...this.state.outbox],
        meta: new Map(this.state.meta),
      };
      const result = await work(new MemoryLocalUnitOfWork(draft));
      this.state = draft;
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

class MemoryLocalUnitOfWork implements LocalUnitOfWork {
  constructor(private readonly state: State) {}

  getRecord(entity: SyncedEntity, id: string): Promise<LwwRecord | null> {
    return Promise.resolve(this.state.records.get(`${entity}:${id}`)?.record ?? null);
  }

  putRecord(entity: SyncedEntity, id: string, record: LwwRecord): Promise<void> {
    this.state.records.set(`${entity}:${id}`, { entity, id, record });
    return Promise.resolve();
  }

  listRecords(entity: SyncedEntity): Promise<LocalRecordEntry[]> {
    return Promise.resolve(
      [...this.state.records.values()]
        .filter((entry) => entry.entity === entity)
        .map(({ id, record }) => ({ id, record })),
    );
  }

  enqueue(change: Change): Promise<void> {
    this.state.outbox.push(change);
    return Promise.resolve();
  }

  pendingChanges(limit: number): Promise<Change[]> {
    return Promise.resolve(this.state.outbox.slice(0, limit));
  }

  removeChanges(opIds: readonly string[]): Promise<void> {
    const remove = new Set(opIds);
    this.state.outbox = this.state.outbox.filter((change) => !remove.has(change.opId));
    return Promise.resolve();
  }

  countPending(): Promise<number> {
    return Promise.resolve(this.state.outbox.length);
  }

  getMeta(key: string): Promise<string | null> {
    return Promise.resolve(this.state.meta.get(key) ?? null);
  }

  setMeta(key: string, value: string): Promise<void> {
    this.state.meta.set(key, value);
    return Promise.resolve();
  }
}

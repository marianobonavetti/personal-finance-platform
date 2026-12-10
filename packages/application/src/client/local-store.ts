import type { Change, LwwRecord, SyncedEntity } from '@pfp/domain';

/**
 * The device's own database: replicated records, the outbox of changes not yet
 * acknowledged by the server, and small key/value metadata (cursor, clock).
 */
export interface LocalStore {
  /** Runs `work` atomically. Never await network calls inside it. */
  transaction<T>(work: (tx: LocalUnitOfWork) => Promise<T>): Promise<T>;
}

export interface LocalRecordEntry {
  readonly id: string;
  readonly record: LwwRecord;
}

export interface LocalUnitOfWork {
  getRecord(entity: SyncedEntity, id: string): Promise<LwwRecord | null>;
  putRecord(entity: SyncedEntity, id: string, record: LwwRecord): Promise<void>;
  listRecords(entity: SyncedEntity): Promise<LocalRecordEntry[]>;

  /** Appends a change to the outbox, preserving order. */
  enqueue(change: Change): Promise<void>;
  /** Oldest pending changes first. */
  pendingChanges(limit: number): Promise<Change[]>;
  removeChanges(opIds: readonly string[]): Promise<void>;
  countPending(): Promise<number>;

  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
}

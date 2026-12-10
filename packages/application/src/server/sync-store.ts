import type { LwwRecord, SyncedEntity, UserId } from '@pfp/domain';
import type { SyncedRecord } from '../shared/sync-types.js';

/**
 * Raised by a store when a record points at another record that does not exist
 * for the same user (e.g. a transaction on an unknown account).
 */
export class ReferenceNotFoundError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ReferenceNotFoundError';
  }
}

/** Raised when an id is already taken by a record the user cannot see. */
export class IdConflictError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'IdConflictError';
  }
}

/** Server-side persistence of synced records, always scoped to one user. */
export interface SyncStore {
  /**
   * Runs `work` atomically for `userId`. Implementations must serialize calls for
   * the same user so change positions are assigned in commit order.
   */
  withUser<T>(userId: UserId, work: (uow: SyncUnitOfWork) => Promise<T>): Promise<T>;
}

export interface SyncUnitOfWork {
  load(entity: SyncedEntity, id: string): Promise<LwwRecord | null>;
  /**
   * Inserts or replaces a record and gives it a new change position. A failed save
   * must leave the unit of work usable for the next record.
   */
  save(entity: SyncedEntity, id: string, record: LwwRecord, isNew: boolean): Promise<void>;
  /** Records changed after `cursor`, oldest first. */
  changesSince(
    cursor: number,
    limit: number,
  ): Promise<{ records: SyncedRecord[]; cursor: number; hasMore: boolean }>;
}

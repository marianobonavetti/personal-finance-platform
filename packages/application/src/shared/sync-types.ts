import type { LwwRecord, SyncedEntity } from '@pfp/domain';

/** A record as replicated by pull: current fields plus per-field versions. */
export interface SyncedRecord extends LwwRecord {
  readonly entity: SyncedEntity;
  readonly id: string;
}

export type ChangeStatus = 'applied' | 'rejected';

export interface ChangeResult {
  readonly opId: string;
  readonly status: ChangeStatus;
  /** Stable reason code when rejected, e.g. `invalid_amount`. */
  readonly code?: string | undefined;
}

export interface PushResult {
  readonly results: readonly ChangeResult[];
}

export interface PullResult {
  readonly records: readonly SyncedRecord[];
  /** Opaque position to pass on the next pull. */
  readonly cursor: number;
  readonly hasMore: boolean;
}

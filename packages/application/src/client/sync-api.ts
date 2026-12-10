import type { Change } from '@pfp/domain';
import type { PullResult, PushResult } from '../shared/sync-types.js';

/** The server as seen by the sync engine (the BFF over HTTP in production). */
export interface SyncApi {
  push(changes: readonly Change[]): Promise<PushResult>;
  pull(cursor: number, limit: number): Promise<PullResult>;
}

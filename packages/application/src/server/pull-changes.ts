import type { UserId } from '@pfp/domain';
import type { PullResult } from '../shared/sync-types.js';
import type { SyncStore } from './sync-store.js';

export const MAX_PULL_LIMIT = 1000;

/** Returns what changed for the user since the device's last cursor. */
export class PullChanges {
  constructor(private readonly store: SyncStore) {}

  async execute(userId: UserId, cursor: number, limit: number): Promise<PullResult> {
    const boundedLimit = Math.min(Math.max(1, Math.trunc(limit)), MAX_PULL_LIMIT);
    return this.store.withUser(userId, (uow) =>
      uow.changesSince(Math.max(0, cursor), boundedLimit),
    );
  }
}

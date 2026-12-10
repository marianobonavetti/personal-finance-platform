import type { Change, UserId } from '@pfp/domain';
import type { ApplyPush, PullChanges, PullResult, PushResult, SyncApi } from '@pfp/application';

/**
 * Connects a device's SyncEngine straight to the server use cases, skipping HTTP.
 * Used to test end-to-end sync scenarios (several devices, offline periods).
 */
export class InProcessSyncApi implements SyncApi {
  online = true;

  constructor(
    private readonly userId: UserId,
    private readonly applyPush: ApplyPush,
    private readonly pullChanges: PullChanges,
  ) {}

  push(changes: readonly Change[]): Promise<PushResult> {
    this.assertOnline();
    return this.applyPush.execute(this.userId, changes);
  }

  pull(cursor: number, limit: number): Promise<PullResult> {
    this.assertOnline();
    return this.pullChanges.execute(this.userId, cursor, limit);
  }

  private assertOnline(): void {
    if (!this.online) throw new TypeError('Failed to fetch');
  }
}

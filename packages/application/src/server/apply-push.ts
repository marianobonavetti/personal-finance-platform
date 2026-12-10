import {
  DomainError,
  assertKnownFields,
  assertValidRecord,
  isDeleted,
  mergeChange,
  parseHlc,
  type Change,
  type UserId,
} from '@pfp/domain';
import type { Clock } from '../shared/ports.js';
import type { ChangeResult, PushResult } from '../shared/sync-types.js';
import {
  IdConflictError,
  ReferenceNotFoundError,
  type SyncStore,
  type SyncUnitOfWork,
} from './sync-store.js';

/** How far ahead of the server a device clock may be before its writes are refused. */
export const MAX_CLOCK_SKEW_MS = 60 * 60 * 1000;

/**
 * Applies changes pushed by a device. Each change is merged field by field (last
 * writer wins by HLC) and the resulting record must satisfy the domain rules.
 * Re-sending the same change is harmless: older or equal versions are ignored.
 */
export class ApplyPush {
  constructor(
    private readonly store: SyncStore,
    private readonly clock: Clock,
  ) {}

  async execute(userId: UserId, changes: readonly Change[]): Promise<PushResult> {
    return this.store.withUser(userId, async (uow) => {
      const results: ChangeResult[] = [];
      for (const change of changes) {
        results.push(await this.applyOne(userId, change, uow));
      }
      return { results };
    });
  }

  private async applyOne(
    userId: UserId,
    change: Change,
    uow: SyncUnitOfWork,
  ): Promise<ChangeResult> {
    const applied: ChangeResult = { opId: change.opId, status: 'applied' };
    try {
      this.assertPlausibleClock(change.hlc);
      assertKnownFields(change.entity, change.fields);

      const current = await uow.load(change.entity, change.id);
      const { record, appliedFields } = mergeChange(
        current ?? { fields: {}, versions: {} },
        change.fields,
        change.hlc,
      );
      if (appliedFields.length === 0) return applied;
      // A record created and deleted before it ever reached the server.
      if (current === null && isDeleted(record.fields)) return applied;

      assertValidRecord(change.entity, change.id, userId, record.fields);
      await uow.save(change.entity, change.id, record, current === null);
      return applied;
    } catch (error) {
      return { opId: change.opId, status: 'rejected', code: rejectionCode(error) };
    }
  }

  private assertPlausibleClock(hlc: string): void {
    if (parseHlc(hlc).wallTime > this.clock.now() + MAX_CLOCK_SKEW_MS) {
      throw new DomainError('clock_skew', 'The device clock is too far in the future');
    }
  }
}

function rejectionCode(error: unknown): string {
  if (error instanceof DomainError) return error.code;
  if (error instanceof ReferenceNotFoundError) return 'invalid_reference';
  if (error instanceof IdConflictError) return 'id_conflict';
  throw error;
}

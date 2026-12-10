import { EMPTY_RECORD, compareHlc, mergeRecords, parseHlc } from '@pfp/domain';
import type { Clock, IdGenerator } from '../shared/ports.js';
import type { ChangeResult } from '../shared/sync-types.js';
import { DeviceClock } from './device-clock.js';
import type { LocalStore } from './local-store.js';
import type { SyncApi } from './sync-api.js';

const CURSOR_KEY = 'pull_cursor';

export interface SyncReport {
  readonly pushed: number;
  /** Changes the server refused; they are dropped from the outbox. */
  readonly rejected: readonly ChangeResult[];
  readonly pulled: number;
}

export interface SyncEngineOptions {
  readonly pushBatchSize?: number;
  readonly pullPageSize?: number;
}

/**
 * Brings the device and the server to the same state: first pushes the outbox,
 * then pulls everything changed since the last cursor and merges it field by field.
 * Network calls never run inside a local transaction. Safe to call repeatedly;
 * concurrent calls share the run in progress.
 */
export class SyncEngine {
  private running: Promise<SyncReport> | null = null;
  private readonly deviceClock: DeviceClock;
  private readonly pushBatchSize: number;
  private readonly pullPageSize: number;

  constructor(
    private readonly store: LocalStore,
    private readonly api: SyncApi,
    clock: Clock,
    ids: IdGenerator,
    options: SyncEngineOptions = {},
  ) {
    this.deviceClock = new DeviceClock(clock, ids);
    this.pushBatchSize = options.pushBatchSize ?? 200;
    this.pullPageSize = options.pullPageSize ?? 500;
  }

  sync(): Promise<SyncReport> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<SyncReport> {
    const { pushed, rejected } = await this.push();
    const pulled = await this.pull();
    return { pushed, rejected, pulled };
  }

  private async push(): Promise<{ pushed: number; rejected: ChangeResult[] }> {
    let pushed = 0;
    const rejected: ChangeResult[] = [];
    for (;;) {
      const batch = await this.store.transaction((tx) => tx.pendingChanges(this.pushBatchSize));
      if (batch.length === 0) break;

      const { results } = await this.api.push(batch);
      const acknowledged = results.map((result) => result.opId);
      if (acknowledged.length === 0) break;
      await this.store.transaction((tx) => tx.removeChanges(acknowledged));

      pushed += results.filter((result) => result.status === 'applied').length;
      rejected.push(...results.filter((result) => result.status === 'rejected'));
      if (batch.length < this.pushBatchSize) break;
    }
    return { pushed, rejected };
  }

  private async pull(): Promise<number> {
    let pulled = 0;
    for (;;) {
      const cursor = Number((await this.store.transaction((tx) => tx.getMeta(CURSOR_KEY))) ?? '0');
      const page = await this.api.pull(cursor, this.pullPageSize);

      await this.store.transaction(async (tx) => {
        let newest: string | null = null;
        for (const incoming of page.records) {
          const local = (await tx.getRecord(incoming.entity, incoming.id)) ?? EMPTY_RECORD;
          const { record, appliedFields } = mergeRecords(local, incoming);
          if (appliedFields.length > 0) {
            await tx.putRecord(incoming.entity, incoming.id, record);
          }
          for (const version of Object.values(incoming.versions)) {
            if (newest === null || compareHlc(parseHlc(version), parseHlc(newest)) > 0) {
              newest = version;
            }
          }
        }
        if (newest !== null) await this.deviceClock.observe(tx, newest);
        await tx.setMeta(CURSOR_KEY, String(page.cursor));
      });

      pulled += page.records.length;
      if (!page.hasMore) break;
    }
    return pulled;
  }
}

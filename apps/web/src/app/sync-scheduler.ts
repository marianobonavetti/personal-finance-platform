import type { ChangeResult, SyncEngine } from '@pfp/application';
import { SessionExpiredError } from '../infrastructure/http/bff-client.js';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncState {
  readonly status: SyncStatus;
  readonly lastSyncedAt: number | null;
  readonly rejected: readonly ChangeResult[];
}

export interface SyncSchedulerOptions {
  /** Wait after a local write before syncing, to batch quick edits. */
  readonly debounceMs?: number;
  /** Periodic sync while the app is open. */
  readonly intervalMs?: number;
  readonly isOnline?: () => boolean;
  readonly onSessionExpired?: () => void;
}

/**
 * Decides when to run the sync engine: shortly after local writes, periodically,
 * and when the device comes back online. Failures are expected (no signal) and
 * only change the reported status; the outbox keeps the data safe.
 */
export class SyncScheduler {
  private state: SyncState = { status: 'idle', lastSyncedAt: null, rejected: [] };
  private readonly listeners = new Set<(state: SyncState) => void>();
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private interval: ReturnType<typeof setInterval> | undefined;
  private readonly debounceMs: number;
  private readonly intervalMs: number;
  private readonly isOnline: () => boolean;

  constructor(
    private readonly engine: SyncEngine,
    private readonly options: SyncSchedulerOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? 1500;
    this.intervalMs = options.intervalMs ?? 60_000;
    this.isOnline = options.isOnline ?? (() => navigator.onLine);
  }

  get current(): SyncState {
    return this.state;
  }

  subscribe(listener: (state: SyncState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    this.interval = setInterval(() => void this.syncNow(), this.intervalMs);
    void this.syncNow();
  }

  stop(): void {
    clearTimeout(this.debounce);
    clearInterval(this.interval);
  }

  /** Call after a local write. */
  requestSoon(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.syncNow(), this.debounceMs);
  }

  async syncNow(): Promise<void> {
    if (!this.isOnline()) {
      this.update({ status: 'offline' });
      return;
    }
    this.update({ status: 'syncing' });
    try {
      const report = await this.engine.sync();
      this.update({
        status: 'idle',
        lastSyncedAt: Date.now(),
        rejected: [...this.state.rejected, ...report.rejected],
      });
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        this.update({ status: 'error' });
        this.options.onSessionExpired?.();
        return;
      }
      this.update({ status: error instanceof TypeError ? 'offline' : 'error' });
    }
  }

  dismissRejected(): void {
    this.update({ rejected: [] });
  }

  private update(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }
}

import { HybridLogicalClock, parseHlc, serializeHlc } from '@pfp/domain';
import type { Clock, IdGenerator } from '../shared/ports.js';
import type { LocalUnitOfWork } from './local-store.js';

const NODE_ID_KEY = 'node_id';
const LAST_HLC_KEY = 'last_hlc';

/**
 * The device's hybrid logical clock, persisted in the local store so timestamps
 * keep increasing across app restarts.
 */
export class DeviceClock {
  constructor(
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  /** Timestamp for a local write. */
  async tick(tx: LocalUnitOfWork): Promise<string> {
    const hlc = await this.load(tx);
    return this.save(tx, serializeHlc(hlc.tick()));
  }

  /** Moves the clock past a timestamp seen from another device. */
  async observe(tx: LocalUnitOfWork, remote: string): Promise<void> {
    const hlc = await this.load(tx);
    await this.save(tx, serializeHlc(hlc.receive(parseHlc(remote))));
  }

  private async load(tx: LocalUnitOfWork): Promise<HybridLogicalClock> {
    let nodeId = await tx.getMeta(NODE_ID_KEY);
    if (nodeId === null) {
      // The random tail of a UUIDv7: 12 lowercase hex characters.
      nodeId = this.ids.newId().replaceAll('-', '').slice(-12);
      await tx.setMeta(NODE_ID_KEY, nodeId);
    }
    const last = await tx.getMeta(LAST_HLC_KEY);
    return new HybridLogicalClock(
      nodeId,
      () => this.clock.now(),
      last === null ? undefined : { ...parseHlc(last), nodeId },
    );
  }

  private async save(tx: LocalUnitOfWork, hlc: string): Promise<string> {
    await tx.setMeta(LAST_HLC_KEY, hlc);
    return hlc;
  }
}

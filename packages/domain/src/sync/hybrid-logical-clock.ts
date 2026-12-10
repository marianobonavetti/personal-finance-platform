import { DomainError } from '../shared/domain-error.js';

/**
 * Hybrid Logical Clock timestamp.
 * Orders events across devices even when phone clocks drift, and serializes to a
 * string that sorts lexicographically in the same order as `compare`.
 */
export interface HlcTimestamp {
  readonly wallTime: number;
  readonly counter: number;
  readonly nodeId: string;
}

const WALL_TIME_DIGITS = 15;
const COUNTER_DIGITS = 5;
const MAX_COUNTER = 10 ** COUNTER_DIGITS - 1;
const NODE_ID_PATTERN = /^[a-z0-9]{1,16}$/;

export function compareHlc(a: HlcTimestamp, b: HlcTimestamp): number {
  if (a.wallTime !== b.wallTime) return a.wallTime < b.wallTime ? -1 : 1;
  if (a.counter !== b.counter) return a.counter < b.counter ? -1 : 1;
  if (a.nodeId === b.nodeId) return 0;
  return a.nodeId < b.nodeId ? -1 : 1;
}

export function serializeHlc(ts: HlcTimestamp): string {
  return [
    ts.wallTime.toString().padStart(WALL_TIME_DIGITS, '0'),
    ts.counter.toString().padStart(COUNTER_DIGITS, '0'),
    ts.nodeId,
  ].join('-');
}

export function parseHlc(value: string): HlcTimestamp {
  const [, wallTime, counter, nodeId] = /^(\d{15})-(\d{5})-([a-z0-9]{1,16})$/.exec(value) ?? [];
  if (wallTime === undefined || counter === undefined || nodeId === undefined) {
    throw new DomainError('invalid_hlc', `"${value}" is not a valid HLC timestamp`);
  }
  return { wallTime: Number(wallTime), counter: Number(counter), nodeId };
}

/**
 * Stateful clock owned by one device (node).
 * `now` reads the physical clock through the injected function so it can be tested.
 */
export class HybridLogicalClock {
  private last: HlcTimestamp;

  constructor(
    private readonly nodeId: string,
    private readonly physicalNow: () => number,
    last?: HlcTimestamp,
  ) {
    if (!NODE_ID_PATTERN.test(nodeId)) {
      throw new DomainError('invalid_node_id', 'Node id must be 1-16 lowercase alphanumerics');
    }
    this.last = last ?? { wallTime: 0, counter: 0, nodeId };
  }

  /** Timestamp for a local event. */
  tick(): HlcTimestamp {
    const physical = this.physicalNow();
    const wallTime = Math.max(physical, this.last.wallTime);
    const counter = wallTime === this.last.wallTime ? this.last.counter + 1 : 0;
    return this.advance(wallTime, counter);
  }

  /** Merges a timestamp received from another node so later local events sort after it. */
  receive(remote: HlcTimestamp): HlcTimestamp {
    const physical = this.physicalNow();
    const wallTime = Math.max(physical, this.last.wallTime, remote.wallTime);
    let counter = 0;
    if (wallTime === this.last.wallTime && wallTime === remote.wallTime) {
      counter = Math.max(this.last.counter, remote.counter) + 1;
    } else if (wallTime === this.last.wallTime) {
      counter = this.last.counter + 1;
    } else if (wallTime === remote.wallTime) {
      counter = remote.counter + 1;
    }
    return this.advance(wallTime, counter);
  }

  private advance(wallTime: number, counter: number): HlcTimestamp {
    if (counter > MAX_COUNTER) {
      throw new DomainError('hlc_overflow', 'Too many events within the same millisecond');
    }
    this.last = { wallTime, counter, nodeId: this.nodeId };
    return this.last;
  }
}

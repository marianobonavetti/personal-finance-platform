import { formatUuidV7 } from '@pfp/domain';
import type { Clock, IdGenerator } from '@pfp/application';

/** Real wall clock. */
export class SystemClock implements Clock {
  now(): number {
    return Date.now();
  }
}

/** UUIDv7 ids from Web Crypto (available in browsers, Workers and Node). */
export class UuidV7Generator implements IdGenerator {
  constructor(private readonly clock: Clock = new SystemClock()) {}

  newId(): string {
    return formatUuidV7(this.clock.now(), crypto.getRandomValues(new Uint8Array(10)));
  }
}

/** Clock for tests: returns a fixed time that can be moved explicitly. */
export class ManualClock implements Clock {
  constructor(private time = Date.UTC(2026, 11, 10, 12)) {}

  now(): number {
    return this.time;
  }

  advance(ms: number): void {
    this.time += ms;
  }
}

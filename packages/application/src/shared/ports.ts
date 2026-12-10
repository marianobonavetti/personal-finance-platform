/** Wall clock in Unix milliseconds. Injected so time is controllable in tests. */
export interface Clock {
  now(): number;
}

/** Generates ids for new records (UUIDv7 in production). */
export interface IdGenerator {
  newId(): string;
}

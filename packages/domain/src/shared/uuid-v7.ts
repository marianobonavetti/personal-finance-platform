import { DomainError } from './domain-error.js';

/**
 * Formats a UUIDv7 (RFC 9562): 48-bit Unix milliseconds followed by random bits.
 * Ids sort by creation time, which keeps database indexes compact. Randomness is
 * passed in so the domain stays free of I/O.
 */
export function formatUuidV7(unixMillis: number, random: Uint8Array): string {
  if (random.length < 10) {
    throw new DomainError('invalid_uuid_entropy', 'UUIDv7 needs at least 10 random bytes');
  }
  if (!Number.isSafeInteger(unixMillis) || unixMillis < 0 || unixMillis >= 2 ** 48) {
    throw new DomainError('invalid_uuid_time', 'UUIDv7 time must fit in 48 bits');
  }
  const bytes = new Uint8Array(16);
  let time = unixMillis;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes.set(random.subarray(0, 10), 6);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

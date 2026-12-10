import { compareHlc, parseHlc } from './hybrid-logical-clock.js';

export type FieldValue = string | number | boolean | null;
export type Fields = Readonly<Record<string, FieldValue>>;

/**
 * A synced row: its current field values plus, for every field, the HLC of the
 * write that set it. Conflicts are resolved per field: last writer wins.
 */
export interface LwwRecord {
  readonly fields: Fields;
  readonly versions: Readonly<Record<string, string>>;
}

export const EMPTY_RECORD: LwwRecord = { fields: {}, versions: {} };

export interface MergeResult {
  readonly record: LwwRecord;
  /** Fields from the incoming change that won and were applied. */
  readonly appliedFields: readonly string[];
}

/**
 * Applies a change made at `hlc` to `current`. Fields whose stored version is newer
 * are kept, so applying the same set of changes in any order converges.
 */
export function mergeChange(current: LwwRecord, changed: Fields, hlc: string): MergeResult {
  const incoming = parseHlc(hlc);
  const fields: Record<string, FieldValue> = { ...current.fields };
  const versions: Record<string, string> = { ...current.versions };
  const appliedFields: string[] = [];

  for (const [name, value] of Object.entries(changed)) {
    const stored = versions[name];
    if (stored === undefined || compareHlc(incoming, parseHlc(stored)) > 0) {
      fields[name] = value;
      versions[name] = hlc;
      appliedFields.push(name);
    }
  }

  return { record: { fields, versions }, appliedFields };
}

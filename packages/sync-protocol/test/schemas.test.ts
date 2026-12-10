import { describe, expect, it } from 'vitest';
import { pullQuerySchema, pushRequestSchema } from '../src/index.js';

const change = {
  opId: '0193b9a0-0000-7000-8000-0000000000f1',
  entity: 'account',
  id: '0193b9a0-0000-7000-8000-0000000000a1',
  fields: { name: 'Efectivo', archived: false },
  hlc: '001765368000000-00000-phone',
};

describe('sync protocol', () => {
  it('accepts a well formed push', () => {
    expect(pushRequestSchema.parse({ changes: [change] }).changes).toHaveLength(1);
  });

  it('rejects unknown entities, unknown fields, bad HLCs and empty changes', () => {
    for (const bad of [
      { ...change, entity: 'budget' },
      { ...change, fields: { color: 'red' } },
      { ...change, hlc: 'yesterday' },
      { ...change, fields: {} },
      { ...change, id: 'not-a-uuid' },
    ]) {
      expect(pushRequestSchema.safeParse({ changes: [bad] }).success).toBe(false);
    }
  });

  it('parses pull query strings with defaults and bounds', () => {
    expect(pullQuerySchema.parse({})).toEqual({ cursor: 0, limit: 500 });
    expect(pullQuerySchema.parse({ cursor: '42', limit: '10' })).toEqual({ cursor: 42, limit: 10 });
    expect(pullQuerySchema.safeParse({ limit: '5000' }).success).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  EMPTY_RECORD,
  HybridLogicalClock,
  compareHlc,
  mergeChange,
  parseHlc,
  serializeHlc,
  type Fields,
} from '../src/index.js';

function clockAt(nodeId: string, times: number[]): HybridLogicalClock {
  let i = 0;
  return new HybridLogicalClock(nodeId, () => times[Math.min(i++, times.length - 1)] ?? 0);
}

describe('HybridLogicalClock', () => {
  it('is monotonic even when the physical clock goes backwards', () => {
    const clock = clockAt('phone', [1000, 900, 900]);
    const a = clock.tick();
    const b = clock.tick();
    const c = clock.tick();
    expect(compareHlc(a, b)).toBeLessThan(0);
    expect(compareHlc(b, c)).toBeLessThan(0);
    expect(c.wallTime).toBe(1000);
  });

  it('orders local events after a received remote event from the future', () => {
    const clock = clockAt('phone', [1000, 1000]);
    const remote = { wallTime: 5000, counter: 3, nodeId: 'laptop' };
    const merged = clock.receive(remote);
    expect(compareHlc(remote, merged)).toBeLessThan(0);
    expect(compareHlc(merged, clock.tick())).toBeLessThan(0);
  });

  it('serializes to strings that sort like the timestamps', () => {
    const early = { wallTime: 999, counter: 12, nodeId: 'b' };
    const late = { wallTime: 1000, counter: 0, nodeId: 'a' };
    expect(serializeHlc(early) < serializeHlc(late)).toBe(true);
    expect(parseHlc(serializeHlc(late))).toEqual(late);
  });

  it('rejects invalid node ids', () => {
    expect(() => new HybridLogicalClock('Phone 1', () => 0)).toThrow(
      expect.objectContaining({ code: 'invalid_node_id' }),
    );
  });
});

describe('mergeChange (per-field last writer wins)', () => {
  const hlc = (wallTime: number, nodeId: string) => serializeHlc({ wallTime, counter: 0, nodeId });

  const changes: [Fields, string][] = [
    [{ description: 'Super', amount: 100 }, hlc(1, 'a')],
    [{ amount: 150 }, hlc(3, 'b')],
    [{ description: 'Supermercado' }, hlc(2, 'a')],
  ];

  function applyAll(order: number[]) {
    return order
      .map((index) => changes[index])
      .filter((change) => change !== undefined)
      .reduce(
        (record, [fields, version]) => mergeChange(record, fields, version).record,
        EMPTY_RECORD,
      );
  }

  it('converges regardless of the order changes arrive in', () => {
    const expected = { description: 'Supermercado', amount: 150 };
    expect(applyAll([0, 1, 2]).fields).toEqual(expected);
    expect(applyAll([2, 1, 0]).fields).toEqual(expected);
    expect(applyAll([1, 2, 0]).fields).toEqual(expected);
  });

  it('reports which fields of a change were applied', () => {
    const current = applyAll([1]);
    const result = mergeChange(current, { amount: 90, note: 'x' }, hlc(2, 'a'));
    expect(result.appliedFields).toEqual(['note']);
  });
});

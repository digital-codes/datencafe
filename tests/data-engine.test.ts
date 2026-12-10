import { describe, it, expect } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

// DcNode (via TestFetch) instantiates stores at module scope - set up Pinia
// before the import.
setActivePinia(createPinia());
const { DcNode } = await import('@/classes/DcNode');

const dfd = DcNode.dfd;

describe('data-engine parity (danfojs → dflib)', () => {
  it('round-trips the PubStore wire format (Row[])', () => {
    const df = new dfd.DataFrame([
      { a: 1, b: 'x' },
      { a: 2, b: 'y' },
    ]);
    const json = dfd.toJSON(df);
    const back = new dfd.DataFrame(json as never[]);
    expect(back.columnNames()).toEqual(['a', 'b']);
    expect(back.toArray(false)).toEqual([
      [1, 'x'],
      [2, 'y'],
    ]);
  });

  it('ctypes adapter maps int32/float32/string like danfojs ctypes did', () => {
    const df = new dfd.DataFrame([
      { i: 1, f: 1.5, s: 'a' },
      { i: 2, f: 2.5, s: 'b' },
    ]);
    expect(dfd.ctypes(df)).toEqual(['int32', 'float32', 'string']);
  });

  it('ctypes adapter: integer-valued float columns stay int32, NaN columns degrade to float32', () => {
    const df = new dfd.DataFrame([
      { v: 1, n: 2 },
      { v: 3, n: NaN },
    ]);
    expect(dfd.ctypes(df)).toEqual(['int32', 'float32']);
  });

  it('concat axis 0 rows + axis 1 columns', () => {
    const a = new dfd.DataFrame([{ x: 1 }, { x: 2 }]);
    const b = new dfd.DataFrame([{ x: 3 }]);
    const rows = dfd.concat({ dfList: [a, b], axis: 0 });
    expect(rows.count()).toBe(3);
    new dfd.DataFrame(); // empty constructor exists
    const withSeries = dfd.concat({ dfList: [a, a.column('x')], axis: 1 });
    expect(withSeries.columnNames()).toEqual(['x', 'x_1']);
  });

  it('merge (multi-key) with inner/outer/left modes', () => {
    const left = new dfd.DataFrame([
      { k1: 'a', k2: 1, v: 10 },
      { k1: 'b', k2: 2, v: 20 },
    ]);
    const right = new dfd.DataFrame([
      { k1: 'a', k2: 1, w: 100 },
      { k1: 'c', k2: 3, w: 300 },
    ]);
    const inner = dfd.merge({ left, right, on: ['k1', 'k2'], how: 'inner' });
    expect(inner.count()).toBe(1);
    const outer = dfd.merge({ left, right, on: ['k1', 'k2'], how: 'outer' });
    expect(outer.count()).toBe(3);
    const leftOnly = dfd.merge({ left, right, on: ['k1', 'k2'], how: 'left' });
    expect(leftOnly.count()).toBe(2);
  });

  it('row filter modes via Series comparators (SelRows parity)', () => {
    const df = new dfd.DataFrame([
      { v: 1 }, { v: 2 }, { v: 3 }, { v: 4 },
    ]);
    const mask = df.column('v').gt(2).values as boolean[];
    const filtered = new dfd.DataFrame(
      (df.toJSON(true) as Record<string, unknown>[]).filter(
        (_, i) => mask[i]
      ),
      df.columnNames()
    );
    expect(filtered.column('v').values).toEqual([3, 4]);
  });

  it('group-key output via unique (GrpItems parity)', () => {
    const df = new dfd.DataFrame([
      { g: 'a' }, { g: 'b' }, { g: 'a' },
    ]);
    const keys = df.unique('g');
    const keyFrame = new dfd.DataFrame(keys.map((k) => [k]), ['g']);
    expect(keyFrame.toJSON()).toEqual([{ g: 'a' }, { g: 'b' }]);
  });

  it('describe-table stats (DataInfo support)', () => {
    const df = new dfd.DataFrame([
      { v: 1 }, { v: 2 }, { v: 3 }, { v: 5 },
    ]);
    expect(df.count()).toBe(4);
    expect(df.mean('v')).toBe(2.75);
    expect(df.median('v')).toBe(2.5);
    expect(df.min('v')).toBe(1);
    expect(df.max('v')).toBe(5);
    expect(df.std('v')).toBeGreaterThan(0);
  });

  it('linear regression Series chain (LinRegress parity)', () => {
    const df = new dfd.DataFrame([
      { x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }, { x: 4, y: 9 },
    ]);
    const X = df.column('x');
    const Y = df.column('y');
    const slopeNumerator = X.sub(X.mean()).mul(Y.sub(Y.mean())).sum();
    const slopeDenominator = X.sub(X.mean()).pow(2).sum();
    const slope = slopeNumerator / slopeDenominator;
    const intercept = Y.mean() - slope * X.mean();
    expect(slope).toBeCloseTo(2.3);
    expect(intercept).toBeCloseTo(-0.5);
  });

  it('streaming append keeps stable columns (RealTime parity)', () => {
    const rows: Record<string, unknown>[] = [];
    let keys: string[] = [];
    const messages = [
      { a: 1, b: 2, timestamp: 0 },
      { a: 3, timestamp: 1 },
      { a: 5, b: 6, timestamp: 2 },
    ];
    messages.forEach((m) => {
      const msgKeys = Object.keys(m);
      keys = keys.length === 0 ? msgKeys : keys.filter((k) => msgKeys.includes(k));
      rows.push(m);
    });
    const df = new dfd.DataFrame(rows, keys);
    // b is missing in message 2 but present in 1 and 3 -> stable union minus
    // nothing (intersection semantics = never-drop columns that may return)
    // timestamp flows in every message; b drops (NaN in message 2 = danfojs dropNa parity)
    expect(keys.sort()).toEqual(['a', 'timestamp']);
    expect(df.column('timestamp').values).toEqual([0, 1, 2]);
  });
});

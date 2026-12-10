import { describe, it, expect } from 'vitest';
import * as dfd from 'danfojs';

describe('danfojs basics', () => {
  const data = {
    a: [1, 2, 3, 7],
    b: [1, 1, 0, 3],
    c: ['x', 'y', 'y', 't'],
  };

  it('builds a DataFrame with the expected shape and columns', () => {
    const df = new dfd.DataFrame(data);
    expect(df.shape).toEqual([4, 3]);
    expect([...df.columns]).toEqual(['a', 'b', 'c']);
  });

  it('applies a function to a column', () => {
    const df = new dfd.DataFrame(data);
    const apl = (x: unknown) => {
      return typeof x === 'number' ? x.toFixed(2) : x;
    };
    const dfApl = df['a'] as unknown as { apply: (fn: (x: unknown) => unknown) => { values: unknown[] } };
    const applied = dfApl.apply(apl);
    expect(applied.values).toEqual(['1.00', '2.00', '3.00', '7.00']);
  });

  it('groups rows by a column', () => {
    const df = new dfd.DataFrame(data);
    const gp = df.groupby(['b']);
    const keys = Object.keys(gp.groups).map(Number).sort((x, y) => x - y);
    expect(keys).toEqual([0, 1, 3]);
  });

  it('filters rows by a column value', () => {
    const df = new dfd.DataFrame(data);
    const df1 = df.query((df['b'] as unknown as { eq: (v: number) => unknown }).eq(1) as never);
    expect(df1.shape[0]).toEqual(2);
  });

  it('rebuilds group keys as a new DataFrame', () => {
    const df = new dfd.DataFrame(data);
    const groupBy = 'b';
    const gp = df.groupby(['b']);
    const groups: unknown[] = [];
    for (const g of Object.keys(gp.groups)) {
      groups.push([Number(g)]);
    }
    const newDf = new dfd.DataFrame(groups, { columns: [groupBy] });
    expect(newDf[groupBy] && (newDf[groupBy] as unknown as { values: unknown[] }).values).toEqual([0, 1, 3]);
  });
});

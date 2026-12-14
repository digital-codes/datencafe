// aggregValues node: the SQL-style GROUP BY aggregation contract of the
// data-engine spec — per-column roles (Group/Keep/Ignore + numeric-only
// aggregates), node-level fillna strategy, loud empty output without keys,
// schema-driven defaults. Asserts on the published store rows (the wire
// format downstream nodes and the design export see).

import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

// DcNode binds PubStore at module load (first pinia) — use that instance
async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

const DELAY = 40; // DelayTimer(20) inside the node's publish path

async function makeNode(srcId: string, nodeId: string, data: Record<string, unknown[]>) {
  const { AggValues } = await import('@/classes/AggValues');
  const providers = await nodeProviders();
  if (!(await providers.exists(srcId))) {
    await providers.add(srcId, true);
  }
  await providers.update(srcId, data, { storagetype: 'dataframe' });
  const node: any = new AggValues(nodeId, {});
  node.msgOn(`UPD-${srcId}`, 'A');
  return node;
}

// positional configure exactly like the app path: one current per option
async function configureRoles(node: any, currents: Record<string, string>) {
  const values = node.config.options.map(
    (o: any) => currents[o.id] ?? o.current ?? o.value ?? ''
  );
  await node.configure(JSON.stringify(values));
  await new Promise((r) => setTimeout(r, DELAY));
}

function option(node: any, id: string) {
  return node.config.options.find((o: any) => o.id === id);
}

describe('aggvalues node (data-engine aggregation contract)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('schema defaults: fillna=0, string -> Group, numeric -> Sum, aggregates only on numerics', async () => {
    const node = await makeNode(
      'SRCDEF',
      'aggdef1',
      {
        Stadtteil: ['A', 'B'],
        Jahr: [2020, 2021],
        Personen: [1, 2],
      }
    );
    await node.updated('UPD-SRCDEF');
    // fill strategy option, first in the list
    expect(option(node, 'fillna').current).toBe('0');
    expect(option(node, 'fillna').value).toEqual(['0', 'Backfill', 'Forwardfill']);
    // string column: Group default, NO aggregate choices
    const stadt = option(node, 'Stadtteil');
    expect(stadt.current).toBe('Group');
    expect(stadt.value).toEqual(['Group', 'Ignore']);
    // numeric column: Sum default, full aggregate set
    const pers = option(node, 'Personen');
    expect(pers.current).toBe('Sum');
    expect(pers.value).toEqual([
      'Group', 'Ignore', 'Sum', 'Count', 'Min', 'Max', 'Mean', 'Median',
    ]);
  });

  it('totals over two key columns: one row per (Stadtteil, Jahr), keys in first-appearance order', async () => {
    const node = await makeNode(
      'SRCTOT',
      'aggtot1',
      {
        Stadtteil: ['Innenstadt-Ost', 'Innenstadt-Ost', 'Südstadt', 'Innenstadt-Ost', 'Südstadt', 'Südstadt'],
        Jahr: [2007, 2007, 2007, 2008, 2008, 2007],
        Personen: [1, 2, 3, 4, 5, 6],
      }
    );
    await node.updated('UPD-SRCTOT');
    await configureRoles(node, { Stadtteil: 'Group', Jahr: 'Group', Personen: 'Sum' });
    const providers = await nodeProviders();
    const rows: any[] = await providers.getDataById('aggtot1');
    expect(rows).toEqual([
      { Stadtteil: 'Innenstadt-Ost', Jahr: 2007, Personen: 3 }, // rows 0+1
      { Stadtteil: 'Südstadt', Jahr: 2007, Personen: 9 }, // rows 2+5
      { Stadtteil: 'Innenstadt-Ost', Jahr: 2008, Personen: 4 }, // row 3
      { Stadtteil: 'Südstadt', Jahr: 2008, Personen: 5 }, // row 4
    ]);
  });

  it('role semantics: columns are either aggregated (Group) or dropped (Ignore)', async () => {
    const node = await makeNode(
      'SRCROLE',
      'aggrole1',
      {
        Stadtteil: ['A', 'A', 'B'],
        Zahl: [10, 20, 30],
        Text: ['x', 'y', 'z'],
      }
    );
    await node.updated('UPD-SRCROLE');
    await configureRoles(node, {
      Stadtteil: 'Group',
      Zahl: 'Sum',
      Text: 'Ignore',
    });
    const providers = await nodeProviders();
    const rows: any[] = await providers.getDataById('aggrole1');
    // one row per group, the text column dropped, keys carried raw
    expect(rows).toEqual([
      { Stadtteil: 'A', Zahl: 30 },
      { Stadtteil: 'B', Zahl: 30 },
    ]);
  });

  it('zero fill (default): NaN counts as 0 in Sum/Mean, Count covers every row', async () => {
    const node = await makeNode(
      'SRCFILL',
      'aggfill1',
      {
        Stadtteil: ['A', 'A', 'A'],
        Zahl: [1, NaN, 3],
      }
    );
    await node.updated('UPD-SRCFILL');
    await configureRoles(node, { Stadtteil: 'Group', Zahl: 'Sum' });
    // second aggregate column on the same frame: switch Zahl to Mean/Count via a fresh node
    await configureRoles(node, { Zahl: 'Mean' });
    let rows: any[] = await (await nodeProviders()).getDataById('aggfill1');
    expect(rows[0].Zahl).toBeCloseTo(4 / 3, 10);
    await configureRoles(node, { Zahl: 'Count' });
    rows = await (await nodeProviders()).getDataById('aggfill1');
    expect(rows[0].Zahl).toBe(3);
  });

  it('backfill/forwardfill propagate the next/previous valid value before grouping', async () => {
    const node = await makeNode(
      'SRCBF',
      'aggbf1',
      {
        Stadtteil: ['A', 'A', 'A', 'A'],
        Zahl: [NaN, 2, NaN, 4],
      }
    );
    await node.updated('UPD-SRCBF');
    // forwardfill: [NaN, 2, 2, 4] — leading NaN cannot be filled, is skipped
    await configureRoles(node, { Zahl: 'Sum', fillna: 'Forwardfill' });
    let rows: any[] = await (await nodeProviders()).getDataById('aggbf1');
    expect(rows[0].Zahl).toBe(8);
    // backfill: [2, 2, 4, 4]
    await configureRoles(node, { Zahl: 'Sum', fillna: 'Backfill' });
    rows = await (await nodeProviders()).getDataById('aggbf1');
    expect(rows[0].Zahl).toBe(12);
    // keys are never filled (the strategy applies to aggregate columns only)
    const node2 = await makeNode(
      'SRCBF2',
      'aggbf2',
      {
        Stadtteil: ['A', 'A'],
        Zahl: [NaN, 5],
      }
    );
    await node2.updated('UPD-SRCBF2');
    await configureRoles(node2, { Zahl: 'Sum', fillna: 'Backfill' });
    const rows2: any[] = await (await nodeProviders()).getDataById('aggbf2');
    // bfill duplicates the next valid value into the NaN slot: [5, 5]
    expect(rows2[0].Stadtteil).toBe('A');
    expect(rows2[0].Zahl).toBe(10);
  });

  it('loud empty output: no Group column configured -> no rows (no pass-through)', async () => {
    const node = await makeNode(
      'SRCEMPTY',
      'aggempty1',
      {
        Stadtteil: ['A', 'B'],
        Zahl: [1, 2],
      }
    );
    await node.updated('UPD-SRCEMPTY');
    await configureRoles(node, { Stadtteil: 'Ignore', Zahl: 'Sum' });
    const rows: any[] = await (await nodeProviders()).getDataById('aggempty1');
    expect(rows).toEqual([]);
  });
});

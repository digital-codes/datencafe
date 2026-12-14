// import-contract regressions (owner report 2026-12-14, tpKa1 story):
// SelRows pre-phase-07 behaviour (clear options on missing input, no
// re-run after rebuild, crash on restored-specs-with-wiped-options) and
// RenameCols losing stored "" targets (drops) across the import rebuild.

import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

const DELAY = 60;

async function seededSource(srcId: string, data: Record<string, unknown[]>) {
  const providers = await nodeProviders();
  if (!(await providers.exists(srcId))) await providers.add(srcId, true);
  await providers.update(srcId, data, { storagetype: 'dataframe' });
}

describe('import contract (defer / rebuild / restore)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('renamecols: a stored empty target (drop) survives the rebuild on import', async () => {
    const { RenameCols } = await import('@/classes/RenameCols');
    const { DataFrame } = await import('dflib');
    await seededSource('ICROOT1', { month: ['a', 'b'], val: [1, 2] });
    const node: any = new RenameCols('icren1', {});
    node.msgOn('UPD-ICROOT1', 'A');
    // spec-less import: stored options hold a drop (val -> "")
    node.config = {
      pop: 'mixed',
      options: [
        { id: 'month', type: 'string', label: 'month', select: false, value: 'month', current: 'month' },
        { id: 'val', type: 'string', label: 'val', select: false, value: 'val', current: '' },
      ],
    };
    node.configured = true;
    await node.updated('UPD-ICROOT1');
    await new Promise((r) => setTimeout(r, DELAY));
    const df = new DataFrame((await nodeProviders()).getDataById('icren1'));
    expect(df.columnNames()).toEqual(['month']);
  });

  it('selrows: restored specs with wiped options rebuild and compute (self-heal)', async () => {
    const { SelRows } = await import('@/classes/SelRows');
    await seededSource('ICROOT2', { Stadtteil: ['A', 'B', 'A'], Zahl: [1, 2, 3] });
    const node: any = new SelRows('icsel2', {});
    node.msgOn('UPD-ICROOT2', 'A');
    // the broken export shape: specs carried, options wiped by the old
    // clear-on-missing behaviour -> must rebuild, not crash on empty options
    node.config = { pop: 'mixed', options: [] };
    node.specs = [{ port: 'A', columns: ['Stadtteil', 'Zahl'], types: ['string', 'int32'] }];
    node.configured = true;
    await node.updated('UPD-ICROOT2');
    await new Promise((r) => setTimeout(r, DELAY));
    expect(node.config.options.map((o: any) => o.id)).toEqual(['mode', 'columns', 'filter']);
    // nothing computed yet (no stored choices to re-run on) — the rebuild
    // made the node configurable again
    const providers = await nodeProviders();
    expect(providers.hasData('icsel2')).toBe(false);
    await node.configure(JSON.stringify(['equal', 'Stadtteil', 'A']));
    await new Promise((r) => setTimeout(r, DELAY));
    const rows: any[] = providers.getDataById('icsel2');
    expect(rows.length).toBe(2);
    expect(rows.every((r) => r.Stadtteil === 'A')).toBe(true);
  });

  it('selrows: a missing input defers without wiping the stored options', async () => {
    const { SelRows } = await import('@/classes/SelRows');
    const providers = await nodeProviders();
    await seededSource('ICROOT3', { Stadtteil: ['A', 'B'], Zahl: [1, 2] });
    // an attached but still EMPTY port B (grpitems not computed yet)
    if (!(await providers.exists('ICEMPTY'))) await providers.add('ICEMPTY', true);
    const node: any = new SelRows('icsel3', {});
    node.config = {
      pop: 'mixed',
      options: [
        { id: 'mode', type: 'string', label: 'Mode', select: true, value: ['equal'], current: 'equal' },
        { id: 'columns', type: 'string', label: 'Columns', select: true, value: ['Stadtteil'], current: 'Stadtteil' },
        { id: 'filter', type: 'string', label: 'Filter', select: true, value: ['A'], current: 'A' },
      ],
    };
    node.msgOn('UPD-ICROOT3', 'A');
    node.msgOn('UPD-ICEMPTY', 'B');
    await node.updated('UPD-ICEMPTY');
    expect(node.config.options.length).toBe(3);
    expect(node.config.options.find((o: any) => o.id === 'filter').current).toBe('A');
  });
});

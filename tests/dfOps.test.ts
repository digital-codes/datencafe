// dfops node (catalog entry "dfmath"): the derived-column contract of
// change add-dfops-pandas-style — three operation lines with a primary
// column + optional second column (empty choice): two-column operator
// lines, column+scalar math, and conversions (parse, to-string, round/
// floor/ceil — never proposed for integer columns). Compact widget with a
// top Close (owner revision). Asserts on the published store rows.

import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

const DELAY = 40; // DelayTimer(20) inside the publish path
const NONE = '(none)';

async function makeNode(srcId: string, nodeId: string, data: Record<string, unknown[]>) {
  const { DfOps } = await import('@/classes/DfMath');
  const providers = await nodeProviders();
  if (!(await providers.exists(srcId))) {
    await providers.add(srcId, true);
  }
  await providers.update(srcId, data, { storagetype: 'dataframe' });
  const node: any = new DfOps(nodeId, {});
  node.msgOn(`UPD-${srcId}`, 'A');
  return node;
}

async function published(providers: any, nodeId: string): Promise<any[]> {
  const rows = await providers.getDataById(nodeId);
  return Array.isArray(rows) ? rows : rows === undefined ? [] : [rows];
}

async function configureNodes(node: any, currents: Record<string, unknown>) {
  const values = node.config.options.map(
    (o: any) => (o.id in currents ? currents[o.id] : o.current ?? '')
  );
  await node.configure(JSON.stringify(values));
  await new Promise((r) => setTimeout(r, DELAY));
}

const option = (node: any, id: string) =>
  node.config.options.find((o: any) => o.id === id);

const MIX: Record<string, unknown[]> = {
  amount: [100, 250.5, 12],
  area: [10, 0, 4],
  price: [5, 7.5, 2],
  jahr: [2016, 2017.0, 2018],
  land: ['Bayern', 'Hessen', 'Bayern'],
  jahr_str: ['2016', '2017', ''],
};

// park all three lines (empty primary on 2/3; no second column,
// conversion or scalar anywhere)
function idleAll(out: Record<string, unknown>) {
  out['line2_col'] = NONE;
  out['line3_col'] = NONE;
  for (const i of [1, 2, 3]) {
    out[`line${i}_col2`] = NONE;
    out[`line${i}_conv`] = 'off';
    out[`line${i}_scalar`] = '';
  }
}

describe('dfops node (data-engine derived-column contract)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('rebuild: three compact line blocks with fixed option order', async () => {
    const node = await makeNode('DFMIX', 'dfopsr1', MIX);
    await node.updated('UPD-DFMIX');
    const ids = node.config.options.map((o: any) => o.id);
    expect(ids).toEqual([
      'line1_col', 'line1_col2', 'line1_op', 'line1_scalar', 'line1_conv', 'line1_target',
      'line2_col', 'line2_col2', 'line2_op', 'line2_scalar', 'line2_conv', 'line2_target',
      'line3_col', 'line3_col2', 'line3_op', 'line3_scalar', 'line3_conv', 'line3_target',
    ]);
    // second column select includes the empty choice
    expect(option(node, 'line1_col2').value[0]).toBe(NONE);
    // conversion set is sufficient (parse/string + numeric shaping)
    expect(option(node, 'line3_conv').value).toEqual([
      'off', 'to-number', 'to-string', 'round', 'floor', 'ceil',
    ]);
  });

  it('proposals: line1 two-col division, line2 scalar mul, line3 parse', async () => {
    const node = await makeNode('DFMIX2', 'dfopsp1', MIX);
    await node.updated('UPD-DFMIX2');
    expect(option(node, 'line1_col').current).toBe('amount');
    expect(option(node, 'line1_col2').current).toBe('area');
    expect(option(node, 'line1_op').current).toBe('/');
    expect(option(node, 'line1_target').current).toBe('amount_div_area');
    expect(option(node, 'line2_col').current).toBe('amount');
    expect(option(node, 'line2_col2').current).toBe(NONE);
    expect(option(node, 'line2_scalar').current).toBe('2');
    expect(option(node, 'line2_target').current).toBe('amount_mul_2');
    // line 3: jahr_str looks numeric (sampled values parse); conversions
    // land in their own column (originals pass through unmodified)
    expect(option(node, 'line3_conv').current).toBe('to-number');
    expect(option(node, 'line3_col').current).toBe('jahr_str');
    expect(option(node, 'line3_target').current).toBe('jahr_str_num');
  });

  it('lines 2 and 3 park via the empty primary choice (1..3 operations)', async () => {
    const node = await makeNode('DFPARK', 'dfopspark1', MIX);
    await node.updated('UPD-DFPARK');
    expect(option(node, 'line2_col').value[0]).toBe(NONE); // parkable
    expect(option(node, 'line3_col').value[0]).toBe(NONE);
    expect(option(node, 'line1_col').value.includes(NONE)).toBe(false); // line 1 mandatory
  });

  it('float column proposes round; integer column proposes to-string (no round)', async () => {
    const node = await makeNode('DFPRO', 'dfopsp2', {
      stadt: ['A', 'B'],
      anteil: [0.25, 0.5],   // float32
      jahr: [2016, 2017],    // int32
    });
    await node.updated('UPD-DFPRO');
    expect(option(node, 'line3_conv').current).toBe('round');
    expect(option(node, 'line3_col').current).toBe('anteil');
    // a second fixture without floats: int column -> to-string, never round
    const node2 = await makeNode('DFPRO2', 'dfopsp3', {
      stadt: ['A', 'B'],
      jahr: [2016, 2017],
    });
    await node2.updated('UPD-DFPRO2');
    expect(option(node2, 'line3_conv').current).toBe('to-string');
    expect(option(node2, 'line3_conv').current).not.toBe('round');
  });

  it('two-column line: df["amount_div_area"] = amount / area, div by zero -> NaN', async () => {
    const node = await makeNode('DFRAT', 'dfopsratio1', MIX);
    await node.updated('UPD-DFRAT');
    await configureNodes(node, {
      line1_col: 'amount', line1_col2: 'area', line1_op: '/',
      line1_target: 'amount_div_area', line1_conv: 'off', line1_scalar: '',
      line2_col2: NONE, line2_conv: 'off', line2_scalar: '',
      line3_col2: NONE, line3_conv: 'off', line3_scalar: '',
    });
    const rows = await published(await nodeProviders(), 'dfopsratio1');
    expect(rows[0].amount_div_area).toBeCloseTo(10);
    expect(Number.isNaN(rows[1].amount_div_area)).toBe(true); // 250.5 / 0
    expect(rows[2].amount_div_area).toBeCloseTo(3);
  });

  it('scalar line: df["price_mul_2"] = price * 2', async () => {
    const node = await makeNode('DFSCA', 'dfopsscal1', MIX);
    await node.updated('UPD-DFSCA');
    await configureNodes(node, {
      line2_col: 'price', line2_col2: NONE, line2_op: '*',
      line2_scalar: '2', line2_target: 'price_mul_2', line2_conv: 'off',
      line1_col2: NONE, line1_conv: 'off', line1_scalar: '',
      line3_col2: NONE, line3_conv: 'off', line3_scalar: '',
    });
    const rows = await published(await nodeProviders(), 'dfopsscal1');
    expect(rows.map((r: any) => r.price_mul_2)).toEqual([10, 15, 4]);
  });

  it('conversions land in their own column; the original passes through', async () => {
    const node = await makeNode('DFCON', 'dfopsconv1', MIX);
    await node.updated('UPD-DFCON');
    await configureNodes(node, {
      line3_col: 'jahr_str', line3_conv: 'to-number',
      line1_col2: NONE, line1_conv: 'off', line1_scalar: '',
      line2_col: NONE, line2_col2: NONE, line2_conv: 'off', line2_scalar: '',
    });
    const rows = await published(await nodeProviders(), 'dfopsconv1');
    expect(rows[0].jahr_str).toBe('2016');      // original string, untouched
    expect(rows[1].jahr_str).toBe('2017');
    expect(rows[2].jahr_str).toBe('');          // original missing stays
    expect(rows[0].jahr_str_num).toBe(2016);    // parsed copy
    expect(rows[1].jahr_str_num).toBe(2017);
    expect(Number.isNaN(rows[2].jahr_str_num)).toBe(true); // "" -> missing
  });

  it('to-string years via the default prefill; round/floor/ceil shape copies', async () => {
    const node = await makeNode('DFSHA', 'dfopssh1', {
      wert: [1.4, 2.5, 3.6],
      jahr: [2016, 2017.0, 2018],
    });
    await node.updated('UPD-DFSHA');
    await configureNodes(node, {
      line1_col: 'wert', line1_conv: 'round', // default target wert_round
      line2_col: 'wert', line2_conv: 'floor',
      line3_col: 'jahr', line3_conv: 'to-string',
      line1_col2: NONE, line1_scalar: '',
      line2_col2: NONE, line2_scalar: '',
      line3_col2: NONE, line3_scalar: '',
    });
    const rows = await published(await nodeProviders(), 'dfopssh1');
    expect(rows.map((r: any) => r.wert_round)).toEqual([1, 3, 4]);
    expect(rows.map((r: any) => r.wert_floor)).toEqual([1, 2, 3]);
    expect(rows.map((r: any) => r.jahr_str)).toEqual(['2016', '2017', '2018']);
    // originals pass through unmodified
    expect(rows.map((r: any) => r.wert)).toEqual([1.4, 2.5, 3.6]);
    expect(rows[0].jahr).toBe(2016);
  });

  it('a single parked line is enough: line 3 alone runs its conversion', async () => {
    const node = await makeNode('DFONE', 'dfopsone1', {
      wert: [1.4, 2.5],
      jahr: [2016, 2017],
    });
    await node.updated('UPD-DFONE');
    await configureNodes(node, {
      line2_col: NONE, line3_col: NONE, // park lines 2+3 entirely
      line1_col: 'wert', line1_col2: NONE, line1_conv: 'ceil', line1_scalar: '',
    });
    const rows = await published(await nodeProviders(), 'dfopsone1');
    expect(rows.map((r: any) => r.wert_ceil)).toEqual([2, 3]);
  });

  it('idle lines publish nothing (no second column, no conversion, no scalar)', async () => {
    const node = await makeNode('DFIDL', 'dfopsidle1', MIX);
    await node.updated('UPD-DFIDL');
    const currents: Record<string, unknown> = {};
    idleAll(currents);
    await configureNodes(node, currents);
    const providers = await nodeProviders();
    const rows = await providers.getDataById('dfopsidle1');
    expect(!Array.isArray(rows) || rows.length === 0).toBe(true);
  });

  it('prefill tracks operand changes until the target is manually renamed', async () => {
    const node = await makeNode('DFPRE', 'dfopspre1', MIX);
    await node.updated('UPD-DFPRE');
    // change the second column: unedited target regenerates (mul semantics)
    await configureNodes(node, {
      line1_col: 'amount', line1_col2: 'price', line1_op: '*',
      line1_target: 'amount_div_area', // still the old auto-name
      line2_col2: NONE, line2_conv: 'off', line2_scalar: '',
      line3_col2: NONE, line3_conv: 'off', line3_scalar: '',
    });
    expect(option(node, 'line1_target').current).toBe('amount_mul_price');
    // user renames, then changes the operator again: custom name survives
    await configureNodes(node, {
      line1_op: '-', line1_target: 'ratio',
      line1_col: 'amount', line1_col2: 'price',
      line2_col2: NONE, line2_conv: 'off', line2_scalar: '',
      line3_col2: NONE, line3_conv: 'off', line3_scalar: '',
    });
    expect(option(node, 'line1_target').current).toBe('ratio');
  });

  it('restore: stored selections survive a rebuild when the option still exists', async () => {
    const node = await makeNode('DFREST', 'dfopsrest1', MIX);
    await node.updated('UPD-DFREST'); // build + proposal defaults
    await configureNodes(node, {
      line1_col: 'price', line1_col2: 'area', line1_op: '*',
      line1_target: 'kennzahl',
      line2_col2: NONE, line2_conv: 'off', line2_scalar: '',
      line3_col2: NONE, line3_conv: 'off', line3_scalar: '',
    });
    await node.updated('UPD-DFREST'); // no schema change -> no rebuild
    expect(option(node, 'line1_target').current).toBe('kennzahl');
    expect(option(node, 'line1_op').current).toBe('*');
  });
});

// ---------------------------------------------------------------
// dfops cold start (options build before first upstream tick)

describe('dfops cold start (options build before first upstream tick)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('msgOn schedules a rebuild so configure never meets an empty schema', async () => {
    const providers = await nodeProviders();
    if (!(await providers.exists('DFCOLD'))) await providers.add('DFCOLD', true);
    await providers.update('DFCOLD', MIX, { storagetype: 'dataframe' });
    const { DfOps } = await import('@/classes/DfMath');
    const node: any = new DfOps('dfcold1', {});
    expect(node.config.options.length).toBe(0);
    node.msgOn('UPD-DFCOLD', 'A');
    await new Promise((r) => setTimeout(r, 120)); // scheduled rebuild
    expect(node.config.options.length).toBe(18);
    expect(option(node, 'line1_col').current).toBe('amount'); // proposals live
  });
});

// ---------------------------------------------------------------
// joindata index mode (fold-addcols-into-joindata): the positional
// combine folded into the combine node — parity block written from the
// recorded outputs of the deleted positional combiner class (same inputs
// → identical rows + column order), plus the method-default keys guard.

async function makeJoinData(nodeId: string, dataA: Record<string, unknown[]>, dataB: Record<string, unknown[]>) {
  const providers = await nodeProviders();
  const { JoinData } = await import('@/classes/JoinData');
  for (const srcId of ['SRCA', 'SRCB']) {
    if (!(await providers.exists(srcId))) await providers.add(srcId, true);
  }
  await providers.update('SRCA', dataA, { storagetype: 'dataframe' });
  await providers.update('SRCB', dataB, { storagetype: 'dataframe' });
  const node: any = new JoinData(nodeId, {});
  node.msgOn('UPD-SRCA', 'A');
  node.msgOn('UPD-SRCB', 'B');
  return node;
}

const publishedRows = async (node: any) => {
  const providers = await nodeProviders();
  const out = await providers.getDataById(node.id);
  // unpublished ids answer {} (not yet in the store) — treat as no rows
  return Array.isArray(out) ? (out as Record<string, unknown>[]) : [];
};

describe('joindata index mode (fold-addcols-into-joindata)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('the method option exists first and defaults to keys', async () => {
    const node = await makeJoinData('jddefault1',
      { Zeit: ['a', 'b'], Wert: [1, 2] },
      { key: ['a'], C1: [10, 20] });
    await node.updated('UPD-SRCA');
    await new Promise((r) => setTimeout(r, DELAY));
    // keyed frames differing in key column names rebuild the keys layout
    expect(node.config.options[0].id).toBe('method');
    expect(node.config.options[0].value).toEqual(['keys', 'index']);
    expect(node.config.options[0].current).toBe('keys');
    expect(node.config.options[1].id).toBe('mode');
  });

  it('index combine of aligned frames matches the recorded positional output', async () => {
    const node = await makeJoinData('jd1',
      { COL1: [10, 20], COL2: [5, 6] },
      { COL1: [10, 20], COL2: [7, 8] });
    await node.updated('UPD-SRCA');
    expect(node.config.options[0].current).toBe('keys'); // default shapes
    // the method flip is a two-step UX: configure 1 rebuilds the index
    // layout with fresh Ignore roles, configure 2 applies the picked roles
    await node.configure(JSON.stringify(['index', 'Ignore', 'Ignore']));
    await new Promise((r) => setTimeout(r, DELAY));
    expect(node.config.options[0].current).toBe('index');
    expect(option(node, 'COL1').value).toEqual(['Ignore', 'Only-A', 'Only-B', 'Append']);
    expect(option(node, 'COL1').current).toBe('Ignore');
    await node.configure(JSON.stringify(['index', 'Append', 'Append']));
    await new Promise((r) => setTimeout(r, DELAY));
    const rows = await publishedRows(node);
    // recorded positional output: Append on COL1/COL2 emits both series;
    // the dedupe suffix rides the GLOBAL series counter (verbatim former
    // combiner behaviour: COL1, COL1_2, COL2, COL2_4)
    expect(rows).toEqual([
      { COL1: 10, COL1_2: 10, COL2: 5, COL2_4: 7 },
      { COL1: 20, COL1_2: 20, COL2: 6, COL2_4: 8 },
    ]);
  });

  it('one-sided columns appear as col_A/col_B and Append keeps the markers', async () => {
    const node = await makeJoinData('jd2',
      { COL1: [1, 2], Traffic: [7, 8] },
      { COL1: [1, 2], Weather: [3, 4] });
    await node.updated('UPD-SRCA');
    await node.configure(JSON.stringify(['index', 'Ignore', 'Ignore', 'Ignore']));
    await new Promise((r) => setTimeout(r, DELAY));
    expect(option(node, 'Traffic_A').value).toEqual(['Ignore', 'Append']);
    await node.configure(JSON.stringify(['index', 'Ignore', 'Append', 'Append']));
    await new Promise((r) => setTimeout(r, DELAY));
    const rows = await publishedRows(node);
    expect(rows).toEqual([
      { Traffic_A: 7, Weather_B: 3 },
      { Traffic_A: 8, Weather_B: 4 },
    ]);
    const opts = node.config.options as Array<{ label: string }>;
    expect(opts.some((o) => o.label === 'Traffic_A')).toBe(true);
    expect(opts.some((o) => o.label === 'Weather_B')).toBe(true);
  });

  it('a row-count mismatch defers without publishing', async () => {
    const providers = await nodeProviders();
    const node = await makeJoinData('jd3',
      { COL1: [1, 2] },
      { COL1: [1, 2, 3] });
    await node.updated('UPD-SRCA');
    // flip rebuild, then pick roles on unequal row counts -> no publish
    await node.configure(JSON.stringify(['index', 'Ignore']));
    await new Promise((r) => setTimeout(r, DELAY));
    await node.configure(JSON.stringify(['index', 'Append']));
    await new Promise((r) => setTimeout(r, DELAY));
    const out = await publishedRows(node);
    expect(out).toEqual([]);
    // and the configured selections survived the deferral
    expect(node.config.options[0].current).toBe('index');
    expect(option(node, node.config.options[1].id).current).toBe('Append');
  });
});

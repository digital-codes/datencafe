// bagofwords node: the data-engine bag-of-words contract — ONE corpus from
// the input lines, case-insensitive unicode-letter tokenisation (umlauts
// survive, punctuation splits), corpus-wide counting, word/count output
// sorted by descending count. Asserts on the published store rows (the wire
// format the wordcloud display and the design export see).

import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

// DcNode binds PubStore at module load (first pinia) — use that instance
async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

const DELAY = 40; // DelayTimer(20) inside the node's publish path

async function makeNode(
  srcId: string,
  nodeId: string,
  data: Record<string, unknown[]>
) {
  const { BagOfWords } = await import('@/classes/BagOfWords');
  const providers = await nodeProviders();
  if (!(await providers.exists(srcId))) {
    await providers.add(srcId, true);
  }
  await providers.update(srcId, data, { storagetype: 'dataframe' });
  const node: any = new BagOfWords(nodeId, {});
  node.msgOn(`UPD-${srcId}`, 'A');
  return node;
}

async function rowsOf(nodeId: string): Promise<any[]> {
  return await (await nodeProviders()).getDataById(nodeId);
}

// app-path compute: the first updated() only rebuilds the option list from
// the arrival schema; the actual run triggers through configure (positional
// currents), which re-dispatches updated with the same values
async function compute(node: any, currents?: Record<string, unknown>) {
  const values = node.config.options.map(
    (o: any) => (currents && o.id in currents ? currents[o.id] : o.current ?? '')
  );
  await node.configure(JSON.stringify(values));
  await new Promise((r) => setTimeout(r, DELAY));
}

describe('bagofwords node (data-engine bag-of-words contract)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('corpus-wide counting: occurrences across lines sum into one row', async () => {
    const node = await makeNode('SRCBOW1', 'bow1', {
      line: [
        'Salz und Pfeffer',
        'Salz',
        'Mehr Salz, mehr Pfeffer',
      ],
    });
    await node.updated('UPD-SRCBOW1');
    await compute(node);
    const rows = await rowsOf('bow1');
    // Salz: 1+1+1=3, Pfeffer: 1+0+1=2, mehr: 0+0+2, und: 1
    expect(rows).toEqual([
      { word: 'salz', count: 3 },
      { word: 'pfeffer', count: 2 },
      { word: 'mehr', count: 2 },
      { word: 'und', count: 1 },
    ]);
  });

  it('tokenisation: case-insensitive, punctuation splits, umlauts and digits inside runs survive', async () => {
    const node = await makeNode('SRCBOW2', 'bow2', {
      text: ['Größe-Straße', 'größe straße, Größe2!'],
    });
    await node.updated('UPD-SRCBOW2');
    await compute(node);
    let rows = await rowsOf('bow2');
    expect(rows.find((r) => r.word === 'größe')?.count).toBe(2);
    expect(rows.find((r) => r.word === 'straße')?.count).toBe(2);
    expect(rows.find((r) => r.word === 'größe2')?.count).toBe(1);
    // punctuation-only separators produce no ghost tokens
    expect(rows.find((r) => r.word === '-')).toBeUndefined();
    // é and other diacritics stay in the token
    const node2 = await makeNode('SRCBOW3', 'bow3', {
      text: ['tête à tête café', 'TÊTE'],
    });
    await node2.updated('UPD-SRCBOW3');
    await compute(node2);
    rows = await rowsOf('bow3');
    expect(rows.find((r) => r.word === 'tête')?.count).toBe(3);
    expect(rows.find((r) => r.word === 'à')?.count).toBe(1);
    expect(rows.find((r) => r.word === 'café')?.count).toBe(1);
  });

  it('output shape and order: word/count columns, descending count, ties first-appearance', async () => {
    const node = await makeNode('SRCBOW4', 'bow4', {
      line: ['b a', 'a c b', 'c'],
    });
    await node.updated('UPD-SRCBOW4');
    await compute(node);
    const rows = await rowsOf('bow4');
    // equal counts keep Map (first-appearance) order
    expect(rows.map((r) => r.word)).toEqual(['b', 'a', 'c']);
    const providers = await nodeProviders();
    const meta = await providers.getMeta('bow4');
    expect(meta.storagetype).toBe('dataframe');
  });

  it('descending counts put frequent words first', async () => {
    const node = await makeNode('SRCBOW5', 'bow5', {
      line: ['x x x', 'y y', 'z'],
    });
    await node.updated('UPD-SRCBOW5');
    await compute(node);
    const rows = await rowsOf('bow5');
    expect(rows.map((r) => [r.word, r.count])).toEqual([
      ['x', 3],
      ['y', 2],
      ['z', 1],
    ]);
  });

  it('column selection: configured column feeds the corpus, default first column', async () => {
    const node = await makeNode('SRCBOW6', 'bow6', {
      id: ['1', '2'],
      line: ['Apfel', 'Birne'],
    });
    await node.updated('UPD-SRCBOW6');
    await compute(node);
    // schema rebuild: text column select offered, default = first column (id)
    let opt = node.config.options.find((o: any) => o.id === 'textcol');
    expect(opt.value).toEqual(['id', 'line']);
    expect(opt.current).toBe('id');
    // select the text column explicitly (positional configure, app path)
    await compute(node, { textcol: 'line' });
    const rows = await rowsOf('bow6');
    expect(rows.find((r) => r.word === 'apfel')).toBeDefined();
    expect(rows.find((r) => r.word === 'birne')).toBeDefined();
  });

  it('optional stopword input: matching tokens removed case-insensitively, umlaut stopword works', async () => {
    const node = await makeNode('SRCBOWS', 'bows1', {
      line: ['Grüße aus Köln', 'Köln hat Größe', 'und Grüße'],
    });
    await node.updated('UPD-SRCBOWS');
    await compute(node);
    // seed + wire the stopword input on port B, then republish from B
    const providers = await nodeProviders();
    await providers.add('SRCSTOP', true);
    // 'GRÜẞE' (U+1E9E) lowercases to 'grüße' — case-insensitive umlaut match
    await providers.update('SRCSTOP', { stop: ['The', 'GRÜẞE', 'AUS'] }, { storagetype: 'dataframe' });
    node.msgOn('UPD-SRCSTOP', 'B');
    await node.updated('UPD-SRCSTOP');
    await new Promise((r) => setTimeout(r, DELAY));
    const rows = await rowsOf('bows1');
    expect(rows.find((r) => r.word === 'köln')?.count).toBe(2);
    expect(rows.find((r) => r.word === 'größe')?.count).toBe(1);
    expect(rows.find((r) => r.word === 'grüße')).toBeUndefined();
    expect(rows.find((r) => r.word === 'aus')).toBeUndefined();
  });

  it('stopword republish recomputes; unconnected B keeps the full bag', async () => {
    const node = await makeNode('SRCBOWS2', 'bows2', {
      line: ['Salz Pfeffer Salz', 'Pfeffer'],
    });
    await node.updated('UPD-SRCBOWS2');
    await compute(node);
    let rows = await rowsOf('bows2');
    expect(rows.find((r) => r.word === 'salz')?.count).toBe(2);
    // stopword input added later: filter applies without user action
    const providers = await nodeProviders();
    await providers.add('SRCSTOP2', true);
    await providers.update('SRCSTOP2', { stop: ['pfeffer'] }, { storagetype: 'dataframe' });
    node.msgOn('UPD-SRCSTOP2', 'B');
    await node.updated('UPD-SRCSTOP2');
    await new Promise((r) => setTimeout(r, DELAY));
    rows = await rowsOf('bows2');
    expect(rows.map((r) => r.word)).toEqual(['salz']);
    // stopword list REPLACES the previous one (not cumulative): 'salz' now
    // filtered, 'pfeffer' stays
    await providers.update('SRCSTOP2', { stop: ['salz'] }, { storagetype: 'dataframe' });
    node.updated('UPD-SRCSTOP2');
    await new Promise((r) => setTimeout(r, DELAY));
    rows = await rowsOf('bows2');
    expect(rows).toEqual([{ word: 'pfeffer', count: 2 }]);
  });

  it('multi-column stopword table: first column wins; pristine B source is skipped', async () => {
    const node = await makeNode('SRCBOWS3', 'bows3', {
      line: ['Apfel Birne', 'Birne'],
    });
    await node.updated('UPD-SRCBOWS3');
    await compute(node);
    const providers = await nodeProviders();
    // pristine second loader (registered item, but never published data):
    // must be skipped, not crash the compute
    await providers.add('SRCPRISTINE', true);
    node.msgOn('UPD-SRCPRISTINE', 'B');
    await node.updated('UPD-SRCPRISTINE');
    await new Promise((r) => setTimeout(r, DELAY));
    let rows = await rowsOf('bows3');
    expect(rows.find((r) => r.word === 'apfel')?.count).toBe(1);
    // filled stopword table with two columns: first column feeds the filter
    await providers.add('SRCSTOP3', true);
    await providers.update('SRCSTOP3', { word: ['Birne'], lang: ['de'] }, { storagetype: 'dataframe' });
    node.msgOn('UPD-SRCSTOP3', 'B');
    await node.updated('UPD-SRCSTOP3');
    await new Promise((r) => setTimeout(r, DELAY));
    rows = await rowsOf('bows3');
    expect(rows.map((r) => r.word)).toEqual(['apfel']);
  });

  it('empty or non-text input: empty word/count frame, no error', async () => {
    const node = await makeNode('SRCBOW7', 'bow7', { line: [] });
    await node.updated('UPD-SRCBOW7');
    await compute(node);
    let rows = await rowsOf('bow7');
    expect(rows).toEqual([]);
    const node2 = await makeNode('SRCBOW8', 'bow8', {
      num: [null, undefined],
    });
    await node2.updated('UPD-SRCBOW8');
    await compute(node2);
    rows = await rowsOf('bow8');
    expect(rows).toEqual([]);
  });

  it('B update before A (pristine corpus loader): deferred, no throw', async () => {
    const { BagOfWords } = await import('@/classes/BagOfWords');
    const providers = await nodeProviders();
    await providers.add('SRCPURESTOP', true);
    await providers.update('SRCPURESTOP', { stop: ['a'] }, { storagetype: 'dataframe' });
    const node: any = new BagOfWords('bows4', {});
    node.msgOn('UPD-SRCPURESTOP', 'B');
    await expect(node.updated('UPD-SRCPURESTOP')).resolves.toBeUndefined();
  });
});

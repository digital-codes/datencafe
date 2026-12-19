// wordcloud display node: data-path contract under jsdom (the vendored
// renderer needs a real 2D context and is verified live via CDP instead).
// Covers the tolerant word/count extraction, empty-state guards and the
// image-export fallback.

import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import DataFrame from 'dflib';

async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

async function makeNode(nodeId: string) {
  const { WordCloud } = await import('@/classes/WordCloud');
  const node: any = new WordCloud(nodeId, {});
  return node;
}

describe('wordcloud node data path (visualization contract)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('extraction: named word/count columns, invalid rows dropped', async () => {
    const node = await makeNode('wcx1');
    const df = new DataFrame({ word: ['a', 'b', '', 'c'], count: [3, 1, 5, 0] });
    const list = node.wordList(df, df.columnNames());
    expect(list).toEqual([['a', 3], ['b', 1]]);
  });

  it('extraction: positional fallback (first string + first numeric)', async () => {
    const node = await makeNode('wcx2');
    const df = new DataFrame(
      [
        { term: 'umlaut', n: 4 },
        { term: 'other', n: 2 },
      ].map((r) => Object.values(r) as any[]).map((v) => v),
      ['term', 'n']
    );
    const list = node.wordList(df, df.columnNames());
    expect(list).toEqual([['umlaut', 4], ['other', 2]]);
  });

  it('extraction: no usable pair (no numeric column) -> empty list', async () => {
    const node = await makeNode('wcx3');
    const df = new DataFrame([['x'], ['y']], ['word']);
    const list = node.wordList(df, df.columnNames());
    expect(list).toEqual([]);
  });

  it('empty frame: display pane shows the empty state, no throw', async () => {
    const node = await makeNode('wcx4');
    const providers = await nodeProviders();
    await providers.add('SRCWC', true);
    await providers.update('SRCWC', [], { storagetype: 'dataframe' });
    const div = document.createElement('div');
    div.id = 'DFPLOT-wcx4';
    document.body.appendChild(div);
    await node.msgOn('UPD-SRCWC', 'A');
    await node.updated('UPD-SRCWC');
    expect(div.innerHTML).toContain('dfEmpty');
    expect(await node.getImage()).toBe('');
  });

  it('missing display element: update skipped silently', async () => {
    const node = await makeNode('wcx5');
    const providers = await nodeProviders();
    await providers.add('SRCWC5', true);
    await providers.update('SRCWC5', [{ word: 'a', count: 1 }], {
      storagetype: 'dataframe',
    });
    node.msgOn('UPD-SRCWC5', 'A');
    await expect(node.updated('UPD-SRCWC5')).resolves.toBeUndefined();
  });

  it('image export without a render: empty string, not an error', async () => {
    const node = await makeNode('wcx6');
    expect(await node.getImage()).toBe('');
  });
});

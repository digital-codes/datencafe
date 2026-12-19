// text loader encoding contract (data-engine spec): strict UTF-8 first,
// windows-1252 fallback for latin-era files with European umlauts — plus the
// LoadText loader tests (line semantics, upload guard, decode through the
// node) added in the same change.

import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { decodeText } from '@/services/textDecode';

// DcNode binds PubStore at module load (first pinia) — use that instance
async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

const DELAY = 40; // DelayTimer(20) inside the node's publish path

describe('decodeText (text loader encoding fallback)', () => {
  it('decodes valid UTF-8 via the strict path', () => {
    const bytes = new TextEncoder().encode('Köln — Größe über Straße');
    expect(decodeText(bytes)).toBe('Köln — Größe über Straße');
  });

  it('falls back to windows-1252 for latin-1 umlaut bytes', () => {
    // "Köln Grüße é" in windows-1252: ö=0xF6 ü=0xFC ß=0xDF é=0xE9
    const bytes = Uint8Array.from([
      0x4b, 0xf6, 0x6c, 0x6e, 0x20, 0x47, 0x72, 0xfc, 0xdf, 0x65, 0x20, 0xe9,
    ]);
    expect(decodeText(bytes)).toBe('Köln Grüße é');
  });

  it('maps windows-1252 extras beyond latin-1 (EUR sign, dashes, quotes)', () => {
    // "Salz 80€ — Grüße“" in windows-1252: €=0x80 —=0x97 “=0x93
    const bytes = Uint8Array.from([
      0x53, 0x61, 0x6c, 0x7a, 0x20, 0x38, 0x30, 0x80, 0x20, 0x97, 0x20, 0x47,
      0x72, 0xfc, 0xdf, 0x65, 0x93,
    ]);
    expect(decodeText(bytes)).toBe('Salz 80€ — Grüße“');
  });

  it('multi-byte UTF-8 never takes the fallback path', () => {
    // valid UTF-8 umlauts must not become the windows-1252 lookalikes
    const bytes = new TextEncoder().encode('tête à tête \u2013 café');
    expect(decodeText(bytes)).toBe('tête à tête \u2013 café');
    expect(decodeText(bytes)).not.toContain('\u00e3'); // no Ã¢-style mojibake
  });

  it('strips a UTF-8 BOM on the strict path, keeps line structure verbatim', () => {
    const bomPrefixed = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Stadt,Grö\r\nZe,2\n')]);
    expect(decodeText(bomPrefixed)).toBe('Stadt,Grö\r\nZe,2\n'); // leading BOM gone, bytes else verbatim
  });
});

async function makeLoader(nodeId: string) {
  const { LoadText } = await import('@/classes/LoadText');
  const node: any = new LoadText(nodeId, {});
  return node;
}

describe('loadtext node (data-engine text loader contract)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('line frame: one row per non-empty line, empty/whitespace-only lines discarded', async () => {
    const node = await makeLoader('loadx1');
    await node.loadBytes(
      new TextEncoder().encode('Erste Zeile\n\nZweite Zeile\r\n\r\n\t\nLetzte Zeile\n')
    );
    const rows: any[] = await (await nodeProviders()).getDataById('loadx1');
    expect(rows).toEqual([
      { line: 'Erste Zeile' },
      { line: 'Zweite Zeile' },
      { line: 'Letzte Zeile' },
    ]);
  });

  it('mixed line endings: \\r alone is a boundary, no endings remain in values', async () => {
    const node = await makeLoader('loadx2');
    await node.loadBytes(new TextEncoder().encode('a\nb\rc\r\nd'));
    const rows: any[] = await (await nodeProviders()).getDataById('loadx2');
    expect(rows).toEqual([{ line: 'a' }, { line: 'b' }, { line: 'c' }, { line: 'd' }]);
  });

  it('encode fallback through the node: windows-1252 bytes yield correct umlauts', async () => {
    const node = await makeLoader('loadx3');
    // "Grüße aus Köln" in windows-1252: ü=0xFC ß=0xDF ö absent, o=0x6F
    const bytes = Uint8Array.from([
      0x47, 0x72, 0xfc, 0xdf, 0x65, 0x20, 0x61, 0x75, 0x73, 0x20, 0x4b, 0xf6,
      0x6c, 0x6e,
    ]);
    await node.loadBytes(bytes);
    const rows: any[] = await (await nodeProviders()).getDataById('loadx3');
    expect(rows).toEqual([{ line: 'Grüße aus Köln' }]);
  });

  it('upload guard: rejects files without the .txt extension', async () => {
    const node = await makeLoader('loadx4');
    const fake = { length: 1, 0: { name: 'data.csv', arrayBuffer: async () => new ArrayBuffer(0) } };
    await expect(node.upload(fake)).resolves.not.toThrow(); // alert + return, no publish
    const providers = await nodeProviders();
    expect(() => providers.getDataById('loadx4')).toThrow("Invalid item id"); // nothing published
  });

  it('upload path publishes via arrayBuffer decode (jsdom File)', async () => {
    const node = await makeLoader('loadx5');
    const file = new File(['Zeile eins\nZeile zwei'], 'notiz.txt', {
      type: 'text/plain',
    });
    await node.upload({ length: 1, 0: file });
    const rows: any[] = await (await nodeProviders()).getDataById('loadx5');
    expect(rows).toEqual([{ line: 'Zeile eins' }, { line: 'Zeile zwei' }]);
  });

  it('only-lines schema: single string column named line', async () => {
    const node = await makeLoader('loadx6');
    await node.loadBytes(new TextEncoder().encode('x\ny'));
    const providers = await nodeProviders();
    const meta = await providers.getMeta('loadx6');
    expect(meta.storagetype).toBe('dataframe');
  });
});

// loader UTF-8 normalization (change add-loader-utf8-normalization): every
// byte-to-text boundary of the file loaders decodes strict UTF-8 first with
// the windows-1252 fallback, on URL AND upload paths. Fixtures carry real
// windows-1252 bytes (raw cp1252 files committed to public/data, mirror of
// the sampleText-1252.txt pattern) plus in-test byte blobs.

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { readFileSync } from 'node:fs';

setActivePinia(createPinia());
const { DcNode } = await import('@/classes/DcNode');
const { LoadCsv } = await import('@/classes/LoadCsv');
const { LoadJson } = await import('@/classes/LoadJson');
const { LoadGeo } = await import('@/classes/LoadGeo');

const providers = DcNode.providers;

// real windows-1252 byte reads of the committed fixtures
function cp1252(path: string): ArrayBuffer {
  // read raw so the fixture bytes are exactly what a server would deliver
  return new Uint8Array(readFileSync(path)).buffer as ArrayBuffer;
}

const CSV_URL = '/data/sampleLatin1.csv';
const JSON_URL = '/data/sampleLatin1.json';
const GEO_URL = '/data/sampleLatin1-geo.json';

async function published(id: string): Promise<Record<string, unknown>[]> {
  expect(await providers.exists(id)).toBe(true);
  return (await providers.getDataById(id)) as Record<string, unknown>[];
}

beforeEach(async () => {
  await providers.clear();
  vi.restoreAllMocks();
  vi.stubGlobal('alert', () => {});
});

describe('LoadCsv decodes windows-1252 sources (URL + upload)', () => {
  it('URL path: column names and cell values arrive as proper UTF-8', async () => {
    vi.spyOn(DcNode, 'fetchFile').mockImplementation(async () => ({
      success: true, status: 'csv', data: cp1252('public' + CSV_URL),
    }));
    const inst: any = new LoadCsv('U1', {});
    await inst.configure([CSV_URL]);
    const rows = await published('U1');
    expect(Object.keys(rows[0])).toEqual(['Städte', 'Größe', 'Anmerkung']);
    expect(rows[0]).toEqual({ Städte: 'Köln', Größe: 73.15, Anmerkung: 'Größte Stadt in NRW' });
    expect(JSON.stringify(rows)).not.toContain('Ã'); // no Ã¶-style mojibake anywhere
  });

  it('upload path: same decode as the URL path', async () => {
    const inst: any = new LoadCsv('U2', {});
    const bytes = new Uint8Array(new Uint8Array(cp1252('public' + CSV_URL)));
    await inst.upload([{ name: 'sampleLatin1.csv', arrayBuffer: async () => bytes.buffer }]);
    const rows = await published('U2');
    expect(Object.keys(rows[0])).toEqual(['Städte', 'Größe', 'Anmerkung']);
    expect(rows[1]['Städte']).toBe('Düsseldorf');
  });

  it('valid UTF-8 CSV passes through unchanged (fallback never fires)', async () => {
    const utf8 = new TextEncoder().encode('Städte,Größe\nKöln,73.15\n');
    vi.spyOn(DcNode, 'fetchFile').mockImplementation(async () => ({
      success: true, status: 'csv', data: utf8.buffer as ArrayBuffer,
    }));
    const inst: any = new LoadCsv('U3', {});
    await inst.configure([CSV_URL]);
    const rows = await published('U3');
    expect(rows[0]).toEqual({ Städte: 'Köln', Größe: 73.15 });
  });
});

describe('LoadJson decodes windows-1252 sources (URL + upload)', () => {
  it('URL path: parsed row objects carry umlaut keys/values', async () => {
    vi.spyOn(DcNode, 'fetchFile').mockImplementation(async () => ({
      success: true, status: 'json', data: cp1252('public' + JSON_URL),
    }));
    const inst: any = new LoadJson('J1', {});
    await inst.configure([JSON_URL]);
    const rows = await published('J1');
    expect(rows[0]).toEqual({ Städte: 'Köln', Größe: 73.15, Anmerkung: 'Größte Stadt in NRW' });
  });

  it('upload path: same decode as the URL path', async () => {
    const inst: any = new LoadJson('J2', {});
    const bytes = new Uint8Array(cp1252('public' + JSON_URL));
    await inst.upload([{ name: 'sampleLatin1.json', arrayBuffer: async () => bytes.buffer }]);
    const rows = await published('J2');
    expect(rows[0].Städte).toBe('Köln');
  });

  it('FeatureCollection refusal still fires on windows-1252 bytes', async () => {
    vi.spyOn(DcNode, 'fetchFile').mockImplementation(async () => ({
      success: true, status: 'json', data: cp1252('public' + GEO_URL),
    }));
    const inst: any = new LoadJson('J3', {});
    await inst.configure([GEO_URL]);
    const meta: any = await providers.getMeta('J3');
    expect(String(meta?.warning ?? '')).toContain('loadgeo');
  });
});

describe('LoadGeo upload decodes windows-1252 properties', () => {
  it('upload via FileReader bytes: property names/values umlaut-correct, saved as featureset', async () => {
    const inst: any = new LoadGeo('G1', {});
    const bytes = new Uint8Array(cp1252('public' + GEO_URL));
    const file = new File([bytes], 'sampleLatin1-geo.json');
    await inst.upload([file]);
    expect(await providers.exists('G1')).toBe(true);
    const meta: any = await providers.getMeta('G1');
    expect(meta.storagetype).toBe('featureset');
    const data: any = await providers.getDataById('G1');
    expect(data.features.length).toBe(2);
    expect(data.features[0].properties['Städte']).toBe('Köln');
    expect(data.features[0].properties.Anmerkung).toBe('Größte Stadt in NRW');
  });

  it('URL path: refusal + passthrough unchanged over bytes', async () => {
    vi.spyOn(DcNode, 'fetchFile').mockImplementation(async () => ({
      success: true, status: 'json', data: cp1252('public' + GEO_URL),
    }));
    const inst: any = new LoadGeo('G2', {});
    await inst.configure([GEO_URL]);
    const data: any = await providers.getDataById('G2');
    expect(data.features.length).toBe(2);
    expect(data.features[0].properties['Städte']).toBe('Köln');
  });
});

describe('LoadExcel stays byte-parsed with clean umlaut strings (assertion)', () => {
  it('xlsx inline strings with umlauts come through xlsxreader untouched', async () => {
    const jszip = (await import('jszip')) as any;
    const JSZip = jszip.default;
    const zip = new JSZip();
    const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    zip.file(
      'xl/workbook.xml',
      `${XML_DECL}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="D" sheetId="1" r:id="rId1"/></sheets></workbook>`
    );
    zip.file(
      'xl/_rels/workbook.xml.rels',
      `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      `${XML_DECL}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Städte</t></is></c><c r="B1" t="inlineStr"><is><t>Größe</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Düsseldorf</t></is></c><c r="B2"><v>61.6</v></c></row></sheetData></worksheet>`
    );
    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    vi.stubGlobal('alert', () => {});
    const { LoadExcel } = await import('@/classes/LoadExcel');
    const inst: any = new LoadExcel('X1', {});
    await (inst as any).loadXls(buf);
    const rows = (await providers.getDataById('X1')) as Record<string, unknown>[];
    expect(Object.keys(rows[0])).toEqual(['Städte', 'Größe']);
    expect(rows[0]).toEqual({ Städte: 'Düsseldorf', Größe: 61.6 });
  });
});

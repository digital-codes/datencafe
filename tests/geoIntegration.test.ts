import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPinia, setActivePinia } from 'pinia';

// DcNode instantiates stores at module scope — Pinia must be active first
setActivePinia(createPinia());
const { DcNode } = await import('@/classes/DcNode');
const { LoadGeo } = await import('@/classes/LoadGeo');
const { GpCopy } = await import('@/classes/GpCopy');
const { GpMerge } = await import('@/classes/GpMerge');
const { GeoCreate } = await import('@/classes/GeoCreate');

// the shipped sample geojson (public/data/test-points.geojson), as an object
const SAMPLE_FC = JSON.parse(
  readFileSync(join(__dirname, '..', 'public/data/test-points.geojson'), 'utf-8'),
);

const providers = DcNode.providers;
function attach(inst: any, port: string, srcId: string) {
  inst.msgOn('UPD-' + srcId, port);
}
async function feed(id: string, data: unknown, storagetype = 'dataframe') {
  if (!(await providers.exists(id))) await providers.add(id, true);
  await providers.update(id, data, { storagetype, date: new Date().toISOString() });
}
const dataOf = async (id: string) => await providers.getDataById(id);

describe('geo node integration (LoadGeo chain)', () => {
  beforeEach(async () => {
    await providers.clear();
    vi.restoreAllMocks();
  });

  it('LoadGeo stores the parsed FeatureCollection from a fetched file', async () => {
    const spy = vi
      .spyOn(DcNode, 'fetchFile')
      // byte contract: TestFetch hands raw bytes, LoadGeo decodes + parses
      .mockResolvedValue({
        success: true,
        data: new TextEncoder().encode(JSON.stringify(SAMPLE_FC)).buffer as ArrayBuffer,
      });
    const inst: any = new LoadGeo('L1', {});
    await inst.load('/data/test-points.geojson');
    // jsdom's location.href makes the local url "http:/data/..." — the tail
    // identifies the fetch regardless of the prefix transformation
    const call = spy.mock.calls[0].map(String);
    expect(call[0].endsWith('/data/test-points.geojson')).toBe(true);
    expect(call[1]).toBe('json');
    expect(call[2]).toBe('L1');

    const fc = (await dataOf('L1')) as any;
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(3);
    expect(fc.features[0].geometry.type).toBe('Point');
    expect(fc.features[0].properties.name).toBe('Innenstadt');
    expect((await providers.getMeta('L1')).storagetype).toBe('featureset');
  });

  it('GpCopy on the loaded FC produces a NON-EMPTY table with the feature index', async () => {
    await feed('L1', SAMPLE_FC, 'featureset');
    const inst: any = new GpCopy('C1', {});
    attach(inst, 'A', 'L1');
    await inst.updated('UPD-L1');

    const rows = (await dataOf('C1')) as any[];
    expect(rows.length).toBe(3); // one row per feature — not empty
    expect(rows.map((r) => r.feature)).toEqual([0, 1, 2]);
    expect(rows.map((r) => r.name)).toEqual(['Innenstadt', 'Suedweststadt', 'Nordstadt']);
    expect(rows.every((r) => typeof r.einwohner === 'number')).toBe(true);
    const cols = Object.keys(rows[0]);
    expect(cols).toContain('name');
    expect(cols).toContain('einwohner');
    expect(cols).toContain('feature');
    expect((await providers.getMeta('C1')).storagetype).toBe('dataframe');
  });

  it('gpMerge merges the processed properties back into the collection', async () => {
    await feed('L1', SAMPLE_FC, 'featureset');
    // round trip: gpCopy → (vernacular process) → merge back on B
    await feed('C1', [
      { feature: 0, verdichtet: false },
      { feature: 1, verdichtet: true },
      { feature: 2, verdichtet: true },
    ]);
    const inst: any = new GpMerge('M1', {});
    attach(inst, 'A', 'L1');
    attach(inst, 'B', 'C1');
    await inst.updated('UPD-L1');

    const out = (await dataOf('M1')) as any;
    expect(out.type).toBe('FeatureCollection');
    expect(out.features.length).toBe(3);
    expect(out.features[0].properties.name).toBe('Innenstadt'); // original kept
    expect(out.features[0].properties.verdichtet).toBe(false); // new column
    expect(out.features[1].properties.verdichtet).toBe(true);
    expect((await providers.getMeta('M1')).storagetype).toBe('featureset');
  });

  it('geoCreate turns a processed frame + coordinates into a renderable point collection', async () => {
    // the "processing happened" frame (e.g. the gpCopy result + computed cols)
    await feed('S1', [
      { name: 'Innenstadt', feature: 0 },
      { name: 'Suedweststadt', feature: 1 },
    ]);
    await feed('S2', [
      { lat: 49.0069, lon: 8.4034 },
      { lat: 49.0234, lon: 8.4220 },
    ]);
    const inst: any = new GeoCreate('GC1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options.find((o: any) => o.id == 'lat').current = 'lat';
    inst.config.options.find((o: any) => o.id == 'lon').current = 'lon';
    await inst.updated('UPD-S1');

    const fc = (await dataOf('GC1')) as any;
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(2);
    for (const f of fc.features) {
      // point-map renderable per PointMap's expectations: Point geometry,
      // coordinates [lon, lat] in WGS84 range
      expect(f.geometry.type).toBe('Point');
      const [lon, lat] = f.geometry.coordinates;
      expect(lat).toBeGreaterThan(48);
      expect(lat).toBeLessThan(50);
      expect(lon).toBeGreaterThan(7);
      expect(lon).toBeLessThan(10);
      expect(typeof f.properties.name).toBe('string');
    }
    expect((await providers.getMeta('GC1')).storagetype).toBe('featureset');
  });
});

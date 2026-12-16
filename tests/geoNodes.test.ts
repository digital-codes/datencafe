import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

// DcNode instantiates stores at module scope — Pinia must be active first
setActivePinia(createPinia());
const { DcNode } = await import('@/classes/DcNode');
const { GeoCreate } = await import('@/classes/GeoCreate');
const { GpCopy } = await import('@/classes/GpCopy');
const { GpMerge } = await import('@/classes/GpMerge');

import { toWGS84 } from '@/services/geoCrs';

const providers = DcNode.providers;

// seed a provider entry and register a listening signal port on the instance
async function feed(id: string, data: unknown, storagetype = 'dataframe') {
  if (!(await providers.exists(id))) {
    await providers.add(id, true);
  }
  await providers.update(id, data, { storagetype, date: new Date().toISOString() });
}
function attach(inst: any, port: string, srcId: string) {
  // the public registration API: books the signal and binds the handler
  inst.msgOn('UPD-' + srcId, port);
}
const metaOf = async (id: string) => await providers.getDataById(id) as any;
// metadata is not directly exposed for reads in every build — read the store
// through the same static API the classes use
const metaOfStore = async (id: string) => await (providers as any).getMeta(id);

describe('geoCrs', () => {
  it('identity for WGS84', () => {
    expect(toWGS84(8.4, 49.0, 'EPSG:4326')).toEqual([8.4, 49.0]);
    expect(toWGS84(8.4, 49.0, undefined)).toEqual([8.4, 49.0]);
  });
  it('maps EPSG:25832 into the Karlsruhe WGS84 ballpark (LoadGeo parity)', () => {
    // Karlsruhe ~ (8.40, 49.00); the historical LoadGeo map is the same def
    const [lon, lat] = toWGS84(458792, 5431279, 'EPSG:25832');
    expect(lon).toBeGreaterThan(8.0);
    expect(lon).toBeLessThan(9.0);
    expect(lat).toBeGreaterThan(48.8);
    expect(lat).toBeLessThan(49.3);
  });
  it('unknown CRS falls back to identity', () => {
    expect(toWGS84(1, 2, 'EPSG:9999')).toEqual([1, 2]);
  });
});

describe('geoCreate', () => {
  beforeEach(async () => {
    await providers.clear();
  });

  const props = [
    { name: 'A', wert: 1 },
    { name: 'B', wert: 2 },
  ];
  const coords = [
    { lat: 49.0, lon: 8.4 },
    { lat: 48.99, lon: 8.41 },
  ];

  it('builds point features in row order with properties', async () => {
    await feed('S1', props);
    await feed('S2', coords);
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options.find((o: any) => o.id == 'lat').current = 'lat';
    inst.config.options.find((o: any) => o.id == 'lon').current = 'lon';
    await inst.updated('UPD-S1');

    const fc = (await metaOf('G1')) as any;
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(2);
    expect(fc.features[0].geometry.type).toBe('Point');
    expect(fc.features[0].geometry.coordinates).toEqual([8.4, 49.0]);
    expect(fc.features[0].properties).toEqual({ name: 'A', wert: 1 });
    expect((await metaOfStore('G1')).storagetype).toBe('featureset');
  });

  it('transforms input CRS to WGS84', async () => {
    await feed('S1', props);
    // a point ~8.4/49.0 mapped back from 25832 through the shared def:
    // round trip through proj4 must publish ~the same lon/lat
    await feed('S2', [ { lat: 5431279, lon: 458792 } ]);
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options.find((o: any) => o.id == 'lat').current = 'lat';
    inst.config.options.find((o: any) => o.id == 'lon').current = 'lon';
    inst.config.options.find((o: any) => o.id == 'crs').current = 'EPSG:25832';
    await inst.updated('UPD-S1');
    const fc = (await metaOf('G1')) as any;
    expect(fc.features[0].geometry.coordinates[0]).toBeGreaterThan(8.0);
    expect(fc.features[0].geometry.coordinates[1]).toBeGreaterThan(48.8);
  });

  it('row-count mismatch truncates and warns', async () => {
    await feed('S1', props);
    await feed('S2', coords.slice(0, 1));
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options.find((o: any) => o.id == 'lat').current = 'lat';
    inst.config.options.find((o: any) => o.id == 'lon').current = 'lon';
    await inst.updated('UPD-S1');
    const fc = (await metaOf('G1')) as any;
    expect(fc.features.length).toBe(1);
    expect((await metaOfStore('G1')).warning ?? '').toContain('differ');
  });

  it('non-numeric rows are skipped, valid rows still publish', async () => {
    await feed('S1', [
      ...props,
      { name: 'C', wert: 3 },
      { name: 'D', wert: 4 },
    ]);
    await feed('S2', [
      { lat: 'Breitengrad', lon: 'Längengrad' }, // units row
      { lat: 49.0, lon: 8.4 },
      { lat: 48.99, lon: 8.41 },
      { lat: 'nope', lon: 8.4 },
    ]);
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options.find((o: any) => o.id == 'lat').current = 'lat';
    inst.config.options.find((o: any) => o.id == 'lon').current = 'lon';
    await inst.updated('UPD-S1');
    const fc = (await metaOf('G1')) as any;
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(2);
    expect(fc.features[0].geometry.coordinates).toEqual([8.4, 49.0]);
    const warning = String((await metaOfStore('G1')).warning ?? '');
    expect(warning).toContain('skipped 2');
    expect(warning).toContain('rows: 0, 3');
  });

  it('all coordinates non-numeric: empty FeatureCollection + warning', async () => {
    await feed('S1', props);
    await feed('S2', [ { lat: 'nope', lon: 8.4 } ]);
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options.find((o: any) => o.id == 'lat').current = 'lat';
    inst.config.options.find((o: any) => o.id == 'lon').current = 'lon';
    await inst.updated('UPD-S1');
    const fc = (await metaOf('G1')) as any;
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features).toEqual([]);
    const warning = String((await metaOfStore('G1')).warning ?? '');
    expect(warning).toContain('no numeric coordinates');
  });

  it('null/empty coordinate cells are skipped (no Null Island points)', async () => {
    await feed('S1', [
      ...props,
      { name: 'C', wert: 3 },
      { name: 'D', wert: 4 },
    ]);
    await feed('S2', [
      { lat: 49.0, lon: 8.4 },
      { lat: null, lon: null },
      { lat: '', lon: '' },
      { lat: 48.99, lon: 8.41 },
    ]);
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options.find((o: any) => o.id == 'lat').current = 'lat';
    inst.config.options.find((o: any) => o.id == 'lon').current = 'lon';
    await inst.updated('UPD-S1');
    const fc = (await metaOf('G1')) as any;
    expect(fc.features.length).toBe(2);
    // no point may sit at (0,0): Number(null) === 0 used to slip through
    for (const f of fc.features) {
      expect(f.geometry.coordinates).not.toEqual([0, 0]);
    }
    const warning = String((await metaOfStore('G1')).warning ?? '');
    expect(warning).toContain('skipped 2');
  });

  it('unfed coordinates input warns with the same-source hint', async () => {
    await feed('S1', props);
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1'); // only port A
    await inst.updated('UPD-S1');
    const warning = String((await metaOfStore('G1')).warning ?? '');
    expect(warning).toContain('coordinates input (port B) missing');
    expect(warning).toContain('same source to both ports is fine');
  });

  it('unconfigured selects never guess column 0 (import path)', async () => {
    // a saved design with empty currents re-imported: the rebuild must keep
    // the selections EMPTY (before: colsCoords[0] — "ID" — silently mapped
    // as coordinates and produced a garbage map) and warn instead
    await feed('S1', props);
    const inst: any = new GeoCreate('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S1'); // same source on both ports
    // simulated imported config: selects never configured
    await inst.updated('UPD-S1');
    expect(inst.config.options.find((o: any) => o.id == 'lat').current).toBe('');
    expect(inst.config.options.find((o: any) => o.id == 'lat').value).toEqual(['name', 'wert']);
    expect(((await metaOf('G1')) as any)?.type ?? undefined).toBeUndefined(); // nothing published
    const warning = String((await metaOfStore('G1')).warning ?? '');
    expect(warning).toContain('coordinate columns not configured');
  });
});

describe('gpcopy', () => {
  beforeEach(async () => {
    await providers.clear();
  });

  it('extracts properties in feature order with the feature index column', async () => {
    const fc = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: {}, properties: { name: 'A', wert: 1 } },
        { type: 'Feature', geometry: {}, properties: { name: 'B' } },
      ],
    };
    await feed('S1', fc, 'featureset');
    const inst: any = new GpCopy('G1', {});
    attach(inst, 'A', 'S1');
    await inst.updated('UPD-S1');

    const rows = (await metaOf('G1')) as any[];
    expect(rows).toEqual([
      { feature: 0, name: 'A', wert: 1 },
      { feature: 1, name: 'B', wert: null },
    ]);
    expect((await metaOfStore('G1')).storagetype).toBe('dataframe');
  });

  it('suffixes the index column when a property collides', async () => {
    const fc = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: {}, properties: { feature: 'x' } },
      ],
    };
    await feed('S1', fc, 'featureset');
    const inst: any = new GpCopy('G1', {});
    attach(inst, 'A', 'S1');
    await inst.updated('UPD-S1');
    const rows = (await metaOf('G1')) as any[];
    expect(Object.keys(rows[0])).toContain('feature_2');
    expect(rows[0].feature_2).toBe(0);
  });

  it('rejects non-feature-collection input', async () => {
    await feed('S1', [{ a: 1 }]);
    const inst: any = new GpCopy('G1', {});
    attach(inst, 'A', 'S1');
    await inst.updated('UPD-S1');
    const pub = await metaOf('G1');
    expect(pub?.type ?? undefined).toBeUndefined();
  });
});

describe('gpmerge', () => {
  beforeEach(async () => {
    await providers.clear();
  });

  const fc = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: {}, properties: { name: 'A', wert: 1 } },
      { type: 'Feature', geometry: {}, properties: { name: 'B', wert: 2 } },
    ],
  };
  const rows = [
    { name: 'IGNORED', anzahl: 10 },
    { name: 'IGNORED', anzahl: 20 },
  ];

  it('merge keeps colliding feature values and adds new columns', async () => {
    await feed('S1', fc, 'featureset');
    await feed('S2', rows);
    const inst: any = new GpMerge('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    await inst.updated('UPD-S1');
    const out = (await metaOf('G1')) as any;
    expect(out.type).toBe('FeatureCollection');
    expect(out.features[0].properties).toEqual({ name: 'A', wert: 1, anzahl: 10 });
    expect(out.features[1].properties.anzahl).toBe(20);
    expect((await metaOfStore('G1')).storagetype).toBe('featureset');
  });

  it('overwrite replaces the properties object', async () => {
    await feed('S1', fc, 'featureset');
    await feed('S2', rows);
    const inst: any = new GpMerge('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    inst.config.options[0].current = 'overwrite';
    await inst.updated('UPD-S1');
    const out = (await metaOf('G1')) as any;
    expect(out.features[0].properties).toEqual({ name: 'IGNORED', anzahl: 10 });
  });

  it('rejects two feature collections and two dataframes (runtime guard)', async () => {
    await feed('S1', fc, 'featureset');
    await feed('S2', fc, 'featureset');
    const inst: any = new GpMerge('G1', {});
    attach(inst, 'A', 'S1');
    attach(inst, 'B', 'S2');
    await inst.updated('UPD-S1');
    expect((await metaOf('G1'))?.type ?? undefined).toBeUndefined();

    // both ports carry dataframes: feed rows via fresh sources
    await feed('S3', rows);
    await feed('S4', rows);
    const inst2: any = new GpMerge('G2', {});
    attach(inst2, 'A', 'S3');
    attach(inst2, 'B', 'S4');
    await inst2.updated('UPD-S3');
    expect((await metaOf('G2'))?.type ?? undefined).toBeUndefined();
  });
});

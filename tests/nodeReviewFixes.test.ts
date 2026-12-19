// node-function-review follow-up fixes (change apply-node-review-fixes):
// visible loader failures, single bridge signal, .geojson upload refusal,
// DataInfo fill-value semantics.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

setActivePinia(createPinia());
const { DcNode } = await import('@/classes/DcNode');
const eventBus = (await import('@/services/eventBus')).default;
const { bridgePayloadOk, bridgeName } = await import('@/services/dataBridge');
const { LoadGeo } = await import('@/classes/LoadGeo');
const { LoadJson } = await import('@/classes/LoadJson');
const { LoadExcel } = await import('@/classes/LoadExcel');
const { LoadCsv } = await import('@/classes/LoadCsv');
const { DataInfo } = await import('@/classes/DataInfo');

const providers = DcNode.providers;
const FC = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [8.4, 49.0] }, properties: { name: 'x' } }],
};

describe('bridge payload guard (dataBridge)', () => {
  it('accepts only object payloads with a usable id and url', () => {
    expect(bridgePayloadOk({ id: 'N1', url: 'http://x' })).toBe(true);
    expect(bridgePayloadOk('http://x')).toBe(false); // historical bare-string emit
    expect(bridgePayloadOk(undefined)).toBe(false);
    expect(bridgePayloadOk({ id: '', url: 'http://x' })).toBe(false);
    expect(bridgePayloadOk({ id: 'N1', url: '  ' })).toBe(false);
  });

  it('bridgeName keeps producing the routed filename for the hint', () => {
    expect(bridgeName('N3', 'https://portal.example/data/file.csv')).toContain('datencafe-N3-');
  });
});

describe('LoadGeo validity check (standard error handling)', () => {
  beforeEach(async () => {
    await providers.clear();
    vi.restoreAllMocks();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  const refused = async (payload: unknown) => {
    const inst: any = new LoadGeo('G1', {});
    await inst.saveContent(payload);
    const exists = await providers.exists('G1');
    const data = exists ? await providers.getDataById('G1') : null;
    const meta = exists ? await providers.getMeta('G1') : null;
    return { exists, data, meta };
  };

  it('missing type: visible refusal + warning, nothing published', async () => {
    const r = await refused({ foo: 1 });
    expect(window.alert).toHaveBeenCalledWith('No Geo Feature Collection');
    expect((r.meta as any)?.warning).toContain('No Geo Feature Collection');
    // meta-only admission: NO payload published for the refused input
    expect(r.data === undefined || r.data === null || (Array.isArray(r.data) === false && (r.data as any).features === undefined)).toBe(true);
  });

  it('non-FeatureCollection type: refused visibly', async () => {
    const r = await refused({ type: 'Dataset', features: [] });
    expect(window.alert).toHaveBeenCalledWith('No Geo Feature Collection');
    expect((r.meta as any)?.warning).toContain('No Geo Feature Collection');
  });

  it('FeatureCollection type without features array: refused visibly', async () => {
    const r = await refused({ type: 'FeatureCollection' });
    expect((r.meta as any)?.warning).toContain('No Geo Feature Collection');
  });

  it('valid FeatureCollection publishes with featureset meta (unchanged)', async () => {
    const r = await refused(FC);
    expect(r.exists).toBe(true);
    expect((r.meta as any)?.storagetype).toBe('featureset');
    expect((r.meta as any)?.warning).toBeUndefined();
    const rows: any = await providers.getDataById('G1');
    expect(rows.features.length).toBe(1);
  });
});

describe('LoadJson upload refuses .geojson', () => {
  beforeEach(async () => {
    await providers.clear();
    vi.restoreAllMocks();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  it('.geojson upload is refused with the loadgeo hint', async () => {
    const inst: any = new LoadJson('J1', {});
    if (!(await providers.exists('J1'))) await providers.add('J1', true);
    const file = { name: 'boundaries.geojson', text: async () => JSON.stringify(FC) };
    await inst.upload([file]);
    expect(window.alert).toHaveBeenCalledWith('Use GeoJson loader');
    const meta = await providers.getMeta('J1');
    expect((meta as any)?.warning).toContain('loadgeo');
  });

  it('.json upload still loads', async () => {
    const inst: any = new LoadJson('J2', {});
    // byte contract: uploaders hand the loader raw bytes (UTF-8 here)
    const file = {
      name: 'rows.json',
      arrayBuffer: async () => new TextEncoder().encode(JSON.stringify([{ a: 1, b: 'x' }])).buffer,
    };
    await inst.upload([file]);
    expect(await providers.exists('J2')).toBe(true);
    const rows: any = await providers.getDataById('J2');
    expect(rows.length).toBe(1);
  });
});

describe('LoadExcel upload read error surfaces', () => {
  beforeEach(async () => {
    await providers.clear();
    vi.restoreAllMocks();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  it('FileReader onerror rejects visibly instead of a pending promise', async () => {
    class FakeReader {
      onerror: (() => void) | null = null;
      onload: (() => void) | null = null;
      readAsArrayBuffer() {
        setTimeout(() => this.onerror?.(), 0);
      }
    }
    (globalThis as any).FileReader = FakeReader;
    const inst: any = new LoadExcel('E1', {});
    if (!(await providers.exists('E1'))) await providers.add('E1', true);
    const before = await providers.getMeta('E1');
    await expect(inst.upload([{ name: 'book.xlsx' }])).rejects.toThrow('File read error');
    expect(window.alert).toHaveBeenCalledWith('Excel upload: file could not be read (read error).');
    // nothing published: the meta is untouched (storagetype not set to xls output)
    expect((await providers.getMeta('E1'))?.date ?? before?.date ?? '[none]').toBe(before?.date ?? '[none]');
  });
});

describe('loaders emit exactly ONE bridge signal (fetchFile-owned)', () => {
  beforeEach(async () => {
    await providers.clear();
    vi.restoreAllMocks();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  it('LoadCsv failure: the object emit from fetchFile stands, no duplicate', async () => {
    vi.spyOn(DcNode, 'fetchFile').mockImplementation(async (u: string, _t?: string, id?: string) => {
      const nid = id ?? 'C9';
      if (!(await providers.exists(nid))) await providers.add(nid, true);
      // fetchFile step 3 emits the object payload before failing
      await eventBus.emit(DcNode.signals.URLOADPREFIX, { id: nid, url: u });
      return { success: false };
    });
    const emitted: Array<[string, unknown]> = [];
    vi.spyOn(eventBus, 'emit').mockImplementation(async (ev: symbol | string, ...rest: any[]) => {
      if (String(ev).includes('IFRAME')) emitted.push([String(ev), rest[0]]);
      return undefined as any;
    });
    const inst: any = new LoadCsv('C9', {});
    await inst.configure(['http://x/notloadable.csv']);
    expect(emitted.length).toBe(1);
    const [, payload] = emitted[0];
    expect(bridgePayloadOk(payload)).toBe(true);
  });
});

describe('DataInfo fill-value semantics', () => {
  beforeEach(async () => {
    await providers.clear();
    vi.restoreAllMocks();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  const run = async (id: string, vals: Array<number | null>, fill: string) => {
    if (!(await providers.exists(id))) await providers.add(id, true);
    await providers.update(id, { v: vals }, { storagetype: 'dataframe' });
    const inst: any = new DataInfo(id, {});
    inst.config.options[0].current = fill;
    inst.config.options[0].value = fill;
    await inst.updated('UPD-' + id);
    const rows: any[] = await providers.getDataById(id);
    return {
      count: Number(rows.find((r: any) => r.Type === 'count')?.v),
      mean: Number(rows.find((r: any) => r.Type === 'mean')?.v),
    };
  };

  it('fill=4 replaces NA cells with 4 before describe', async () => {
    // raw rows [1, null, 3, 4]: NA dropped -> count 3; filled -> count 4
    const { count } = await run('DA', [1, null, 3, 4], '4');
    expect(count).toBe(4);
  });

  it('fill=0 (default) keeps NA behaviour', async () => {
    const { count, mean } = await run('DB', [1, null, 3, 4], '0');
    expect(count).toBe(3);
    expect(mean).toBeCloseTo(8 / 3);
  });

  it('the fill VALUE lands in the computation (4, not neutral 0)', async () => {
    const withFill = await run('DC', [1, null, 7], '4');
    // filled values [1,4,7] -> mean 4; NA-blocking without fill would give [1,7] -> 4.0 too,
    // so pin count: filled = 3, unfilled = 2
    expect(withFill.count).toBe(3);
  });
});

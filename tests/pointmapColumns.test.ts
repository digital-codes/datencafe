import { describe, it, expect } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import chroma from 'chroma-js';

// PointMap (via DcNode → TestFetch) needs an active store at import time
setActivePinia(createPinia());
import {
  NONE,
  propertyKeys,
  optionValues,
  rebuildOptions,
  colourStrategy,
  colourFor,
  popupText,
} from '@/services/mapColumns';

const features = [
  { properties: { name: 'A', pop: 100 } },
  { properties: { name: 'B', pop: 500 } },
  { properties: { name: 'C', pop: 300 } },
  { properties: { name: 'D' } }, // no pop value
  { properties: { name: 'E', pop: 200 } },
];

const idxScale = () => chroma.scale(['#ff0000', '#0000ff']).domain([0, 5]);

describe('propertyKeys / rebuildOptions', () => {
  it('unions keys in first-seen order', () => {
    expect(propertyKeys(features)).toEqual(['name', 'pop']);
  });

  it('rebuild keeps still-valid selections and resets stale ones', () => {
    const rebuilt = rebuildOptions(
      [
        { id: 'color', current: 'pop' },
        { id: 'text1', current: 'vanished' },
        { id: 'text2', current: 'name' },
        { id: 'text3', current: '' },
      ],
      ['name', 'pop'],
    );
    expect(rebuilt.find((o) => o.id === 'color')!.current).toBe('pop');
    expect(rebuilt.find((o) => o.id === 'text1')!.current).toBe(NONE); // key gone
    expect(rebuilt.find((o) => o.id === 'text2')!.current).toBe('name');
    expect(rebuilt.find((o) => o.id === 'text3')!.current).toBe(NONE);
    // the value lists must carry the NEW keys (the raw "none" entry + both),
    // otherwise the config popover renders empty selects
    for (const o of rebuilt) {
      expect(o.value).toEqual(['-', 'name', 'pop']);
    }
    expect(rebuilt[0].id).toBe('color');
  });
});

describe('colourStrategy', () => {
  it('numeric-dominant column derives the min/max domain', () => {
    const st = colourStrategy(features, 'pop', idxScale()) as any;
    expect(st.mode).toBe('numeric');
    expect(st.min).toBe(100);
    expect(st.max).toBe(500);
  });

  it('categorical columns map distinct values', () => {
    const st = colourStrategy(features, 'name', idxScale()) as any;
    expect(st.mode).toBe('category');
  });

  it('single-valued and unset columns fall back to index parity', () => {
    const single = colourStrategy([{ properties: { pop: 7 } }, { properties: { pop: 7 } }], 'pop', idxScale()) as any;
    expect(single.mode).toBe('index');
    expect(colourStrategy(features, null, idxScale()).mode).toBe('index');
  });
});

describe('colourFor', () => {
  it('numeric: low value red-ish, high value blue-ish', () => {
    const st = colourStrategy(features, 'pop', idxScale()) as any;
    const low = colourFor(st, features[0], 'pop').stroke;
    const high = colourFor(st, features[1], 'pop').stroke;
    // chroma scale red->blue: higher value = higher blue channel
    const blue = (css: string) => Number(css.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/)![3]);
    expect(blue(high)).toBeGreaterThan(blue(low));
  });

  it('missing colour value renders neutral', () => {
    const st = colourStrategy(features, 'pop', idxScale()) as any;
    const neutral = colourFor(st, features[3], 'pop');
    expect(neutral.fill).toBe('#e8e8e8');
    expect(neutral.stroke).toBe('#999999');
  });
});

describe('popupText', () => {
  it('joins up to three selected columns', () => {
    const text = popupText(
      { name: 'A', pop: 100, extra: 'x' },
      ['name', 'pop', 'extra'],
      null,
    );
    expect(text).toBe('name: A<br>pop: 100<br>extra: x');
  });

  it('polygons append the colour column value after the text', () => {
    const text = popupText({ name: 'A', pop: 300 }, ['name'], 'pop');
    expect(text).toBe('name: A<br>pop: 300');
  });

  it('legacy fallbacks when nothing is selected', () => {
    expect(popupText({ NAME: 'X' }, [], null)).toBe('X');
    expect(popupText({ popupContent: 'PC' }, [], null)).toBe('PC');
    expect(popupText({ name: 'N' }, [], null)).toBe('N');
    expect(popupText({}, [], null)).toBeNull();
  });
});

describe('point map config round trip (0.8 mechanics)', () => {
  it('selected columns survive the node json() export', async () => {
    const { PointMap } = await import('@/classes/PointMap');
    const inst: any = new PointMap('MAP1', {});
    inst.config.options.find((o: any) => o.id === 'color').current = 'pop';
    inst.config.options.find((o: any) => o.id === 'text1').current = 'name';
    inst.configured = true;
    const json = inst.json();
    expect(json.classname).toBe('pointmap');
    expect(json.config.options.find((o: any) => o.id === 'color').current).toBe('pop');
    expect(json.config.options.find((o: any) => o.id === 'text1').current).toBe('name');
    // import path: the restored document carries the same selections and
    // WorkFlow marks the node configured (options.length > 0)
    expect(json.config.options.length).toBe(4);
  });
});

describe('featureBounds (map auto-centre)', () => {
  it('bounds cover all point coordinates', async () => {
    const { featureBounds } = await import('@/services/mapColumns');
    const box = featureBounds([
      { geometry: { type: 'Point', coordinates: [8.4, 49.0] } },
      { geometry: { type: 'Point', coordinates: [8.2, 48.8] } },
      { geometry: { type: 'Point', coordinates: [8.6, 49.2] } },
    ]);
    expect(box).toEqual({ south: 48.8, west: 8.2, north: 49.2, east: 8.6 });
  });

  it('polygon and multipolygon vertices extend the box', async () => {
    const { featureBounds } = await import('@/services/mapColumns');
    const box = featureBounds([
      { geometry: { type: 'Point', coordinates: [8.4, 49.0] } },
      { geometry: { type: 'Polygon', coordinates: [[[8.0, 48.5], [8.1, 48.5], [8.1, 48.6], [8.0, 48.5]]] } },
      { geometry: { type: 'MultiPoint', coordinates: [[9.0, 49.5], [7.5, 48.9]] } },
    ]);
    expect(box).toEqual({ south: 48.5, west: 7.5, north: 49.5, east: 9.0 });
  });

  it('non-finite coordinates are skipped and empty input yields null', async () => {
    const { featureBounds } = await import('@/services/mapColumns');
    expect(featureBounds([])).toBeNull();
    expect(featureBounds([{ geometry: { type: 'Point', coordinates: ['Breitengrad', NaN] } }])).toBeNull();
  });
});

describe('point map auto-centre (stub-map render)', () => {
  const FC2 = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [8.4, 49.0] }, properties: { name: 'A' } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [8.6, 49.2] }, properties: { name: 'B' } },
    ],
  };
  const FC1 = {
    type: 'FeatureCollection',
    features: [FC2.features[0]],
  };

  async function feed(id: string, data: unknown) {
    const { DcNode } = await import('@/classes/DcNode');
    const providers = (DcNode as any).providers;
    if (!(await providers.exists(id))) await providers.add(id, true);
    await providers.update(id, data, { storagetype: 'featureset', date: new Date().toISOString() });
  }

  it('fits the bounding box once per new collection, not on re-renders', async () => {
    const { DcNode, DcNode: _D } = await import('@/classes/DcNode');
    const { PointMap } = await import('@/classes/PointMap');
    await feed('FITSRC', FC2);
    const inst: any = new PointMap('MAPFIT', {});
    const fits: any[] = [];
    const fakeMap: any = {
      getContainer: () => ({ isConnected: true }),
      removeLayer: () => {},
      addLayer: () => {},
      fitBounds: (b: any, o: any) => fits.push({ b, o }),
    };
    inst.map = fakeMap;
    inst.refreshTiles = async () => {}; // no tiles under the stub
    const div = document.createElement('div');
    div.id = (DcNode as any).pre.PLOTPREFIX + 'MAPFIT';
    document.body.appendChild(div);

    await inst.updated('UPD-FITSRC');
    expect(fits.length).toBe(1);
    // the box covers the two POIs (Rastatt region), with padding and a cap
    const box = JSON.parse(JSON.stringify(fits[0].b._southWest));
    expect(box.lat).toBeCloseTo(49.0, 5);
    expect(box.lng).toBeCloseTo(8.4, 5);
    expect(fits[0].o.maxZoom).toBe(14);

    // re-render with the SAME set (configure): view is left alone
    await inst.updated('UPD-FITSRC');
    expect(fits.length).toBe(1);

    // a NEW collection (changed feature count) re-fits
    await feed('FITSRC', FC1);
    await inst.updated('UPD-FITSRC');
    expect(fits.length).toBe(2);
    div.remove();
  });
});

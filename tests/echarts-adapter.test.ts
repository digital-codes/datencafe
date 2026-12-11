// unit tests for the ECharts adapter (option building, histogram binning,
// theme presets) — pure functions only, no chart instance needed

import { describe, it, expect, beforeEach } from 'vitest';
import {
  applyTheme,
  chartTheme,
  deepMerge,
  histogramBins,
  histogramBinLabel,
  buildHistogramSeries,
} from '@/services/echarts';
import { TILE_SOURCES, tileLayerConfig, DEFAULT_TILE_INDEX } from '@/services/mapTiles';
import lineTile from '@/assets/charts/line.json';
import barTile from '@/assets/charts/bar.json';
import scatterTile from '@/assets/charts/scatter.json';
import histoTile from '@/assets/charts/histogram.json';
import themePresets from '@/assets/charts/themePresets.json';
import de from '@/locales/de.json';
import en from '@/locales/en.json';

// ---------------------------------------------------------------------------
// histogram binning

describe('histogramBins', () => {
  it('empty input yields no bins (empty-data edge case)', () => {
    expect(histogramBins([])).toEqual([]);
  });

  it('non-numeric input yields no bins, not a crash', () => {
    expect(histogramBins(['a', 'b'] as unknown as number[])).toEqual([]);
  });

  it('a single value produces exactly one bin with all values', () => {
    const bins = histogramBins([5]);
    expect(bins.length).toBe(1);
    expect(bins[0].from).toBe(5);
    expect(bins[0].count).toBe(1);
  });

  it('all-equal values collapse into one bin', () => {
    const bins = histogramBins([2, 2, 2, 2]);
    expect(bins.length).toBe(1);
    expect(bins[0].count).toBe(4);
  });

  it('NaN values are dropped, others preserved', () => {
    const bins = histogramBins([1, NaN, 2, 3]);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(3);
  });

  it('bins cover the whole data range and count totals', () => {
    const data = Array.from({ length: 50 }, (_, i) => i); // 0..49
    const bins = histogramBins(data);
    expect(bins.length).toBeGreaterThanOrEqual(2);
    expect(bins[0].from).toBe(0);
    expect(bins[bins.length - 1].to).toBe(49);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(50);
  });

  it('counts are contiguous intervals with no gaps or overlaps', () => {
    const data = [1.5, 2.5, 2.6, 3.7, 5.1, 5.9, 8.0, 9.4, 12.3, 14.9];
    const bins = histogramBins(data);
    for (let i = 1; i < bins.length; i++) {
      expect(bins[i - 1].to).toBeCloseTo(bins[i].from, 10);
    }
  });

  it('label brackets the bin range with two decimals', () => {
    expect(histogramBinLabel({ from: 1, to: 2, count: 7 })).toBe('[1.00, 2.00)');
  });

  it('buildHistogramSeries carries midpoint ticks + the bin range for the tooltip', () => {
    const series = buildHistogramSeries('Grades', [
      { from: 1, to: 2, count: 3 },
      { from: 2, to: 3.5, count: 5 },
    ]);
    expect(series.name).toBe('Grades');
    expect(series.type).toBe('bar');
    // tick = bin midpoint (short, separable), extra element = full range
    expect(series.data?.[0]).toEqual({ value: ['1.5', 3, '[1.00, 2.00)'] });
    expect(series.data?.[1]).toEqual({ value: ['2.8', 5, '[2.00, 3.50)'] });
  });
});

// ---------------------------------------------------------------------------
// theme presets + option building

describe('chartTheme presets', () => {
  it('light preset is delivered without the dark class', () => {
    document.body.classList.remove('dark');
    const theme = chartTheme(false);
    expect(theme.dark).toBe(false);
    expect(theme.option.color?.[0]).toBe(themePresets.light.color?.[0]);
  });

  it('dark preset is delivered with dark forced', () => {
    const theme = chartTheme(true);
    expect(theme.dark).toBe(true);
    expect(theme.option.color?.[0]).toBe(themePresets.dark.color?.[0]);
  });

  it('body.dark class selects the dark preset', () => {
    document.body.classList.add('dark');
    const theme = chartTheme();
    expect(theme.dark).toBe(true);
    document.body.classList.remove('dark');
    const light = chartTheme();
    expect(light.dark).toBe(false);
  });
});

describe('applyTheme option building', () => {
  it('theme styling is added while the option data wins', () => {
    const theme = chartTheme(false);
    const option = {
      xAxis: { type: 'category', data: ['a', 'b'] },
      yAxis: { type: 'value' },
      series: [{ name: 'col', type: 'line', data: [1, 2] }],
    };
    const themed = applyTheme(option as never, theme) as Record<string, any>;

    // data preserved
    expect(themed.xAxis.data).toEqual(['a', 'b']);
    expect(themed.series).toHaveLength(1);
    expect(themed.series[0].data).toEqual([1, 2]);
    // theme styling merged in
    expect(themed.textStyle.color).toBe(theme.option.textStyle?.color);
    expect(themed.xAxis.axisLine.lineStyle.color).toBe(
      (theme.option.xAxis?.axisLine as any)?.lineStyle?.color
    );
    expect(themed.yAxis.splitLine.lineStyle.color).toBe(
      (theme.option.yAxis?.splitLine as any)?.lineStyle?.color
    );
  });

  it('axis arrays receive the theme per element (empty axes edge case)', () => {
    const theme = chartTheme(true);
    const option = { xAxis: [{ type: 'category' }, { type: 'value' }] };
    const themed = applyTheme(option as never, theme) as Record<string, any>;
    expect(Array.isArray(themed.xAxis)).toBe(true);
    expect(themed.xAxis).toHaveLength(2);
    for (const ax of themed.xAxis) {
      expect(ax.axisLine.lineStyle.color).toBe(
        (theme.option.xAxis?.axisLine as any)?.lineStyle?.color
      );
    }
  });

  it('option without axes gets the theme axis fragment (empty-data chart)', () => {
    const theme = chartTheme(false);
    const option = { series: [] as unknown[] };
    const themed = applyTheme(option as never, theme) as Record<string, any>;
    expect(themed.series).toEqual([]);
    expect(themed.xAxis.axisLine).toBeDefined();
    expect(themed.yAxis.splitLine).toBeDefined();
  });

  it('user colours override the theme palette', () => {
    const theme = chartTheme(false);
    const option = { color: ['#123456'] };
    const themed = applyTheme(option as never, theme) as Record<string, any>;
    expect(themed.color).toEqual(['#123456']);
  });

  it('deepMerge replaces arrays and merges nested objects', () => {
    const merged = deepMerge({ a: { b: 1, c: 2 }, list: [1, 2] }, { a: { b: 9 }, list: [3] });
    expect(merged).toEqual({ a: { b: 9, c: 2 }, list: [3] });
  });
});

// ---------------------------------------------------------------------------
// tile configs (klimaDashboard pattern)

describe('per-tile chart configs', () => {
  const tiles = [
    ['line', lineTile],
    ['bar', barTile],
    ['scatter', scatterTile],
    ['histogram', histoTile],
  ] as const;

  it.each(tiles)('%s config carries i18n keys present in both locales', (_id, tile) => {
    for (const locale of [de, en]) {
      const charts = locale.charts as Record<string, any>;
      expect(charts[tile.id]).toBeDefined();
      const [section, key] = (tile.titleKey as string).split('.').slice(1) as [string, string];
      expect(charts[section][key]).toBeTypeOf('string');
      const [ySection, yKey] = (tile.ylabelKey as string).split('.').slice(1) as [string, string];
      expect(charts[ySection][yKey]).toBeTypeOf('string');
    }
  });

  it.each(tiles)('%s config names a valid series type', (_id, tile) => {
    expect(['line', 'bar', 'scatter']).toContain(tile.series.type);
  });

  it('histogram tile declares binned bar series', () => {
    expect(histoTile.series.type).toBe('bar');
    expect(histoTile.series.binned).toBe(true);
  });

  it('theme presets cover light and dark with a palette', () => {
    expect(themePresets.light.color?.length).toBeGreaterThan(0);
    expect(themePresets.dark.color?.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// map tile configuration

describe('mapTiles config', () => {
  it('exposes the OSM and BKG sources with attribution', () => {
    const names = TILE_SOURCES.map((s) => s.name);
    expect(names).toContain('osm');
    expect(names).toContain('BaseMapDE');
    for (const source of TILE_SOURCES) {
      expect(source.attribution.length).toBeGreaterThan(0);
      expect(source.url).toContain('{z}');
    }
  });

  it('default tile is the BKG basemapde (index parity with plotly map)', () => {
    expect(TILE_SOURCES[DEFAULT_TILE_INDEX].name).toBe('BaseMapDE');
  });

  it('proxy token rewrites the url to the same-origin tile proxy', () => {
    const cfg = tileLayerConfig(DEFAULT_TILE_INDEX, { token: 'tok123', hostname: 'localhost' });
    expect(cfg.url).toBe('http://localhost:9000/php/tileProxy.php?token=tok123&z={z}&x={x}&y={y}');
  });

  it('non-localhost deployment uses the absolute proxy path', () => {
    const cfg = tileLayerConfig(0, { token: 'tok123', hostname: 'datencafe.example.org' });
    expect(cfg.url).toBe('/php/tileProxy.php?token=tok123&z={z}&x={x}&y={y}');
  });

  it('no proxy returns the public template with CORS-safe imaging', () => {
    const cfg = tileLayerConfig();
    expect(cfg.url).toBe(TILE_SOURCES[DEFAULT_TILE_INDEX].url);
    expect(cfg.attribution).toBe(TILE_SOURCES[DEFAULT_TILE_INDEX].attribution);
    expect(cfg.crossOrigin).toBe('anonymous');
  });
});

// ---------------------------------------------------------------------------
// numeric column pick (advanced charts) — DcNode spins up pinia stores at
// module load, so import it after an active pinia exists

import { createPinia, setActivePinia } from 'pinia';

describe('pickNumericCol (advanced chart column fallback)', () => {
  let pickNumericCol: typeof import('@/classes/DcNode')['pickNumericCol'];

  beforeEach(async () => {
    setActivePinia(createPinia());
    ({ pickNumericCol } = await import('@/classes/DcNode'));
  });
  const ctypes = ['float32', 'float32', 'string']; // randomgen: COL1, COL2, TCOL1

  it('keeps a numeric selection', () => {
    expect(pickNumericCol(ctypes, 0)).toBe(0);
    expect(pickNumericCol(ctypes, 1)).toBe(1);
  });

  it('falls back from a text column to the first numeric one', () => {
    expect(pickNumericCol(ctypes, 2)).toBe(0);
  });

  it('keeps x and y on different columns', () => {
    expect(pickNumericCol(ctypes, 0, 0)).toBe(1); // x taken -> y falls to next numeric
  });

  it('handles stale selections (-1) without throwing', () => {
    expect(pickNumericCol(ctypes, -1)).toBe(0);
    expect(pickNumericCol(ctypes, -1, 0)).toBe(1);
  });

  it('handles out-of-range selections', () => {
    expect(pickNumericCol(ctypes, 99)).toBe(0);
  });

  it('text-only frame keeps the clamped selection (caller guards empties)', () => {
    expect(pickNumericCol(['string', 'string'], 1)).toBe(1);
    expect(pickNumericCol(['string', 'string'], -1)).toBe(0);
  });
});

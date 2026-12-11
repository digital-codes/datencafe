// chart nodes must feed the configured columns into the ECharts option —
// verified on the option payload the adapter receives (not on pixels).
// echarts/core is mocked because jsdom has no canvas.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const setOption = vi.fn();
const fakeInstance = {
  setOption,
  resize: vi.fn(),
  getDataURL: vi.fn(() => 'data:image/png;base64,fake'),
  dispose: vi.fn(),
};

vi.mock('echarts/core', () => ({
  use: vi.fn(),
  init: vi.fn(() => fakeInstance),
  getInstanceByDom: vi.fn(() => fakeInstance),
}));

import lineTile from '@/assets/charts/line.json';
import histoTile from '@/assets/charts/histogram.json';

// jsdom has no ResizeObserver; the adapter subscribes one per chart element
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
    ResizeObserverStub;
}

// DcNode binds PubStore at module load (first pinia) — use that instance
async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

const DIV = 'DFPLOT-opttest1';

async function makeLineWithStore(data: Record<string, unknown[]>) {
  const { LinePlot } = await import('@/classes/LinePlot');
  const providers = await nodeProviders();
  if (!(await providers.exists('OPTSRC'))) {
    await providers.add('OPTSRC', true);
  }
  await providers.update('OPTSRC', data, { storagetype: 'dataframe' });
  const node: any = new LinePlot('opttest1', {});
  node.configured = true;
  node.config = {
    pop: 'mixed',
    options: [
      { id: 'xaxis', type: 'string', label: 'X-Axis', select: true, value: [], current: 'TCOL1' },
    ],
  };
  node.msgOn('UPD-OPTSRC', 'A');
  return node;
}

describe('chart option payload follows the node configuration', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    setOption.mockClear();
    let div = document.getElementById(DIV);
    if (div === null) {
      div = document.createElement('div');
      div.id = DIV;
      document.body.appendChild(div);
    }
    div.innerHTML = '';
  });

  it('lineplot: default (unconfigured columns) uses the last column and marks x in the option', async () => {
    const { lastChartOption } = await import('@/services/echarts');
    const node = await makeLineWithStore({
      TCOL1: ['a', 'b', 'c'],
      COL1: [1.234, 2.345, 3.456],
      COL2: [4.567, 5.678, 6.789],
    });
    await node.updated('UPD-OPTSRC', 1);
    await new Promise((r) => setTimeout(r, 40));

    const option: any = lastChartOption(document.getElementById(DIV));
    expect(option).not.toBeNull();
    expect(option.xAxis.type).toBe('category');
    expect(option.xAxis.data).toEqual(['a', 'b', 'c']); // TCOL1 categories
    expect(option.xAxis.name).toBe('TCOL1');
    // name is middle-anchored so it never clips at the right canvas edge
    expect(option.xAxis.nameLocation).toBe('middle');
    expect(option.xAxis.axisLabel.hideOverlap).toBe(true);
    // series = everything except x, float32 columns keep the toFixed(2) format
    expect(option.series.map((s: any) => s.name)).toEqual(['COL1', 'COL2']);
    expect(option.series[0].type).toBe('line');
    expect(option.series[0].data[0]).toBe('1.23');
  });

  it('lineplot: configure() switches the x column -> option axes/data/series follow', async () => {
    const { lastChartOption } = await import('@/services/echarts');
    const node = await makeLineWithStore({
      TCOL1: ['a', 'b', 'c'],
      COL1: [1.234, 2.345, 3.456],
      COL2: [4.567, 5.678, 6.789],
    });
    await node.updated('UPD-OPTSRC', 1);
    await node.configure(JSON.stringify(['COL2']));
    await new Promise((r) => setTimeout(r, 40));

    const option: any = lastChartOption(document.getElementById(DIV));
    expect(option.xAxis.name).toBe('COL2');
    expect(option.xAxis.data).toEqual([4.567, 5.678, 6.789]);
    expect(option.series.map((s: any) => s.name)).toEqual(['TCOL1', 'COL1']);
    // the selection survives in the node config for the popover
    expect(node.config.options[0].current).toBe('COL2');

    await node.configure(JSON.stringify(['COL1']));
    const option2: any = lastChartOption(document.getElementById(DIV));
    expect(option2.xAxis.name).toBe('COL1');
    expect(option2.xAxis.data).toEqual([1.234, 2.345, 3.456]);
  });

  it('lineplot: Vuestic {text,value} option objects (as saved by the ui) drive the x axis', async () => {
    const { lastChartOption } = await import('@/services/echarts');
    const node = await makeLineWithStore({
      TCOL1: ['a', 'b', 'c'],
      COL1: [1.2, 2.3, 3.4],
      COL2: [4.5, 5.6, 6.7],
      COL3: [7.8, 8.9, 9.1],
    });
    await node.updated('UPD-OPTSRC', 1);
    // the popover payload the user's export shows: object-shaped currents
    // ...closed via the popover: JSON payload with object currents
    await node.configure(JSON.stringify([{ text: 'COL3', value: 'COL3' }]));
    await new Promise((r) => setTimeout(r, 40));

    const option: any = lastChartOption(document.getElementById(DIV));
    expect(option.xAxis.name).toBe('COL3');
    expect(option.xAxis.data).toEqual([7.8, 8.9, 9.1]);
    expect(option.series.map((s: any) => s.name)).toEqual(['TCOL1', 'COL1', 'COL2']);
    // and the node config stores the plain scalar again
    expect(node.config.options[0].current).toBe('COL3');
  });

  it('histoplot: binned bar series over the configured numeric column', async () => {
    const { HistoPlot } = await import('@/classes/HistoPlot');
    const { lastChartOption } = await import('@/services/echarts');
    const providers = await nodeProviders();
    await providers.update('OPTSRC', {
      TCOL1: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      COL1: [1, 2, 3, 4, 5, 6, 7, 8],
      COL2: [11, 12, 13, 14, 15, 16, 17, 18],
    }, { storagetype: 'dataframe' });
    const node: any = new HistoPlot('opttest1', {});
    node.configured = true;
    node.config = {
      pop: 'mixed',
      options: [
        { id: 'xaxis', type: 'string', label: 'X-Axis', select: true, value: [], current: 'COL1' },
      ],
    };
    node.msgOn('UPD-OPTSRC', 'A');
    await node.updated('UPD-OPTSRC', 1);
    await new Promise((r) => setTimeout(r, 40));

    const option: any = lastChartOption(document.getElementById(DIV));
    expect(option.series).toHaveLength(1);
    expect(option.series[0].type).toBe(histoTile.series.type); // 'bar'
    expect(option.series[0].data.length).toBeGreaterThan(0);
    // counts land in value[1]; ticks are short midpoints; ranges for tooltips
    expect(
      option.series[0].data.reduce((s: number, d: any) => s + d.value[1], 0)
    ).toBe(8);
    expect(option.series[0].data[0].value[2]).toMatch(/^\[\d+\.\d+, \d+\.\d+\)$/);
    expect(option.xAxis.name).toBe('COL1');
    // the category axis carries the midpoint ticks
    expect(option.xAxis.data).toEqual(
      option.series[0].data.map((d: any) => d.value[0])
    );
  });

  it('stored config currents survive the specs-driven rebuild (restoreCurrents)', async () => {
    const { LinePlot } = await import('@/classes/LinePlot');
    const { lastChartOption } = await import('@/services/echarts');
    const providers = await nodeProviders();
    await providers.update('OPTSRC', {
      TCOL1: ['a', 'b', 'c'],
      COL1: [1, 2, 3],
      COL2: [4, 5, 6],
    }, { storagetype: 'dataframe' });
    const node: any = new LinePlot('opttest1', {});
    node.configured = true; // e.g. activated from a stored design
    node.config = {
      pop: 'mixed',
      options: [
        { id: 'xaxis', type: 'string', label: 'X-Axis', select: true, value: [], current: 'COL1' },
      ],
    };
    node.msgOn('UPD-OPTSRC', 'A');
    await node.updated('UPD-OPTSRC', 1);
    await node.updated('UPD-OPTSRC', 2);
    await new Promise((r) => setTimeout(r, 40));

    // first updated() rebuilds the option list; the stored current must win
    expect(node.config.options[0].current).toBe('COL1');
    const option: any = lastChartOption(document.getElementById(DIV));
    expect(option.xAxis.name).toBe('COL1');
    expect(option.xAxis.data).toEqual([1, 2, 3]);
    expect(option.series.map((s: any) => s.name)).toEqual(['TCOL1', 'COL2']);
  });
});

// tile sanity for the tiles used above
describe('tile configs used in option tests', () => {
  it('line/histogram tiles carry series types', () => {
    expect(lineTile.series.type).toBe('line');
    expect(histoTile.series.type).toBe('bar');
  });
});

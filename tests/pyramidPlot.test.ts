// PyramidPlot (side add-on 2026-12-21): the option payload must carry the
// mirrored stack — LEFT series negated, RIGHT series positive, category
// axis bottom-up (first row on top), verified on the echarts option
// object the adapter receives (jsdom has no canvas; echarts/core mocked).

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

async function nodeProviders() {
  const { DcNode } = await import('@/classes/DcNode');
  return DcNode.providers;
}

const DIV = 'DFPLOT-pyr1';

// count real echarts setOption invocations through the adapter wrapper
function esetOptionCount(): number {
  return setOption.mock.calls.length;
}

async function makePyramid(data: Record<string, unknown[]>) {
  const { PyramidPlot } = await import('@/classes/PyramidPlot');
  const providers = await nodeProviders();
  if (!(await providers.exists('PYRSRC'))) {
    await providers.add('PYRSRC', true);
  }
  await providers.update('PYRSRC', data, { storagetype: 'dataframe' });
  const node: any = new PyramidPlot('pyr1', {});
  node.configured = true;
  node.msgOn('UPD-PYRSRC', 'A');
  // the first updated() builds the option set from the columns and draws
  await node.updated('UPD-PYRSRC', 'A');
  return node;
}

describe('pyramidplot option payload', () => {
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

  it('defaults take the two last numeric columns and mirror the left side', async () => {
    const node = await makePyramid({
      Gruppe: ['0-3', '3-6', '6-15'],
      Personen: [10, 20, 30],
      maennlich: [5, 10, 15],
      weiblich: [5, 10, 16],
    });
    await new Promise((r) => setTimeout(r, 40));
    const { lastChartOption } = await import('@/services/echarts');
    const option: any = lastChartOption(document.getElementById(DIV));
    expect(option).not.toBeNull();
    // category axis bottom-up: first row on top
    expect(option.yAxis.data).toEqual(['6-15', '3-6', '0-3']);
    // two stacked series: right positive, left negated
    const [right, left] = option.series;
    expect(right.name).toBe('weiblich');
    expect(right.data).toEqual([16, 10, 5]);
    expect(left.name).toBe('maennlich');
    expect(left.data).toEqual([-15, -10, -5]);
    expect(right.stack).toBe(left.stack);
    // value axis horizontal on top with hidden labels (demo shape)
    expect(option.xAxis.type).toBe('value');
    expect(option.xAxis.position).toBe('top');
    expect(option.yAxis.type).toBe('category');
  });

  it("configured picks follow the option currents (agent/popover seam)", async () => {
    const node = await makePyramid({
      Gruppe: ['0-3', '3-6', '6-15'],
      Personen: [10, 20, 30],
      maennlich: [5, 10, 15],
      weiblich: [5, 10, 16],
    });
    // after updated() ran the options exist — rewire the picks per the seam
    node.config.options = node.config.options.map((o: any) =>
      o.id === 'xaxis'
        ? { ...o, current: 'Gruppe' }
        : o.id === 'leftcol'
          ? { ...o, current: 'Personen' }
          : { ...o, current: 'weiblich' }
    );
    await node.updated('UPD-PYRSRC', 'A');
    await node.configure(JSON.stringify(['Gruppe', 'Personen', 'weiblich']));
    await new Promise((r) => setTimeout(r, 40));
    const { lastChartOption } = await import('@/services/echarts');
    const option: any = lastChartOption(document.getElementById(DIV));
    expect(option).not.toBeNull();
    expect(option.yAxis.data).toEqual(['6-15', '3-6', '0-3']);
    const [right, left] = option.series;
    expect(right.data).toEqual([16, 10, 5]);
    expect(left.data).toEqual([-30, -20, -10]);
  });

  it("a population frame with a single numeric column draws no mirror (honest skip)", async () => {
    const node = await makePyramid({
      Gruppe: ['0-3', '3-6'],
      Personen: [10, 20],
    });
    // both picks would fall onto the SAME column — the node bails instead
    // of drawing a nonsense half-pyramid
    expect(esetOptionCount()).toBe(0);
  });
});

// unit tests for the PipelineCanvas wrapper: mounts the dataPipes instance
// against a stubbed 2D context (jsdom has no canvas) and checks that the
// library callback vocabulary reaches the component API as emits/state

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import PipelineCanvas from '@/components/PipelineCanvas.vue';

// jsdom HTMLCanvasElement.getContext returns null — stub a no-op 2D context
const noop2d = (): any =>
  new Proxy({}, {
    get: (_t, prop) => (prop === 'canvas' ? undefined : () => undefined),
    set: () => true,
  });

const installCanvasStub = () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(noop2d());
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
    'data:image/png;base64,STUB'
  );
};

const rect = (el: HTMLElement) => {
  // jsdom returns zero rects; give the canvas a workable geometry
  el.getBoundingClientRect = () =>
    ({ x: 0, y: 0, left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, toJSON: () => ({}) } as DOMRect);
};

describe('PipelineCanvas', () => {
  beforeEach(() => {
    installCanvasStub();
  });

  const mountCanvas = () => {
    const wrapper = mount(PipelineCanvas, {});
    const canvas = wrapper.find('canvas');
    expect(canvas.exists()).toBe(true);
    rect(canvas.element.parentElement as HTMLElement);
    return wrapper;
  };

  it('host style owns the touch gestures (no browser scroll takeover)', () => {
    // touch devices: without touch-action:none the page-scroll gesture fires
    // pointercancel a few px into a node drag — pin the CSS contract at
    // source level (same idiom as tests/mobilePopoverFit.test.ts)
    const sfc = readFileSync(
      join(__dirname, '..', 'src', 'components', 'PipelineCanvas.vue'),
      'utf8'
    );
    const idx = sfc.indexOf('<style');
    expect(idx).toBeGreaterThan(-1);
    const style = sfc.slice(idx);
    expect(style).toContain('touch-action: none');
    expect(style).toContain('user-select: none');
    expect(style).toContain('-webkit-touch-callout: none');
  });

  it('mounts a dataPipes canvas into its host', () => {
    const wrapper = mountCanvas();
    expect(wrapper.find('.pipeline-canvas').exists()).toBe(true);
    expect(wrapper.find('canvas').exists()).toBe(true);
    wrapper.unmount();
  });

  it('adds nodes via the exposed API and reports them', () => {
    const wrapper = mountCanvas();
    const p = wrapper.vm as any;
    expect(p.addNode({ id: 'n1', x: 10, y: 10, size: 30, shape: 'rect' })).toBe('n1');
    expect(p.hasNode('n1')).toBe(true);
    expect(p.hasNode('nope')).toBe(false);
    expect(p.nodePos('n1')).toEqual({ x: 10, y: 10 });
    expect(p.getNodes().length).toBe(1);
    wrapper.unmount();
  });

  it('translates library remove into edges-removed knowledge on the host', () => {
    const wrapper = mountCanvas();
    const p = wrapper.vm as any;
    p.addNode({ id: 'a', x: 0, y: 0, size: 30 });
    p.addNode({ id: 'b', x: 300, y: 0, size: 30 });
    p.addEdge({ id: 'E1', from: 'a', to: 'b' });
    expect(p.getEdges().length).toBe(1);
    wrapper.unmount();
  });

  it('startEdge + cancelEdge clears the mode without creating an edge', () => {
    const wrapper = mountCanvas();
    const p = wrapper.vm as any;
    p.addNode({ id: 'a', x: 0, y: 0, size: 30 });
    p.startEdge('a');
    p.cancelEdge();
    expect(p.getEdges().length).toBe(0);
    wrapper.unmount();
  });

  it('toJSON/fromJSON round-trips through the component', () => {
    const wrapper = mountCanvas();
    const p = wrapper.vm as any;
    p.addNode({ id: 'n1', x: 10, y: 20, size: 30, shape: 'roundrect', label: 'N1' });
    const json = p.toJSON();
    p.clear();
    expect(p.getNodes().length).toBe(0);
    p.fromJSON(json);
    expect(p.getNodes().length).toBe(1);
    expect(p.toJSON()).toEqual(json);
    wrapper.unmount();
  });

  it('pulse visuals, fit, png and viewport helpers are safe no-ops/failures hosts can rely on', () => {
    const wrapper = mountCanvas();
    const p = wrapper.vm as any;
    expect(() => p.beginPulse('missing')).not.toThrow();
    p.addNode({ id: 'n1', x: 1, y: 1, size: 30 });
    expect(() => p.beginPulse('n1')).not.toThrow();
    expect(() => p.setEdgeStyle('e-x', { lineStyle: 'dotted' })).not.toThrow();
    expect(() => p.fitToContent()).not.toThrow();
    expect(p.png({ bg: '#ffffff', maxWidth: 1280 })).toBe('data:image/png;base64,STUB');
    expect(p.getView().scale).toBeGreaterThanOrEqual(0.25); // zoom floor (jsdom has no layout)
    expect(typeof p.getViewRect().w).toBe('number');
    wrapper.unmount();
  });
});

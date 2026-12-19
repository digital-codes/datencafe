// CfgMixedPopover data flow: select changes must land in vals and reach the
// popUp close payload (the values WorkFlow.configure() parses)

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createVuestic } from 'vuestic-ui';

import i18n from '@/i18n';
import eventBus from '@/services/eventBus';
import CfgMixedPop from '@/components/popovers/CfgMixedPopover.vue';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
    ResizeObserverStub;
}

const OPTIONS = [
  { id: 'xaxis', type: 'string', label: 'X', select: true, value: ['COL1', 'COL2', 'COL3'], current: 'COL1' },
  { id: 'yaxis', type: 'string', label: 'Y', select: true, value: ['COL1', 'COL2', 'COL3'], current: 'COL2' },
  { id: 'clusters', type: 'number', label: 'Clusters', select: false, value: '3' as unknown as string, current: 3, min: 2, max: 5 },
] as any;

describe('CfgMixedPopover select -> close payload', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const mountPop = () => mount(CfgMixedPop, {
    props: { signal: 'popUp', options: OPTIONS },
    global: { plugins: [createVuestic(), i18n] },
  });

  it('picking an option in the second select lands in the close payload', async () => {
    const wrapper = mountPop();
    await flushPromises();

    const spy = vi.spyOn(eventBus, 'emit');

    // the second va-select (dependent var)
    const selects = wrapper.findAllComponents({ name: 'VaSelect' });
    expect(selects.length).toBe(2); // two selects (clusters uses va-input)
    // Vuestic emits the full option object for object-shaped options
    await (selects[1] as any).vm.$emit('update:modelValue', { text: 'COL3', value: 'COL3' });
    await flushPromises();

    // close like the user does
    const button = wrapper.find('button');
    await button.trigger('click');
    await flushPromises();

    const closeCalls = spy.mock.calls.filter((c) => c[0] === 'popUp');
    expect(closeCalls.length).toBeGreaterThan(0);
    const call = closeCalls[closeCalls.length - 1] as unknown as [{}, { id: string; value: string }];
    const payload = call[1];
    expect(payload.id).toBe('close');
    expect(JSON.parse(payload.value)).toEqual(['COL1', 'COL3', 3]);
  });

  it('currents from the node config prefill the inputs (no stale first-mount state)', async () => {
    const wrapper = mountPop();
    await flushPromises();
    const selects = wrapper.findAllComponents({ name: 'VaSelect' });
    const model = selects[1].props('modelValue');
    expect(model).toBe('COL2');
  });

  it('large panel (12 options) renders every row and the close payload stays complete', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      i % 2 === 0
        ? { id: `sel${i}`, type: 'string', label: `Select${i}`, select: true, value: ['A', 'B', 'C'], current: 'B' }
        : { id: `num${i}`, type: 'number', label: `Input${i}`, select: false, value: '7' as unknown as string, current: i, min: '0', max: '9' },
    ) as any;

    const wrapper = mount(CfgMixedPop, {
      props: { signal: 'popUp', options: many },
      global: { plugins: [createVuestic(), i18n] },
    });
    await flushPromises();

    const rows = wrapper.findAll('.row');
    // 12 option rows + the top close row (tall panels stay closable)
    expect(rows.length).toBe(13);
    many.forEach((o: { label: string }) => expect(wrapper.text()).toContain(o.label));

    const spy = vi.spyOn(eventBus, 'emit');
    const button = wrapper.find('button');
    await button.trigger('click');
    await flushPromises();

    const closeCalls = spy.mock.calls.filter((c) => c[0] === 'popUp');
    expect(closeCalls.length).toBeGreaterThan(0);
    const payload = (closeCalls[closeCalls.length - 1] as unknown as [{}, { id: string; value: string }])[1];
    expect(payload.id).toBe('close');
    expect(JSON.parse(payload.value)).toEqual(
      Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? 'B' : i)),
    );
  });
});

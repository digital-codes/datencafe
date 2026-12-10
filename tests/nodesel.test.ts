import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createVuestic } from 'vuestic-ui';

import i18n from '@/i18n';
import NodeSel from '@/components/popovers/NodeSel.vue';
import eventBus from '@/services/eventBus';

// jsdom has no ResizeObserver; VaAccordion/VaCollapse subscribe one at mount.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
    ResizeObserverStub;
}

vi.mock('@/assets/nodes/nodeTypes.json', () => {
  const make = (type: string, group: string, consent: boolean) => ({
    de: { label: `de-${type}`, info: `info-${type}` },
    en: { label: `en-${type}`, info: `info-${type}` },
    thumb: `/${type}.png`,
    implemented: true,
    group,
    consent,
    icon: null,
  });
  return {
    default: {
      loadcsv: make('loadcsv', 'source', false),
      kmeans: make('kmeans', 'processing', false),
      table: make('table', 'display', false),
    },
  };
});

describe('NodeSel node selection', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const mountNodeSel = async () => {
    const wrapper = mount(NodeSel, {
      props: { msg: 'Select Input', signal: 'nodeSelection' },
      global: {
        plugins: [createVuestic(), i18n],
      },
    });
    await flushPromises();
    for (const header of wrapper.findAll('.va-collapse__header')) {
      await header.trigger('click');
    }
    await flushPromises();
    return wrapper;
  };

  it('renders implemented nodes with thumb, label and checkbox', async () => {
    const wrapper = await mountNodeSel();
    const boxes = wrapper.findAll('input[type="checkbox"]');
    expect(boxes.length).toBe(3);
    expect(wrapper.text()).toContain('de-loadcsv');
  });

  it('emits the node type on the configured signal when a checkbox is clicked', async () => {
    const wrapper = await mountNodeSel();
    const spy = vi.spyOn(eventBus, 'emit');

    const containers = wrapper.findAll('.va-checkbox__input-container');
    await containers[1]!.trigger('click');
    await flushPromises();

    expect(spy).toHaveBeenCalledWith('nodeSelection', 'kmeans');
  });

  it('does not emit when unchecking', async () => {
    const wrapper = await mountNodeSel();
    const spy = vi.spyOn(eventBus, 'emit');

    const containers = wrapper.findAll('.va-checkbox__input-container');
    await containers[0]!.trigger('click');
    await containers[0]!.trigger('click');
    await flushPromises();

    const calls = spy.mock.calls.filter((c) => c[0] === 'nodeSelection');
    expect(calls.length).toBe(1);
  });
});

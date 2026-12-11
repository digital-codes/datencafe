// regression (owner report after phase 04 testing): msgOff on one node must
// only detach that node's own handler. The signal type "UPD-<source>" is
// shared by every downstream node — mitt's off(type) used to drop the
// handlers of all sibling nodes, silencing charts that were never touched.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import eventBus from '@/services/eventBus';

// DcNode (via TestFetch) instantiates stores at module scope - set up Pinia
// before the class import.
setActivePinia(createPinia());
const { LinePlot } = await import('@/classes/LinePlot');

describe('scoped msgOff (shared source signal)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('removing one edge keeps the sibling nodes listening', () => {
    const a = new LinePlot('TA', {});
    const b = new LinePlot('TB', {});
    const aSpy = vi.spyOn(a as any, 'updated');
    const bSpy = vi.spyOn(b as any, 'updated');

    a.msgOn('UPD-SRC', 'A');
    b.msgOn('UPD-SRC', 'A');
    expect((eventBus.all.get('UPD-SRC') ?? []).length).toBe(2);

    eventBus.emit('UPD-SRC', 1);
    expect(aSpy).toHaveBeenCalled();
    expect(bSpy).toHaveBeenCalled();
    aSpy.mockClear();
    bSpy.mockClear();

    // one of the two edges to SRC is removed
    b.msgOff('UPD-SRC');
    expect((eventBus.all.get('UPD-SRC') ?? []).length).toBe(1);

    eventBus.emit('UPD-SRC', 2);
    expect(aSpy).toHaveBeenCalledTimes(1);
    expect(bSpy).toHaveBeenCalledTimes(0);
  });

  it('msgOff is idempotent and re-adding restores updates', () => {
    const a = new LinePlot('TC', {});
    const aSpy = vi.spyOn(a as any, 'updated');
    a.msgOn('UPD-SRC2', 'A');
    a.msgOff('UPD-SRC2');
    expect(() => a.msgOff('UPD-SRC2')).not.toThrow(); // no "Invalid signal" breakage
    eventBus.emit('UPD-SRC2', 1);
    expect(aSpy).toHaveBeenCalledTimes(0);

    a.msgOn('UPD-SRC2', 'A'); // edge re-connected
    eventBus.emit('UPD-SRC2', 2);
    expect(aSpy).toHaveBeenCalledTimes(1);
    a.msgOff('UPD-SRC2');
  });
});

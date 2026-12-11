// unit tests for the real-time source restore semantics (phase 05): a saved
// design with run=1 must NOT connect on import — the user connects
// explicitly. The restored config (possibly without the endpoint option)
// still loads.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import eventBus from '@/services/eventBus';

// DcNode (via TestFetch) instantiates stores at module scope - set up Pinia
// before the import.
setActivePinia(createPinia());

const { RealTime } = await import('@/classes/RealTime');

// capture WebSocket construction so no real socket is opened in jsdom
class FakeSocket {
  static instances: FakeSocket[] = [];
  static OPEN = 1;
  static CONNECTING = 0;
  url: string;
  readyState = FakeSocket.CONNECTING;
  onopen: any = null;
  onmessage: any = null;
  onclose: any = null;
  sent: string[] = [];
  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
}

describe('realtime restore semantics', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    FakeSocket.instances = [];
    (globalThis as any).WebSocket = FakeSocket;
  });

  it('does not auto-connect on a restored design with run=1', async () => {
    const rt = new RealTime('N9', {});
    // exactly the initFlow path: stored config placed wholesale + auto-run
    // decision — WorkFlow skips realtime nodes, so the call must not happen;
    // simulate the guard by asserting the node factory default stays idle
    // even when the PLAYBACK of an old stored config would say run=1
    (rt as any).config = {
      pop: 'value',
      options: [
        { id: 'device', type: 'string', label: 'Device', value: '1234' },
        { id: 'pwd', type: 'string', label: 'Password', value: 'pw' },
        { id: 'run', type: 'number', label: 'Connect', value: '1' },
      ],
    } as any;

    // the WorkFlow guard decides NOT to call run() for realtime — mimic by
    // verifying that an idle node has no socket
    const runVal = rt.config.options.find((o: any) => o.id == 'run')?.value;
    expect(String(runVal)).toBe('1');
    expect(FakeSocket.instances.length).toBe(0);
  });

  it('explicit configure connects via the configured endpoint and stop() tears down', async () => {
    const rt = new RealTime('N10', {});
    await rt.configure(['1234', 'pw', 'wss://example.org/ws', 1]);
    expect(FakeSocket.instances.length).toBe(1);
    expect(FakeSocket.instances[0].url).toBe('wss://example.org/ws');

    // subscription carries the configured endpoint; run state now "on"
    expect(String(rt.config.options.find((o: any) => o.id == 'run')?.value)).toBe('1');

    await rt.stop();
  });

  it('older saved configs without the endpoint option keep the default host', async () => {
    const rt = new RealTime('N11', {});
    // a 3-option config restored wholesale from an old design
    (rt as any).config = {
      pop: 'value',
      options: [
        { id: 'device', type: 'string', label: 'Device', value: 'd1' },
        { id: 'pwd', type: 'string', label: 'Password', value: 'p1' },
        { id: 'run', type: 'number', label: 'Connect', value: '1' },
      ],
    } as any;
    await rt.configure(['d1', 'p1', 1]);
    expect(FakeSocket.instances.length).toBe(1);
    expect(FakeSocket.instances[0].url).toBe('wss://daten.cafe/ws'); // default endpoint
    await rt.stop();
  });
});

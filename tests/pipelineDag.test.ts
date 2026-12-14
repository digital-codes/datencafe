import { describe, it, expect, vi } from 'vitest';
import { createPipelineDag, findCyclePath, type DagEnv } from '@/services/pipelineDag';

// plain fixture environment: edges are mutated by the tests, kicks recorded
function makeEnv(edges: Array<{ from: string; to: string }>, configured: Record<string, boolean> = {}, withData: Record<string, boolean> = {}): DagEnv & {
  setEdges(e: Array<{ from: string; to: string }>): void;
} {
  let current = edges;
  return {
    edges: () => current,
    setEdges(e) { current = e; },
    configured: (id) => configured[id] ?? false,
    hasData: (id) => withData[id] ?? false,
  };
}

describe('findCyclePath', () => {
  it('detects a cycle path', () => {
    const path = findCyclePath([
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'C', to: 'A' },
    ]);
    expect(path).not.toBeNull();
    expect(path![0]).toBe(path![path!.length - 1]);
  });

  it('accepts acyclic graphs', () => {
    expect(findCyclePath([{ from: 'A', to: 'B' }, { from: 'A', to: 'C' }])).toBeNull();
  });
});

describe('pipeline DAG tracker', () => {
  it('marks the feed dotted while the source has no data', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }]);
    const dag = createPipelineDag(env);
    await dag.refresh();
    expect(dag.edgeValid('S')).toBe(false);
  });

  it('a source that produced data is valid, its edge solid', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }], {}, { S: true });
    const dag = createPipelineDag(env);
    await dag.refresh();
    expect(dag.state('S')).toBe('valid');
    expect(dag.edgeValid('S')).toBe(true);
  });

  it('configured intermediate with no output is needs-config (no silent stall)', async () => {
    // S (valid) -> P (configured, no output yet)
    const env = makeEnv([{ from: 'S', to: 'P' }, { from: 'P', to: 'O' }],
      { P: true }, { S: true });
    const dag = createPipelineDag(env);
    await dag.refresh();
    // P has no data and no pulse: pending — while O cannot be valid
    expect(['stale', 'needs-config']).toContain(dag.state('P'));
    expect(dag.edgeValid('O')).toBe(false); // dotted edge into O
  });

  it('unconfigured ready node is needs-config', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }], {}, { S: true });
    const dag = createPipelineDag(env);
    await dag.refresh();
    expect(dag.state('P')).toBe('needs-config');
  });

  it('a publishing configless node is valid (dotted-edge defect: gpcopy/table-style nodes never get a configuration pass)', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }, { from: 'P', to: 'O' }],
      {}, // NO configured flags anywhere — gpcopy/tableplot receive none
      { S: true, P: true }); // P has published data
    const dag = createPipelineDag(env);
    dag.pulse('S');
    dag.pulse('P'); // P computed from S — consumed matches
    await dag.refresh();
    expect(dag.state('P')).toBe('valid');
    expect(dag.edgeValid('P')).toBe(true); // the edge into O is solid
    // O (display node) without data: needs-config while unconfigured
    expect(dag.state('O')).toBe('needs-config');
  });

  it('a pulse makes the node valid and the downstream staleness percolates', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }, { from: 'P', to: 'O' }],
      { P: true }, { S: true, P: true });
    const dag = createPipelineDag(env);
    await dag.refresh();
    // source pulses
    dag.pulse('S');       // O not fed yet: still pending at P/O
    // intermediate computes from S (pulse = its own recompute)
    dag.pulse('P');
    await dag.refresh();
    expect(dag.state('S')).toBe('valid');
    expect(dag.state('P')).toBe('valid');
    // O never pulsed: unconfigured with ready inputs = needs-config
    expect(dag.state('O')).toBe('needs-config');
  });

  it('a lagging configured node stays stale (no side-effect kicks — the class UPD net owns recomputes)', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }, { from: 'P', to: 'O' }],
      { P: true, O: true }, { S: true, P: true, O: true });
    const dag = createPipelineDag(env);
    dag.pulse('S');
    dag.pulse('P'); // consumed S
    dag.pulse('O'); // consumed P-1
    dag.pulse('P'); // P-2 — O never recomputed: lagging
    await dag.refresh();
    expect(dag.state('P')).toBe('valid');
    expect(dag.state('O')).toBe('stale');
    expect(dag.edgeValid('P')).toBe(true); // P valid — the edge INTO O is fine
  });

  it('cycle would be refused (edgeWouldCycle)', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }, { from: 'P', to: 'O' }]);
    const dag = createPipelineDag(env);
    expect(dag.edgeWouldCycle('S', 'P')).toBe(false);
    expect(dag.edgeWouldCycle('O', 'S')).toBe(true);  // O already reaches S
    expect(dag.edgeWouldCycle('P', 'O')).toBe(false);
  });

  it('validity states survive structural edits and forgets', async () => {
    const env = makeEnv([{ from: 'S', to: 'P' }], {}, { S: true });
    const dag = createPipelineDag(env);
    await dag.refresh();
    env.setEdges([]);
    await dag.edgesChanged();
    await dag.refresh();
    expect(dag.state('S')).toBe('valid');
    dag.forget('S');
    await dag.refresh();
    expect(dag.edgeValid('S')).toBe(false);
  });
});

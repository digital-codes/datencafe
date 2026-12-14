// pipeline DAG tracker (change: pipeline-dag-tracking)
//
// Derives per-node data validity directly from the graph instead of trusting
// per-class point-to-point forwarding: a connected pipeline is treated as a
// directed-acyclic-graph over source → dependent nodes, and structural,
// data or configuration changes re-evaluate the reachable downstream
// subgraph in topological order.
//
// Node states (see openspec/changes/pipeline-dag-tracking):
//   valid        — ports carry data fresh for the current upstream state
//   stale        — an upstream change has not been propagated into the node
//   needs-config — propagation waits for a configuration pass (the historic
//                  silent-stall case: chains stopped at exactly these nodes)
//   computing    — the node is producing output right now (star visual,
//                  strictly transient — owned by the canvas pulse counter)
//
// Cycle safety: wires that would close a cycle are refused at the editor
// boundary (edgeWouldCycle), and findCyclePath documents refused imports.

export type DagState = "valid" | "stale" | "needs-config" | "computing";

export interface DagEdge {
  from: string;
  to: string;
}

// environment adapters the host (WorkFlow) provides; kept as functions so
// the tracker stays testable with plain fixtures
export interface DagEnv {
  edges: () => DagEdge[];
  // reactive configuration state of the instance (node.configured)
  configured: (id: string) => boolean;
  // whether the data store currently holds an output for the node
  hasData: (id: string) => boolean;
  // nudge a node's listeners to recompute (emit UPD-<id> upstream feed)
  kick: (upstreamId: string) => Promise<void>;
}

export function findCyclePath(edges: DagEdge[]): string[] | null {
  // returns one cycle as a node path (["A","B","A"]) or null when acyclic
  const out = new Map<string, string[]>();
  for (const e of edges) {
    out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  }
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, number>();
  const stack: string[] = [];
  let cycle: string[] | null = null;
  const dfs = (n: string): void => {
    if (cycle || color.get(n) === BLACK) return;
    color.set(n, GRAY);
    stack.push(n);
    for (const m of out.get(n) ?? []) {
      const c = color.get(m) ?? WHITE;
      if (c === GRAY) {
        cycle = [...stack.slice(stack.indexOf(m)), m];
        return;
      }
      if (c === WHITE) dfs(m);
      if (cycle) return;
    }
    stack.pop();
    color.set(n, BLACK);
  };
  for (const n of out.keys()) {
    if ((color.get(n) ?? WHITE) === WHITE) dfs(n);
    if (cycle) break;
  }
  return cycle;
}

export function createPipelineDag(env: DagEnv) {
  // output "age" per node: bumped on every pulse (successful compute);
  // a node's `consumed snapshot` records the input versions it computed from
  const versions = new Map<string, number>();
  const consumed = new Map<string, number>();
  // open pulse count per node (>0 = computing; the canvas owns the visual)
  const pulses = new Map<string, number>();
  // one kick per upstream version — prevents recompute storms, and rescues
  // configured nodes whose class forgets to forward its own UPD signal
  const kickedAt = new Map<string, number>();
  const states = new Map<string, DagState>();
  const known = new Set<string>();

  const refreshRegistry = (): void => {
    const edges = env.edges();
    for (const e of edges) {
      known.add(e.from);
      known.add(e.to);
    }
    for (const id of [...known]) {
      if (!edges.some((e) => e.from === id || e.to === id) && !env.hasData(id)) {
        // removed from the canvas — drop bookkeeping
        known.delete(id);
        versions.delete(id);
        consumed.delete(id);
        pulses.delete(id);
        kickedAt.delete(id);
        states.delete(id);
      }
    }
  };

  const inputsOf = (id: string): string[] =>
    env.edges().filter((e) => e.to === id).map((e) => e.from);

  // re-derive all states in topological order; returns nodes that turned
  // stale-and-rescuable (kick candidates). Cycles (defensive: refused at the
  // boundary) degrade to stale so evaluation always terminates.
  const evaluate = (): string[] => {
    refreshRegistry();
    const edges = env.edges();
    const cycle = findCyclePath(edges);
    const inCycle = new Set<string>(cycle ? cycle.slice(0, -1) : []);
    const nodeIds = [...new Set([...edges.map((e) => e.from), ...edges.map((e) => e.to)])];
    // nodes carrying data without ever pulsing (imported designs) get a
    // baseline version 1 — their never-computed downstream starts stale
    for (const id of nodeIds) {
      if (env.hasData(id) && !versions.has(id)) versions.set(id, 1);
    }
    // Kahn order over the (acyclic per contract) graph
    const indeg = new Map<string, number>(nodeIds.map((n) => [n, 0]));
    for (const e of edges) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
    const queue = nodeIds.filter((n) => (indeg.get(n) ?? 0) === 0);
    const order: string[] = [];
    const tmp = new Map(indeg);
    while (queue.length) {
      const n = queue.shift()!;
      order.push(n);
      for (const e of edges.filter((x) => x.from === n)) {
        const d = (tmp.get(e.to) ?? 1) - 1;
        tmp.set(e.to, d);
        if (d === 0) queue.push(e.to);
      }
    }
    for (const n of nodeIds) if (!order.includes(n)) order.push(n); // cycles last

    const kickCandidates: string[] = [];
    for (const id of order) {
      const ups = inputsOf(id);
      const maxIn = Math.max(0, ...ups.map((u) => versions.get(u) ?? 0));
      const upsReady = ups.every(
        (u) => (versions.get(u) ?? 0) > 0 && states.get(u) === "valid"
      );
      const has = env.hasData(id);
      const isFresh = has && (consumed.get(id) ?? 0) >= maxIn;
      let state: DagState;
      if (inCycle.has(id)) {
        state = has ? "stale" : "needs-config";
      } else if ((pulses.get(id) ?? 0) > 0) {
        state = "computing";
      } else if (ups.length === 0) {
        // source node: valid when data was produced, else it waits for one
        state = has ? "valid" : env.configured(id) ? "stale" : "needs-config";
      } else if (!env.configured(id) && upsReady) {
        // inputs are there, the node needs its configuration pass — the
        // historic silent-stall point, now flagged
        state = "needs-config";
      } else if (upsReady && isFresh) {
        state = "valid";
      } else {
        // stale: inputs not ready, or fresher upstream data not consumed
        state = "stale";
        // silent-stall rescue: a configured node whose inputs moved on but
        // whose class forgot to forward its own UPD signal gets ONE kick
        // per upstream version
        if (env.configured(id) && upsReady) {
          const maxKicked = kickedAt.get(id) ?? 0;
          if (maxIn > maxKicked) {
            kickedAt.set(id, maxIn);
            for (const u of ups) {
              if (!kickCandidates.includes(u)) kickCandidates.push(u);
            }
          }
        }
      }
      states.set(id, state);
    }
    return kickCandidates;
  };

  // emit upstream feeds for rescuable stalls exactly once per version
  const applyEval = async (): Promise<void> => {
    for (const up of evaluate()) {
      await env.kick(up);
    }
  };

  return {
    // called on every successful compute (NODEANIMATE pulse)
    pulse(id: string): void {
      versions.set(id, (versions.get(id) ?? 0) + 1);
      const ups = inputsOf(id);
      if (ups.length) {
        // this pulse consumed whatever the inputs currently carry
        consumed.set(id, Math.max(0, ...ups.map((u) => versions.get(u) ?? 0)));
      }
      known.add(id);
    },
    // pulse bookkeeping for the canvas star (compute-in / compute-out)
    pulseStart(id: string): boolean {
      pulses.set(id, (pulses.get(id) ?? 0) + 1);
      return (pulses.get(id) ?? 0) === 1;
    },
    pulseEnd(id: string): boolean {
      const n = Math.max(0, (pulses.get(id) ?? 1) - 1);
      pulses.set(id, n);
      return n === 0;
    },
    configChanged(id: string): void {
      // a configuration pass may resolve needs-config/stale downstream —
      // the class computes on its own; evaluation just re-derives visibility
      known.add(id);
      void applyEval();
    },
    edgesChanged(): void {
      void applyEval();
    },
    forget(id: string): void {
      known.delete(id);
      versions.delete(id);
      consumed.delete(id);
      pulses.delete(id);
      kickedAt.delete(id);
      states.delete(id);
    },
    resetAll(): void {
      for (const s of [versions, consumed, pulses, kickedAt, states]) s.clear();
      known.clear();
      void applyEval();
    },
    state(id: string): DagState {
      return states.get(id) ?? "stale";
    },
    // edges render dotted while their source carries no valid data
    edgeValid(from: string): boolean {
      return this.state(from) === "valid";
    },
    refresh: applyEval,
    edgeWouldCycle(from: string, to: string): boolean {
      // the edge from→to closes a cycle iff `to` can already reach `from`
      const reach = new Set<string>();
      const stack = [to];
      while (stack.length) {
        const n = stack.pop()!;
        if (n === from) return true;
        if (reach.has(n)) continue;
        reach.add(n);
        for (const e of env.edges()) {
          if (e.from === n) stack.push(e.to);
        }
      }
      return false;
    },
  };
}

export type PipelineDag = ReturnType<typeof createPipelineDag>;

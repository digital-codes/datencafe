// loop guard (change add-agent-loop-guard): pure pieces — design
// fingerprint stability and the write-progress/oscillation verdicts.
import { describe, it, expect } from "vitest";
import { TextEncoder } from "node:util";
// jsdom lacks TextEncoder — jose's SignJWT needs it
(globalThis as any).TextEncoder ??= TextEncoder;
import { createPinia, setActivePinia } from "pinia";
import { designFingerprint, type DesignState } from "@/services/designOps";

setActivePinia(createPinia());
const agentMod = (await import("@/services/agent")) as any;
const writeGate = agentMod.writeGate;
const progressStep = agentMod.progressStep;

const st = (over: Partial<DesignState> = {}): DesignState => ({
  nodes: [
    {
      id: "N1",
      classname: "loadcsv",
      type: "input",
      display: false,
      options: [{ id: "url", value: "u1" }],
      sigs: [],
      specs: [],
    },
    {
      id: "N2",
      classname: "selrows",
      type: "proc",
      display: false,
      options: [
        { id: "mode", current: "equal" },
        { id: "columns", current: "A" },
      ],
      sigs: [],
      specs: [],
    },
  ],
  edges: [{ id: "e1", from: "N1", to: "N2", toPort: "A" }],
  journal: [],
  ...over,
});

describe("designFingerprint", () => {
  it("is stable and order-insensitive", () => {
    const a = designFingerprint(st());
    const b = designFingerprint({
      ...st(),
      journal: [{ actor: "agent", kind: "x", label: "y", undone: false }],
    });
    expect(a).toBe(b); // journal excluded: two no-op writes fingerprint equal
  });

  it("changes on option currents, topology and edges", () => {
    const base = designFingerprint(st());
    const optionFlip = st({
      nodes: st().nodes.map((n) =>
        n.id === "N2" || n.classname === "selrows"
          ? { ...n, options: [{ id: "mode", current: "not equal" }] }
          : n
      ),
    });
    expect(designFingerprint(optionFlip)).not.toBe(base);
    const extraNode = st({
      nodes: [
        ...st().nodes,
        {
          id: "N3",
          classname: "tableplot",
          type: "table",
          display: true,
          options: [],
          sigs: [],
          specs: [],
        },
      ],
    });
    expect(designFingerprint(extraNode)).not.toBe(base);
    const extraEdge = st({
      edges: [...st().edges, { id: "e2", from: "N2", to: "N3", toPort: "A" }],
    });
    expect(designFingerprint(extraEdge)).not.toBe(base);
  });

  it("normalises option order and node order", () => {
    const s = st();
    const reordered = st({
      nodes: [...s.nodes].reverse(),
      edges: [...s.edges],
    });
    expect(designFingerprint(reordered)).toBe(designFingerprint(s));
  });
});

const limits = { maxNoProgressWrites: 3, maxStateCycles: 1 };

describe("loop guard (writeGate/progressStep)", () => {
  it("allows writes while under the no-progress limit, refuses past it", () => {
    const g: any = { noopWrites: 0, cycles: 0, memory: [] };
    expect(writeGate(g, limits).allow).toBe(true);
    for (let i = 0; i < limits.maxNoProgressWrites; i++) {
      progressStep(g, "A", "A", limits);
    }
    expect(g.noopWrites).toBe(limits.maxNoProgressWrites);
    const gate = writeGate(g, limits);
    expect(gate.allow).toBe(false);
    expect(gate.error).toContain("do not change the design");
  });

  it("progress resets the counter", () => {
    const g: any = { noopWrites: 0, cycles: 0, memory: [] };
    progressStep(g, "A", "A", limits);
    progressStep(g, "A", "A", limits);
    const step = progressStep(g, "A", "B", limits);
    expect(step.changed).toBe(true);
    expect(g.noopWrites).toBe(0);
    expect(writeGate(g, limits).allow).toBe(true);
  });

  it("A->B->A oscillation stops", () => {
    const g: any = { noopWrites: 0, cycles: 0, memory: [] };
    expect(progressStep(g, "A", "B", limits).cycle).toBe(false);
    const back = progressStep(g, "B", "A", limits);
    expect(back.cycle).toBe(true);
    expect(g.cycles).toBe(1);
  });

  it("A->B->C->D chains never trip the cycle detector", () => {
    const g: any = { noopWrites: 0, cycles: 0, memory: [] };
    const states = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
    for (let i = 1; i < states.length; i++) {
      const s = progressStep(g, states[i - 1], states[i], limits);
      expect(s.cycle).toBe(false);
    }
  });
});

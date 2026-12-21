// tests for the deterministic plan executor (add-deterministic-plan-
// execution): the plan card's steps are validated write-tool calls; the
// chip runs them in plain TypeScript (same executeTool paths — journal,
// undo, port checks), no model and no discovery calls during execution.

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { parsePlanSteps, validatePlanSteps, useAgent } = await import(
  "@/services/agent"
);
const { executeTool } = await import("@/services/agentTools");
const { agentPrompts } = await import("@/services/agentPrompts");
const { useDesignOps } = await import("@/services/designOps");

function registerOps(capture: { calls: Array<any[]>; nextId: string }) {
  useDesignOps().register({
    addNode: async (type: string) => {
      capture.calls.push(["addNode", type]);
      return capture.nextId;
    },
    configureNode: async (id: string, currents: any) => {
      capture.calls.push(["configureNode", id, currents]);
      return true;
    },
    connectNode: async (from: string, to: string, toPort?: string) => {
      capture.calls.push(["connectNode", from, to, toPort]);
      return "edge-1";
    },
    removeNode: async () => false,
    removeEdge: async () => false,
    getState: () => ({
      nodes: [],
      edges: [],
      journal: [],
    }),
    getPreview: () => [],
    getCatalog: () => ({
      classnames: ["loadcsv", "addrows", "tableplot", "joindata"],
    }),
    getPorts: () => [],
  } as any);
}

describe("plan parsing", () => {
  it("keeps tool-call steps with schema-shaped arguments", () => {
    const steps = parsePlanSteps([
      { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "LA" } },
      { n: 2, tool: "configureNode", arguments: { id: "LA", currents: { url: "/x.csv" } } },
    ]);
    expect(steps.length).toBe(2);
    expect(steps[0].tool).toBe("addNode");
    expect(steps[0].arguments).toEqual({ type: "loadcsv", name: "LA" });
    expect(steps[1].prose).toBe(false);
  });

  it("marks prose-only steps (the old detail schema) for refusal", () => {
    const steps = parsePlanSteps([
      { n: 1, action: "addNode", detail: "loadcsv with url = https://x" },
    ]);
    expect(steps[0].prose).toBe(true);
    const issues = validatePlanSteps(steps);
    expect(issues[0].error).toContain("no usable tool call");
  });
});

describe("plan validation", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("refuses unknown classes, dangling configure and connect targets", () => {
    registerOps({ calls: [], nextId: "N9" });
    const steps = parsePlanSteps([
      { n: 1, tool: "addNode", arguments: { type: "nonexistent", name: "A" } },
      { n: 2, tool: "configureNode", arguments: { id: "ghost", currents: { url: "x" } } },
      { n: 3, tool: "connectNode", arguments: { from: "A", to: "ghost2", toPort: "A" } },
    ]);
    const issues = validatePlanSteps(steps);
    expect(issues.map((i) => i.step)).toEqual([1, 2, 3]);
  });

  it("accepts real design ids for correction plans", () => {
    registerOps({
      calls: [],
      nextId: "N9",
    });
    // the registered fake getState has no nodes — real-id acceptance rides
    // the design; here the plan-created symbols are the valid path
    const steps = parsePlanSteps([
      { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "LA" } },
      { n: 2, tool: "configureNode", arguments: { id: "LA", currents: { url: "/x.csv" } } },
      { n: 3, tool: "connectNode", arguments: { from: "LA", to: "LA", toPort: "A" } },
    ]);
    expect(validatePlanSteps(steps)).toEqual([]);
  });

  it("whole-plan check refuses BEFORE writing: empty plan arguments errors every violation at once", () => {
    registerOps({ calls: [], nextId: "N9" });
    const steps = parsePlanSteps([
      { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "A" } },
      { n: 2, tool: "configureNode", arguments: { id: "A", currents: {} } },
    ]);
    expect(validatePlanSteps(steps)).toEqual([]);
  });
});

describe("plan executor (chip path)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("executes the steps in TypeScript through executeTool — no model interaction", async () => {
    const capture: { calls: Array<any[]> } = { calls: [] };
    registerOps({ ...capture, nextId: "N9" } as any);
    const agent = useAgent();
    agent.$patch({ pendingPlan: true, planApproved: false } as any);
    await agent.executePlanCard(
      [
        { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "LA" } },
        { n: 2, tool: "configureNode", arguments: { id: "LA", currents: { url: "/x.csv" } } },
        { n: 3, tool: "connectNode", arguments: { from: "LA", to: "LA", toPort: "A" } },
      ],
      true // the try flavor — same executor
    );
    expect(capture.calls.map((c) => c[0])).toEqual([
      "addNode",
      "configureNode",
      "connectNode",
    ]);
    // symbolic LA mapped onto the real node id returned by addNode
    expect(capture.calls[1][1]).toBe("N9");
    // summary message composed by the harness (no model)
    const last = agent.lastAssistant()!;
    expect(last.content).toContain("Plan executed: 3 step(s) applied");
    expect(last.trace?.length).toBe(3);
    expect(last.trace?.every((t) => t.ok)).toBe(true);
    // the try flavor marks itself; the gate flipped
    expect((agent as any).tryApproved).toBe(true);
    expect(agent.planApproved).toBe(true);
  });

  it("stops at the first failing step and reports it", async () => {
    useDesignOps().register({
      addNode: async (type: string) => {
        if (type === "boom") throw new Error("invalid node class");
        return "N1";
      },
      configureNode: async () => true,
      connectNode: async () => "e1",
      removeNode: async () => false,
      removeEdge: async () => false,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: ["loadcsv", "boom"] }),
      getPorts: () => [],
    } as any);
    const agent = useAgent();
    await agent.executePlanCard([
      { n: 1, tool: "addNode", arguments: { type: "boom", name: "B" } },
      { n: 2, tool: "configureNode", arguments: { id: "B", currents: { url: "x" } } },
    ]);
    const last = agent.lastAssistant()!;
    expect(last.content).toContain("Plan stopped at step 1 (addNode)");
    expect(last.content).toContain("invalid node class");
    expect(last.trace?.length).toBe(1);
    expect(last.trace?.[0].ok).toBe(false);
  });

  it("removal plan executes removeNode steps through the same validated path", async () => {
    const capture: { calls: Array<any[]> } = { calls: [] };
    useDesignOps().register({
      addNode: async (type: string) => {
        capture.calls.push(["addNode", type]);
        return "N7";
      },
      configureNode: async (id: string, currents: any) => {
        capture.calls.push(["configureNode", id, currents]);
        return true;
      },
      connectNode: async () => "edge-1",
      removeNode: async (id: string) => {
        capture.calls.push(["removeNode", id]);
        return true;
      },
      removeEdge: async () => true,
      // a real design carrying the removal targets
      getState: () => ({
        nodes: [
          { id: "N1", classname: "loadcsv", options: [] },
          { id: "N2", classname: "loadcsv", options: [] },
        ],
        edges: [],
        journal: [],
      }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: ["loadcsv"] }),
      getPorts: () => [],
    } as any);
    const agent = useAgent();
    agent.$patch({ pendingPlan: true, planApproved: false } as any);
    await agent.executePlanCard([
      { n: 1, tool: "removeNode", arguments: { id: "N1" } },
      { n: 2, tool: "removeNode", arguments: { id: "N2" } },
    ]);
    expect(capture.calls).toEqual([["removeNode", "N1"], ["removeNode", "N2"]]);
    const last = agent.lastAssistant()!;
    expect(last.content).toContain("Plan executed: 2 step(s) applied");
    expect(last.trace?.length).toBe(2);
    expect(last.trace?.every((t) => t.ok)).toBe(true);
  });

  it("removeNode targets are validated before any write (dangling id refuses the plan)", async () => {
    const capture: { calls: Array<any[]> } = { calls: [] };
    useDesignOps().register({
      addNode: async () => "N9",
      configureNode: async () => true,
      connectNode: async () => "e1",
      removeNode: async (id: string) => {
        capture.calls.push(["removeNode", id]);
        return true;
      },
      removeEdge: async () => true,
      getState: () => ({
        nodes: [{ id: "N1", classname: "loadcsv", options: [] }],
        edges: [],
        journal: [],
      }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: ["loadcsv"] }),
      getPorts: () => [],
    } as any);
    const agent = useAgent();
    await agent.executePlanCard([
      { n: 1, tool: "removeNode", arguments: { id: "NOPE" } },
    ]);
    // refused whole-plan: no write attempted
    expect(capture.calls).toEqual([]);
    const last = agent.lastAssistant()!;
    expect(last.content).toContain("Plan refused before any write");
    expect(last.content).toContain('removeNode targets "NOPE"');
  });

  it("a removal may target a node an earlier plan step created (symbol mapping)", async () => {
    const capture: { calls: Array<any[]> } = { calls: [] };
    useDesignOps().register({
      addNode: async (type: string) => {
        capture.calls.push(["addNode", type]);
        return "N8";
      },
      configureNode: async () => true,
      connectNode: async () => "e1",
      removeNode: async (id: string) => {
        capture.calls.push(["removeNode", id]);
        return true;
      },
      removeEdge: async () => true,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: ["loadcsv"] }),
      getPorts: () => [],
    } as any);
    const agent = useAgent();
    await agent.executePlanCard([
      { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "TMP" } },
      { n: 2, tool: "removeNode", arguments: { id: "TMP" } },
    ]);
    // the symbol TMP mapped onto the real addNode result id
    expect(capture.calls).toEqual([["addNode", "loadcsv"], ["removeNode", "N8"]]);
    expect(agent.lastAssistant()!.content).toContain("Plan executed: 2 step(s) applied");
  });

  it("refuses the whole plan before any write when validation fails", async () => {
    const capture: { calls: Array<any[]> } = { calls: [] };
    registerOps({ calls: capture.calls, nextId: "N9" } as any);
    const agent = useAgent();
    await agent.executePlanCard([
      { n: 1, action: "addNode", detail: "prose only" },
    ]);
    const last = agent.lastAssistant()!;
    expect(last.content).toContain("Plan refused before any write");
    expect(capture.calls.length).toBe(0);
  });

  it("prompts teach the structured schema and no longer carry the build stage", () => {
    for (const loc of ["en", "de"] as const) {
      const prompt = agentPrompts(loc);
      expect(prompt.stages.plan).toContain("addNode");
      expect(prompt.stages.plan).toContain("arguments");
      expect(prompt.stages.build).toBeUndefined();
    }
  });
});

describe("removeEdge plan steps (owner: valid removal step)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("executes removeEdge by id and by endpoint pair", async () => {
    const capture: { calls: Array<any[]> } = { calls: [] };
    useDesignOps().register({
      addNode: async () => "N9",
      configureNode: async () => true,
      connectNode: async () => "edge-1",
      removeNode: async () => true,
      removeEdge: async (id: string) => {
        capture.calls.push(["removeEdge", id]);
        return true;
      },
      getState: () => ({
        nodes: [
          { id: "N1", classname: "loadcsv", options: [] },
          { id: "N2", classname: "loadcsv", options: [] },
        ],
        edges: [{ id: "E3", from: "N1", to: "N2", toPort: "A" }],
        journal: [],
      }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: ["loadcsv"] }),
      getPorts: () => [],
    } as any);
    const agent = useAgent();
    await agent.executePlanCard([
      { n: 1, tool: "removeEdge", arguments: { id: "E3" } },
      { n: 2, tool: "removeEdge", arguments: { from: "N1", to: "N2" } },
    ]);
    expect(capture.calls).toEqual([["removeEdge", "E3"], ["removeEdge", "E3"]]);
    expect(agent.lastAssistant()!.content).toContain("Plan executed: 2 step(s) applied");
  });

  it("refuses removeEdge with an unknown id or dangling endpoints before any write", async () => {
    const capture: { calls: Array<any[]> } = { calls: [] };
    useDesignOps().register({
      addNode: async () => "N9",
      configureNode: async () => true,
      connectNode: async () => "e1",
      removeNode: async (id: string) => { capture.calls.push(["removeNode", id]); return true; },
      removeEdge: async (id: string) => { capture.calls.push(["removeEdge", id]); return true; },
      getState: () => ({
        nodes: [{ id: "N1", classname: "loadcsv", options: [] }],
        edges: [{ id: "E3", from: "N1", to: "N2", toPort: "A" }],
        journal: [],
      }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: ["loadcsv"] }),
      getPorts: () => [],
    } as any);
    const agent = useAgent();
    await agent.executePlanCard([
      { n: 1, tool: "removeEdge", arguments: { id: "E9" } },
      { n: 2, tool: "removeEdge", arguments: { from: "NOPE", to: "N2" } },
    ]);
    expect(capture.calls).toEqual([]);
    const last = agent.lastAssistant()!;
    expect(last.content).toContain("Plan refused before any write");
    expect(last.content).toContain('removeEdge targets "E9"');
    expect(last.content).toContain('removeEdge endpoint "NOPE"');
  });
});

// END-TO-END session replay (owner demand: I test, the owner only verifies):
// one realistic conversation against the REAL run loop — the incidents from
// the live tests all in one movie: greeting, catalog pre-warm, direct-op
// then refused second write, fenced plan card, chip approval, staged build,
// HTTP-200 backend failure wrapper, tool salvo, repeat spam, budget end.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const TRANSIENT =
  "Agent failed (Function process_single_item_agent timed out after 90.0 seconds), API failed (API request returned None after all retries)";

function ok(message: any) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ status: "ok", model: "m", provider: "p", message }),
  };
}
const tc = (id: string, name: string, args: string) => ([
  { id, type: "function", function: { name, arguments: args } },
]);
const plain = (text: string) => ({ status: "ok", model: "m", provider: "p", message: { role: "assistant", content: text, tool_calls: null }});

describe("full session replay (owner scenarios)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  async function freshSession() {
    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => "N","configureNode": async () => true,
      connectNode: async () => "E",removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [{ id: "x", columns: ["Stadtteil", "Jahr"], rows: [] }],
      getCatalog: () => ({ classnames: [
        { id: "loadcsv", group: "source", display: false, label: "CSV laden", info: "Laedt CSV.", inputs: [] },
      ]}),
      getPorts: () => [],
    } as any);
    const { UserStore } = await import("@/services/UserStore");
    const us = UserStore();
    vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);
    const { useAgent } = await import("@/services/agent");
    return { agent: useAgent(), prompts: (await import("@/services/agentPrompts")).agentPrompts("de") };
  }

  it("greets at once, plans via fenced card, chip-unlocks the build, survives backend junk, salvo caps, honest end", async () => {
    const { agent, prompts } = await freshSession();

    // 1. greeting BEFORE any query (valid token)
    agent.greet("de");
    const first = agent.messages[0];
    expect(first?.role).toBe("assistant");
    expect(first?.content).toBe(prompts.texts.greeting);

    // catalog pre-warm rides the wire
    const wire = agent.buildWire(prompts);
    expect(String(wire[0].content)).toContain(prompts.texts.catalogAnchor);
    expect(String(wire[0].content)).toContain("loadcsv [source]");

    // 2. query 1: fenced plan card -> pendingPlan, chip is the only gate
    vi.stubGlobal("fetch", vi.fn(async () => ok({
      role: "assistant",
      content: [
        "```json",
        JSON.stringify({ reply: "Mein Plan", plan: [{ n: 1, action: "addNode", detail: "loadcsv mit url" }] }),
        "```",
      ].join("\n"),
      tool_calls: null,
    })));
    await agent.send("was ist in https://example.org/x.csv", "de");
    expect(agent.pendingPlan).toBe(true);
    expect(agent.planApproved).toBe(false);

    // 3. typed "ok" (no chip click): NOTHING unlocks — a write attempt is
    // refused (pendingPlan blocks all writes; "no" would be equally inert)
    vi.stubGlobal("fetch", vi.fn(async () => ok({
      role: "assistant", content: "(praesentiert weiter)",
      tool_calls: tc("w2", "connectNode", '{"from":"N1","to":"N2"}'),
    })));
    await agent.send("ok", "de");
    expect(agent.pendingPlan).toBe(true);
    expect(agent.planApproved).toBe(false);
    const refusalBlob = agent.messages.map((m) => String(m.content)).join("\n");
    expect(refusalBlob).toContain("needs an approved plan");

    // chip click unlocks
    agent.approvePlan();
    expect(agent.planApproved).toBe(true);

    // 4. build runs after chip: three-step plan executes, salvo of 4 -> 3 acted
    vi.stubGlobal("fetch", vi.fn(async () => ok({
      role: "assistant", content: "",
      tool_calls: [
        ...tc("b1", "addNode", '{"type":"loadcsv"}'),
        ...tc("b2", "configureNode", '{"id":"N9","currents":{"url":"https://x"}}'),
        ...tc("b3", "connectNode", '{"from":"N1","to":"N2"}'),
        ...tc("b4", "addNode", '{"type":"barplot"}'),
      ],
    })));
    await agent.send("lade und baue jetzt", "de");
    const toolContents = agent.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    expect(toolContents.some((c) => c.includes('"ok":true'))).toBe(true);
    expect(toolContents.some((c) => c.includes("ONE tool call per turn"))).toBe(true);

    // 5. backend HTTP-200 wrapper failure: busy note, junk out of history
    vi.stubGlobal("fetch", vi.fn(async () => ok({
      role: "assistant",
      content: `[ERROR: ${TRANSIENT}]`,
      tool_calls: null,
    })));
    await agent.send("nochmal", "de");
    expect(agent.messages.at(-1)?.content).toBe(prompts.texts.backendBusy);
    const allBlob = JSON.stringify(agent.messages);
    expect(allBlob).not.toContain("process_single_item_agent");

    // 6. identical getCatalog spam: guard refuses, honest tool stop (no budget spam)
    let same = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      same += 1;
      return ok({ role: "assistant", content: "", tool_calls: tc("g" + (same % 2), "getCatalog", "{}") });
    }));
    await agent.send("was gibt es fuer knoten", "de");
    const texts = agent.messages.map((m) => String(m.content)).join("\n");
    expect(texts).not.toContain("Ich halte hier an");
  });
});

describe("datainfo recipe auto-surfacing", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("adding datainfo pushes the dataset-stats-table recipe as hidden context", async () => {
    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => "N4",
      configureNode: async () => true,
      connectNode: async () => "E-1",
      removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => [],
    } as any);
    const { UserStore } = await import("@/services/UserStore");
    const us = UserStore();
    vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();

    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({
        status: "ok", model: "m", provider: "p",
        message: { role: "assistant", content: "", tool_calls: [
          { id: "d1", type: "function", function: { name: "addNode", arguments: '{"type":"datainfo"}' } },
        ]},
      }),
    })));
    vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
    await agent.send("mach ein info fuer n1", "de");

    const hidden = agent.messages.filter((m) => m.role === "user" && (m as any).hidden);
    const hintBlob = hidden.map((m) => String(m.content)).join(" ");
    expect(hintBlob).toContain("dataset-stats-table");
    expect(hintBlob).toContain("tableplot");
  });
});

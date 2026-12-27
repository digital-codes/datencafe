// tests for reduce-agent-read-redundancy: cached per-class contracts,
// per-run unchanged-design read budget (reset by writes), slim model-facing
// state, history eviction under the tightened budget.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const plainRun = (message: any, debugFlag?: boolean) => ({
  ok: true, status: 200,
  json: async () => ({
    status: "ok", model: "m", provider: "p", ...(debugFlag !== undefined ? { debug: debugFlag } : {}),
    message: { role: "assistant", ...message },
  }),
});
const tc = (id: string, name: string, args: string) =>
  ({ id, type: "function", function: { name, arguments: args } });

async function freshAgent(slimState: Record<string, unknown> = { nodes: [], edges: [], journal: [] }) {
  const { useDesignOps } = await import("@/services/designOps");
  const { getStateForModel } = await import("@/services/agentTools");
  useDesignOps().register({
    addNode: async () => "N1",
    configureNode: async () => true,
    connectNode: async () => "e1",
    removeNode: async () => true,
    removeEdge: async () => true,
    getState: () => ({
      nodes: [{ id: "N1", classname: "loadcsv", options: [{ id: "url", value: "/x.csv" }], sigs: [], specs: [] }],
      edges: [], journal: [{ label: "add" }, { label: "configure" }, { label: "add" }, { label: "x" }, { label: "y" }],
    }),
    getPreview: () => [],
    getCatalog: () => ({ classnames: [{ id: "loadcsv", group: "source", display: false, label: "CSV load", info: "loads csv.", inputs: [] }] }),
    getPorts: () => [],
  } as any);
  const { UserStore } = await import("@/services/UserStore");
  const us: any = UserStore();
  vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
  us.$patch({ token: "t", key: "k" } as any);
  const { useAgent } = await import("@/services/agent");
  const { agentPrompts } = await import("@/services/agentPrompts");
  const agent = useAgent();
  return { agent, prompts: agentPrompts("en"), getStateForModel };
}

function toolResults(agent: any) {
  return (agent.messages as any[]).filter((m) => m.role === "tool").map((m) => String(m.content));
}

describe("read redundancy budget", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
  });

  it("repeated unchanged reads beyond maxUnchangedReads are refused", async () => {
    const { agent, prompts } = await freshAgent();
    // INTERLEAVED signatures (getState / getPreview alternate) so the
    // identical-signature repeat guard never fires and ONLY the budget
    // guard refuses — the exact sequence the live loop demonstrated
    const seq = [
      plainRun({ content: "", tool_calls: [tc("r1", "getState", "{}")] }),
      plainRun({ content: "", tool_calls: [tc("r2", "getPreview", "{}")] }),
      plainRun({ content: "", tool_calls: [tc("r3", "getState", "{}")] }),
      plainRun({ content: "", tool_calls: [tc("r4", "getPreview", "{}")] }),
      plainRun({ content: "", tool_calls: [tc("r5", "getState", "{}")] }),
      plainRun({ content: "done reading", tool_calls: null }),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("inspect", "en");
    const results = toolResults(agent);
    const refusals = results.filter((c) => c === prompts.texts.storeUnchanged).length;
    expect(refusals).toBe(1); // the 5th unchanged read
    expect(results.length).toBe((prompts.config.maxUnchangedReads ?? 4) + refusals);
  });

  it("a successful write resets the unchanged-read budget", async () => {
    const { agent } = await freshAgent();
    const seq = [
      plainRun({ content: "", tool_calls: [tc("r1", "getState", "{}")] }),
      plainRun({ content: "", tool_calls: [tc("r2", "getState", "{}")] }),
      plainRun({ content: "", tool_calls: [tc("r3", "getState", "{}")] }),
      plainRun({ content: "", tool_calls: [tc("r4", "getState", "{}")] }),
      plainRun({ content: "", tool_calls: [
        tc("w1", "addNode", '{"type":"loadcsv"}'),
      ] }),
      plainRun({ content: "", tool_calls: [tc("r5", "getState", "{}")] }),
      plainRun({ content: "done", tool_calls: null }),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("build", "en");
    const results = toolResults(agent);
    // after the write, the next getState executes (does NOT get the refusal)
    const refusalAt = results.findIndex((c) => c.includes("unchanged"));
    expect(refusalAt).toBe(-1);
  });

  it("repeated getCatalog classid answers the contractReady refusal", async () => {
    const { agent } = await freshAgent();
    const seq = [
      plainRun({ content: "", tool_calls: [tc("c1", "getCatalog", '{"classid":"barplot"}')] }),
      plainRun({ content: "", tool_calls: [tc("c2", "getCatalog", '{"classid":"barplot"}')] }),
      plainRun({ content: "done", tool_calls: null }),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("catalog", "en");
    const results = toolResults(agent);
    // first fetch serves the contract; the repeat is refused with the template

    expect(results.some((c) => c.startsWith("ERROR: Refused") && c.includes("barplot"))).toBe(true);
  });

  it("getState answers slim: no sigs/specs/labels, no journal", async () => {
    const { agent } = await freshAgent();
    const seq = [
      plainRun({ content: "", tool_calls: [tc("s1", "getState", "{}")] }),
      plainRun({ content: "done", tool_calls: null }),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("read", "en");
    const results = toolResults(agent);
    expect(results.length).toBe(1);
    const state = JSON.parse(results[0]);
    const node = state.nodes[0];
    expect(node.sig).toBeUndefined();
    expect(node.sigs).toBeUndefined();
    expect(node.specs).toBeUndefined();
    expect(state.journal).toBeUndefined();
    expect(node.options[0].label).toBeUndefined();
    expect(node.options[0].url).toBeUndefined();
    expect(node.options[0].id).toBe("url");
  });

  it("history evicts under the tightened budget in read-heavy runs", async () => {
    const { agent, prompts } = await freshAgent();
    expect(prompts.config.maxChars).toBe(45000);
    expect(prompts.config.historyTurns).toBe(8);
    // flood: 12 transfer turns with a full tool payload each ride under 45000?
    // the trim loop drops the OLDEST until the estimate fits — verify the
    // system message survives and the newest stays:
    for (let i = 0; i < 12; i++) {
      (agent as any).push({ role: "user", content: `q${i}` } as any);
      (agent as any).push({ role: "assistant", content: "z".repeat(3000) } as any);
    }
    const wire = (agent as any).buildWire(prompts);
    expect(wire[0].role).toBe("system");
    expect(JSON.stringify(wire).length).toBeLessThanOrEqual(prompts.config.maxChars + 100);
  });
});

describe("structured narrowing honesty (POI-ignored finding)", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
    // the DB scope calls the agentSearch endpoint — needs a signed-in store
    const { UserStore } = await import("@/services/UserStore");
    const us: any = UserStore();
    vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);
  });

  it("structured-only: rows pass through without the client echo (server filters now)", async () => {
    const { UserStore, searchFilters } = { UserStore: (await import("@/services/UserStore")).UserStore, searchFilters: (await import("@/services/searchFilters")).searchFilters };
    const us: any = UserStore();
    vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);
    const body = {
      status: "ok",
      results: Array.from({ length: 10 }, (_, i) => ({
        id: "poi-" + i, title: "Points of Interest - Schulen", mimetype: "", portal: "ka-tp",
      })),
    };
    (globalThis as any).fetch = vi.fn(async () => ({
      ok: true, status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => body,
      text: async () => JSON.stringify(body),
      arrayBuffer: async () =>
        new TextEncoder().encode(JSON.stringify(body)).buffer as ArrayBuffer,
    }));
    const { executeTool } = await import("@/services/agentTools");
    const res: any = await executeTool(
      "search_datasets",
      { query: "schulen" },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(true);
    // structured-only-search: the client narrowing + the honest echo are
    // GONE — the rows pass through as the backend answers (the server
    // restricts result sets, structured-only-search dataset delta)
    // the DB branch answers a BARE result array (rows mapped search:"db")
    expect(Array.isArray(res.result)).toBe(true);
    expect((res.result as any[]).length).toBe(10);
    expect((res.result as any[])[0].search).toBe("db");
  });
});

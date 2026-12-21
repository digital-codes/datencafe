// tests for the agent tool registry (phase 08): MCP-shaped manifests, write
// gating, invalid actions rejected against the app's real option/ports
// shapes (via designOps validators + real node class ports), bounded
// outputs and the stubbed CKAN result mapping.

import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());

const { executeTool, initTools, getTools, extractToolCalls } = await import("@/services/agentTools");
const { agentPrompts } = await import("@/services/agentPrompts");
const { useDesignOps, mapCurrents, validatePort } = await import("@/services/designOps");
const { JoinData } = await import("@/classes/JoinData");
const { resetProvenance, isKnownUrl, noteUrl, extractUrls } = await import("@/services/urlProvenance");
const template = (await import("@/assets/datasets.template.json")).default as {
  recommended: Array<{ resource: string }>;
};

// a fake design-ops sink: simulates the live workspace boundary (the real
// sink is registered by WorkFlow.vue; invalid actions surface here)
function makeSink(overrides: Partial<Record<string, any>> = {}) {
  const sink = {
    called: [] as string[],
    async addNode(type: string) {
      this.called.push("addNode:" + type);
      if (!["loadcsv", "joindata", "lineplot"].includes(type)) return null;
      return "N1";
    },
    async configureNode(id: string, currents: Record<string, unknown>) {
      this.called.push(`configureNode:${id}`);
      // honour the real option shapes: join-like option list
      return mapCurrents(joinOptions(), currents).ok;
    },
    async connectNode(from: string, to: string, toPort?: string) {
      this.called.push(`connectNode:${from}->${to}:${toPort ?? "-"}`);
      if (from === "ghost" || to === "ghost") return null;
      return "e1";
    },
    async removeNode(id: string) {
      this.called.push("removeNode:" + id);
      return id !== "ghost";
    },
    async removeEdge(id: string) {
      this.called.push("removeEdge:" + id);
      return id !== "ghost";
    },
    getState: () => ({
      nodes: [],
      edges: overrides.edges ?? [],
      journal: [],
    }),
    getPreview: () => [{ id: "N1", columns: ["a", "b"], rows: [["1", "x"]] }],
    getCatalog: () => ({
      classnames: [
        { id: "loadcsv", group: "source", display: false },
        { id: "lineplot", group: "display", display: true },
        { id: "tableplot", group: "display", display: true },
        { id: "joindata", group: "processing", display: false },
      ],
    }),
    getPorts: (classname: string) => {
      const live = new JoinData("PORTS", {});
      return classname === "joindata" ? (live.ports as string[]) : ["A"];
    },
  };
  Object.assign(sink, overrides);
  return sink;
}

// real-shaped join options (mode select value list + per-column selects),
// exactly the array a rebuilt JoinData node carries after its specs update
function joinOptions() {
  return [
    { id: "mode", type: "string", label: "Mode", select: true, value: ["inner", "outer", "left"], current: "inner" },
    { id: "month", type: "string", label: "month", column: true, select: true, value: ["Ignore", "First", "Second"], current: "First" },
    { id: "sales", type: "string", label: "sales", column: true, select: true, value: ["Ignore", "First", "Second"], current: "Ignore" },
  ];
}

const ctxNoWrite = { actor: "agent" as const, writeAllowed: false };
const ctxWrite = { actor: "agent" as const, writeAllowed: true };

// fetch() stub return the way TestFetch consumes it (arrayBuffer bytes)
function ckanResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    arrayBuffer: async () =>
      new TextEncoder().encode(JSON.stringify(payload)).buffer as ArrayBuffer,
  };
}

describe("agent tools", () => {
  let sink: ReturnType<typeof makeSink>;

  beforeEach(() => {
    setActivePinia(createPinia());
    agentPrompts("en"); // wires tool descriptions
    sink = makeSink();
    useDesignOps().register(sink as any);
  });

  it("exposes MCP-shaped manifests with descriptions and scriped tools", () => {
    const ms = initTools();
    expect(ms.length).toBeGreaterThanOrEqual(10);
    for (const m of ms) {
      expect(m.name).toMatch(/^[a-zA-Z_]+$/);
      expect(m.description.length).toBeGreaterThan(10);
      expect(m.inputSchema.type).toBe("object");
      expect(m.inputSchema.properties).toBeTypeOf("object");
    }
    const writes = getTools().filter((t) => t.write).map((t) => t.name);
    expect(writes).toEqual(["addNode", "configureNode", "connectNode", "removeNode", "removeEdge", "revertDesign"]);
  });

  it("refuses write tools without an approved plan", async () => {
    const r1 = await executeTool("addNode", { type: "loadcsv" }, ctxNoWrite);
    expect(r1.ok).toBe(false);
    expect(r1.error).toContain("refused");
    expect(sink.called.length).toBe(0);
    const r2 = await executeTool("removeNode", { id: "N1" }, ctxNoWrite);
    expect(r2.ok).toBe(false);
    expect(sink.called.length).toBe(0);
  });

  it("runs write tools once approved and traces them to the sink", async () => {
    const r = await executeTool("addNode", { type: "loadcsv" }, ctxWrite);
    expect(r.ok).toBe(true);
    expect((r.result as any).id).toBe("N1");
    expect(sink.called).toContain("addNode:loadcsv");
  });

  it("rejects invalid actions against the real option/ports shapes", async () => {
    // unknown node type: the error names valid ids (self-correction loop)
    const rUnknown = await executeTool("addNode", { type: "linechart" }, ctxWrite);
    expect(rUnknown.ok).toBe(false);
    expect(rUnknown.error).toContain("valid ids:");
    expect(rUnknown.error).toContain("lineplot"); // the model learns the fix
    // unknown option id (join options carry mode/month/sales)
    const bad1 = await executeTool(
      "configureNode",
      { id: "J", currents: { nonexistent: 1 } },
      ctxWrite
    );
    expect(bad1.ok).toBe(false);
    // select value outside the value list
    const bad2 = await executeTool(
      "configureNode",
      { id: "J", currents: { mode: "outer", month: "Third" } },
      ctxWrite
    );
    expect(bad2.ok).toBe(false);
    // valid set passes
    const good = await executeTool(
      "configureNode",
      { id: "J", currents: { mode: "outer", month: "First" } },
      ctxWrite
    );
    expect(good.ok).toBe(true);
    // unknown connection partner
    expect((await executeTool("connectNode", { from: "ghost", to: "N1" }, ctxWrite)).ok).toBe(false);
  });

  it("validates ports against real class declarations", async () => {
    const ports = sink.getPorts("joindata"); // real JoinData instance: A, B
    expect(ports).toEqual(["A", "B"]);
    expect(validatePort(ports, { A: true, B: false }, "B").ok).toBe(true);
    expect(validatePort(ports, { A: true, B: false }, "C").ok).toBe(false);
    // auto-pick: port B is free
    expect(validatePort(ports, { A: true, B: false }).port).toBe("B");
    // all occupied
    expect(validatePort(ports, { A: true, B: true }).ok).toBe(false);
  });

  it("first geocreate connect carries the two-port tip, second does not", async () => {
    agentPrompts("en");
    const geoSink = {
      called: [] as string[],
      async addNode() { return "G1"; },
      async configureNode() { return true; },
      async connectNode() { return "e1"; },
      async removeNode() { return true; },
      async removeEdge() { return true; },
      getState: () => ({
        nodes: [
          {
            id: "G1",
            classname: "geocreate",
            type: "proc",
            display: false,
            options: [],
            sigs: [],
            specs: [],
          },
        ],
        edges: [
          { id: "e1", from: "N8", to: "G1", toPort: "A", label: "" },
        ],
        journal: [],
      }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => ["A", "B"],
    };
    useDesignOps().register(geoSink as any);
    // one incoming edge: the coordinates input is still open -> tip
    const first = await executeTool("connectNode", { from: "N8", to: "G1" }, ctxWrite);
    expect(first.ok).toBe(true);
    const tip = (first.result as any).tip;
    expect(String(tip)).toContain("port B");
    expect(String(tip)).toContain("SAME source");
    // both inputs fed: no tip
    const nodes = (geoSink.getState() as any).nodes;
    (geoSink as any).getState = () => ({
      nodes,
      edges: [
        { id: "e1", from: "N8", to: "G1", toPort: "A", label: "" },
        { id: "e2", from: "N8", to: "G1", toPort: "B", label: "" },
      ],
      journal: [],
    });
    const second = await executeTool("connectNode", { from: "N9", to: "G1" }, ctxWrite);
    expect(second.ok).toBe(true);
    expect((second.result as any).tip).toBeUndefined();
    // non-geocreate target: never a tip
    const other = await executeTool("connectNode", { from: "N8", to: "j1" }, ctxWrite);
    expect(other.ok).toBe(true);
    expect((other.result as any).tip).toBeUndefined();
  });

  it("checks required arguments from the manifest", async () => {
    const r = await executeTool("addNode", {}, ctxWrite);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("missing required argument");
  });

  it("keeps outputs bounded (<=5 rows, bounded search mapping)", async () => {
    const p = await executeTool("getPreview", {}, ctxNoWrite);
    const rows = (p.result as any[])[0].rows;
    expect(rows.length).toBeLessThanOrEqual(5);
  });

  it("extracts tagged tool calls from small-model text (live-test regression)", () => {
    // the transcript from a granite-class model with empty arguments
    const empty = extractToolCalls(
      '<toolcall> {"type": "function", "arguments": {}} </toolcall>\nweiter'
    );
    expect(empty.calls.length).toBe(0);
    expect(empty.repairable).toBe(true); // tool name missing -> repair round
    expect(empty.stripped).toContain("weiter");
    // a proper tagged call
    const named = extractToolCalls(
      'Candidates:\n<toolcall>{"name": "search_datasets", "arguments": {"query": "luftdaten"}}</toolcall>'
    );
    expect(named.calls).toEqual([
      { tool: "search_datasets", arguments: { query: "luftdaten" } },
    ]);
    expect(named.stripped).toBe("Candidates:");
    // plain presentation text: no calls, no repair flag, content intact
    const plain = extractToolCalls("plain presentation text");
    expect(plain.calls.length).toBe(0);
    expect(plain.repairable).toBe(false);
    expect(plain.stripped).toBe("plain presentation text");
  });

  it("loose-parses prose-chatter around the JSON (granite tool-limit transcript)", () => {
    // the real refusal shape logged from granite4.2 (tool-use limit chatter
    // AFTER the answer must not break extraction)
    const chatter =
      '\nTool use limit: 1\n\n{"name": "getCatalog", "arguments": {}}\n\nI can\'t use the tool because I already used it once and now I have reached my tool use limit.<|tool_use_failed_reason|>You are allowed only';
    const ex = extractToolCalls(chatter);
    expect(ex.calls).toEqual([{ tool: "getCatalog", arguments: {} }]);
  });
});

let edgeSink: ReturnType<typeof makeSink>;
describe("removeEdge (edge editing)", () => {
  it("is registered as a write tool and gated", async () => {
    const t = getTools().find((x) => x.name === "removeEdge");
    expect(t?.write).toBe(true);
    const r = await executeTool("removeEdge", {}, ctxNoWrite);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("needs an approved plan");
  });

  it("removes by id", async () => {
    setActivePinia(createPinia());
    agentPrompts("en");
    edgeSink = makeSink();
    useDesignOps().register(edgeSink as any);
    const r = await executeTool("removeEdge", { id: "E-1" }, ctxWrite);
    expect(r.ok).toBe(true);
    expect(edgeSink.called).toContain("removeEdge:E-1");
  });

  it("resolves from/to to the edge id and grounds unknown matches", async () => {
    // the resolver reads getState().edges — extend the sink state for it
    setActivePinia(createPinia());
    agentPrompts("en");
    edgeSink = makeSink({
      edges: [{ id: "E-1", from: "N1", to: "N2", toPort: "A", label: "e1-A" }],
    });
    useDesignOps().register(edgeSink as any);
    const r = await executeTool(
      "removeEdge",
      { from: "N1", to: "N2" },
      ctxWrite
    );
    expect(r.ok).toBe(true);
    expect(edgeSink.called).toContain("removeEdge:E-1");

    const r2 = await executeTool(
      "removeEdge",
      { from: "ghost", to: "N2" },
      ctxWrite
    );
    expect(r2.ok).toBe(false);
    expect(r2.error).toContain("no edge matches from=ghost to=N2");
  });
});

describe("revertDesign (chat revert)", () => {
  it("is registered as a write tool", () => {
    const t = getTools().find((x) => x.name === "revertDesign");
    expect(t?.write).toBe(true);
  });

  it("is gated like every write", async () => {
    const r = await executeTool("revertDesign", {}, ctxNoWrite);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("needs an approved plan");
  });

  it("reverses through the journal executor, agent actor, labels reported", async () => {
    setActivePinia(createPinia());
    const { useJournal } = await import("@/services/journal");
    const journal = useJournal();
    const nCalls: string[] = [];
    journal.registerExecutor({
      addNode: async (spec) => {
        nCalls.push("addNode:" + spec.node.json.id);
        return true;
      },
      configureNode: async (spec) => {
        nCalls.push("configureNode:" + spec.id);
        return true;
      },
      connectNode: async () => true,
      removeNode: async (spec) => {
        nCalls.push("removeNode:" + spec.id);
        return true;
      },
      removeEdge: async () => true,
      clearWorkspace: async () => true,
      importSnapshot: async () => true,
    });
    journal.recordAdd("agent", "loadcsv1");
    journal.recordConfigure("user", "loadcsv1", [{ id: "sep", current: ";" }]);

    const r = await executeTool("revertDesign", { steps: 2 }, ctxWrite);
    expect(r.ok).toBe(true);
    const res = r.result as {
      requested: number;
      undone: Array<{ kind: string; actor: string; label: string }>;
    };
    expect(res.requested).toBe(2);
    expect(res.undone.map((u) => [u.kind, u.actor])).toEqual([
      ["configureNode", "user"],
      ["addNode", "agent"],
    ]);
    // reverse-order executor calls: configure undone first, then the add
    expect(nCalls[0]).toBe("configureNode:loadcsv1");
    expect(nCalls[1]).toBe("removeNode:loadcsv1");
  });

  it("excess request reverts what the tip offers and refuses honestly", async () => {
    setActivePinia(createPinia());
    const { useJournal } = await import("@/services/journal");
    const journal = useJournal();
    journal.registerExecutor({
      addNode: async () => true,
      configureNode: async () => true,
      connectNode: async () => true,
      removeNode: async () => true,
      removeEdge: async () => true,
      clearWorkspace: async () => true,
      importSnapshot: async () => true,
    });
    journal.recordAdd("agent", "n1");
    const r = await executeTool("revertDesign", { steps: 4 }, ctxWrite);
    expect(r.ok).toBe(true);
    const res = r.result as { undone: unknown[]; refused: string };
    expect(res.undone.length).toBe(1);
    expect(res.refused).toContain("reverted 1 of 4");
  });

  it("empty journal is a plain outcome, not an error", async () => {
    setActivePinia(createPinia());
    const r = await executeTool("revertDesign", {}, ctxWrite);
    expect(r.ok).toBe(true);
    const res = r.result as { undone: unknown[]; refused?: string };
    expect(res.undone).toEqual([]);
    expect(res.refused).toBe("nothing to undo");
  });
});

describe("wire normalisation (tagged-path tool results)", () => {
  it("relays tagged tool results as user context, native ones anchored", async () => {
    setActivePinia(createPinia());
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    // native path result: anchored (the loop marks wire-included messages)
    agent.push({ role: "tool", content: "{}", toolCallId: "call_1", toolName: "getCatalog", __wire: true } as any);
    // tagged path result: no tool_call_id, also wire-marked by runExtractedCalls
    agent.push({ role: "tool", content: "{...}", toolName: "getState", __wire: true } as any);
    const wire = agent.wireContents(agent.messages);
    const native = wire.find((m) => m.role === "tool");
    expect(native).toBeTruthy();
    expect((native as any).tool_call_id).toBe("call_1");
    const flattened = wire.find(
      (m) => m.role === "user" && String(m.content).startsWith("[tool result getState]")
    );
    expect(flattened).toBeTruthy();
  });
});

describe("wire budget trimming (buildWire)", () => {
  it("drops oldest history instead of stopping when the estimate overflows", async () => {
    setActivePinia(createPinia());
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    const prompt = (await import("@/services/agentPrompts")).agentPrompts("en");
    // flood history with big tool results (as the dead-locked session had)
    for (let i = 0; i < 20; i++) {
      agent.push({ role: "user", content: `question ${i}` } as any);
      agent.push({ role: "assistant", content: "x".repeat(2000) } as any);
      agent.push({ role: "tool", content: "y".repeat(4000), toolName: "getCatalog", __wire: true } as any);
    }
    const wire = agent.buildWire(prompt);
    const size = JSON.stringify(wire).length;
    expect(size).toBeLessThanOrEqual(prompt.config.maxChars);
    // the system prompt always survives; the newest entries are the last
    expect(wire[0].role).toBe("system");
    expect(wire.length > 2).toBe(true);
    // flattened tool results ride the wire COMPLETE (no mid-text cap)
    expect(String((wire[wire.length - 1] as any).content).startsWith("[tool result getCatalog]")).toBe(true);
    expect(String((wire[wire.length - 1] as any).content).endsWith("y".repeat(4000))).toBe(true);
  });

  it("tool payloads ride the wire complete — trimming applies to history, not text", async () => {
    setActivePinia(createPinia());
    const { useAgent } = await import("@/services/agent");
    const prompt = (await import("@/services/agentPrompts")).agentPrompts("en");
    const agent = useAgent();
    agent.push({ role: "tool", content: "z".repeat(20000), toolName: "getState", __wire: true } as any);
    // non-anchored (tagged-path) tool results are flattened user context;
    // the payload stays complete (improve-agent-mistral-loop-english-prompts:
    // bounds are counts, never char truncation)
    agent.push({ role: "tool", content: "z".repeat(5000), toolName: "getCatalog", __wire: true } as any);
    const wire = agent.buildWire(prompt);
    const flat = wire.find((m) => String(m.content).startsWith("[tool result getCatalog]"));
    expect(flat).toBeTruthy();
    const body = String(flat?.content);
    expect(body.endsWith("z".repeat(5000))).toBe(true);
    // the 20000-char payload, when it survives the budget trim, arrives
    // complete — trimming drops whole messages, never slices text
    const big = wire.find((m) => String(m.content).startsWith("zzz"));
    if (big) expect(String(big.content).endsWith("z".repeat(20000))).toBe(true);
  });
});

// geo porcelain: peek must decide the FORMAT (owner rule after the loadjson
// FeatureCollection miss, live report 2026-12-13) — loadgeo for
// FeatureCollections, and captured load warnings must be readable state
describe("peek_dataset format detection + warning capture", () => {
  it.beforeEach(async () => {
    const { createPinia, setActivePinia } = await import("pinia");
    setActivePinia(createPinia());
  });

  it("peek_dataset reports format geojson with the loadgeo hint for a FeatureCollection (not CSV garbage)", async () => {
    const fc = JSON.stringify({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { name: "Innenstadt-Ost", groesse: 84.1 }, geometry: { type: "Polygon" } },
        { type: "Feature", properties: { name: "Nordweststadt", groesse: 44.9 }, geometry: { type: "Polygon" } },
      ],
    });
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      headers: { get: () => "application/json" },
      arrayBuffer: async () => new TextEncoder().encode(fc).buffer,
    })));
    const { executeTool } = await import("@/services/agentTools");
    const out = (await executeTool("peek_dataset", { url: "https://example.org/stadtteile.json" }, { actor: "agent", writeAllowed: false })) as any;
    expect(out.ok).toBe(true);
    expect((out.result as any).format).toBe("geojson");
    expect((out.result as any).features).toBe(2);
    expect((out.result as any).hint).toContain("loadgeo");
    expect((out.result as any).hint).toContain("REFUSES FeatureCollections");
  });

  it("peek_dataset reports format json for structured JSON (not CSV)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      headers: { get: () => "application/json" },
      arrayBuffer: async () => new TextEncoder().encode(JSON.stringify([{ a: 1, b: "x" }, { a: 2, b: "y" }])).buffer,
    })));
    const { executeTool } = await import("@/services/agentTools");
    const out = (await executeTool("peek_dataset", { url: "https://example.org/data.json" }, { actor: "agent", writeAllowed: false })) as any;
    expect((out.result as any).format).toBe("json");
    expect((out.result as any).columns).toContain("a");
  });

  it("the csv path keeps its contract and carries format csv", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      headers: { get: () => "text/csv" },
      arrayBuffer: async () => new TextEncoder().encode("Stadtteil,Jahr\nA,2014\n").buffer,
    })));
    const { executeTool } = await import("@/services/agentTools");
    const out = (await executeTool("peek_dataset", { url: "https://example.org/x.csv" }, { actor: "agent", writeAllowed: false })) as any;
    expect((out.result as any).format).toBe("csv");
    expect((out.result as any).columns).toEqual(["Stadtteil", "Jahr"]);
  });
});

// ------------------------------------------------------ facet filters + related tool
describe("search_datasets facet filters + find_related_datasets", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    const { searchFilters } = (await import("@/services/searchFilters")) as any;
    searchFilters().clear();
    const userStore = (await import("@/services/UserStore")).UserStore();
    userStore.$patch({ token: "test-token" } as any);
    // overridable at instance level — the endpoint stubs never verify a JWT
    (userStore as any).jwtVerify = async () => true;
    (window as any).location = { hostname: "test host" } as any;
  });

  it("manifest carries the filter fields, facets flag and the related tool", async () => {
    const { manifests, initTools } = await import("@/services/agentTools");
    initTools();
    const ms = manifests();
    const sd = ms.find((m) => m.name === "search_datasets");
    for (const field of ["portals", "locations", "groups", "packages", "facets", "facetPackage"]) {
      expect((sd?.inputSchema.properties as any)[field]).toBeDefined();
    }
    const rel = ms.find((m) => m.name === "find_related_datasets");
    expect((rel?.inputSchema.properties as any)?.mode?.enum).toEqual(["siblings", "similar", "equivalents"]);
    expect(rel?.inputSchema.required).toEqual(["id", "mode"]);
  });

  it("injects chip filters for unset dimensions and stamps filterEcho", async () => {
    const { searchFilters } = await import("@/services/searchFilters");
    searchFilters().setPortal("bw");
    searchFilters().toggleLocation("karlsruhe");
    const calls: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: any) => {
        calls.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ status: "ok", results: [{ title: "t", portal: "bw" }] }) };
      })
    );
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool("search_datasets", { query: "spiel" }, { actor: "agent", writeAllowed: false });
    expect(res.ok).toBe(true);
    expect(calls[0].portals).toEqual(["bw"]); // chip scoping rides the portals array
    expect(calls[0].locations).toEqual(["karlsruhe"]);
    expect((res.result as any)[0].filterEcho).toEqual({ portals: ["bw"], locations: ["karlsruhe"] });
    expect((res.result as any)[0].search).toBe("db");
  });

  it("explicit tool arguments override chips", async () => {
    const { searchFilters } = await import("@/services/searchFilters");
    searchFilters().setPortal("bw");
    const calls: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: any) => {
        calls.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ status: "ok", results: [] }) };
      })
    );
    const { executeTool } = await import("@/services/agentTools");
    await executeTool(
      "search_datasets",
      { query: "x", portal: "ka-tp", locations: ["rastatt"] },
      { actor: "agent", writeAllowed: false }
    );
    expect(calls[0].portal).toBe("ka-tp");
    expect(calls[0].locations).toEqual(["rastatt"]);
    expect(calls[0].portals).toBeUndefined();
  });

  it("facets run on the indexed corpus for the db scope; live scope gets LIVE facet counts", async () => {
    const calls: any[] = [];
    const urls: string[] = [];
    const myFetch: any = async (url: string, init?: any) => {
      if (String(url).includes("/php/agentSearch.php")) {
        calls.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ status: "ok", results: [], facets: { portals: [{ value: "bw", count: 9982 }] } }) };
      }
      urls.push(String(url));
      return ckanResponse({
        success: true,
        result: {
          count: 440,
          results: [],
          search_facets: {
            res_format: { items: [{ name: "http://publications.europa.eu/resource/authority/file-type/CSV", display_name: "CSV", count: 241 }] },
            groups: { items: [{ name: "tran", display_name: "Transport", count: 296 }] },
            organization: { items: [{ name: "open-nrw", display_name: "Open.NRW", count: 106 }] },
          },
        },
      });
    };
    vi.stubGlobal("fetch", myFetch);
    const { executeTool } = await import("@/services/agentTools");
    // db scope: unchanged — facets ride the indexed corpus
    const dbRes = await executeTool(
      "search_datasets",
      { query: "x", facets: true },
      { actor: "agent", writeAllowed: false }
    );
    expect(dbRes.ok).toBe(true);
    expect(calls[0].facets).toBe(true);
    expect((dbRes.result as any).facets.portals[0]).toEqual({ value: "bw", count: 9982 });
    // live scope: facet counts come from the live CKAN API (facet.field ride)
    const liveRes = await executeTool(
      "search_datasets",
      { query: "x", facets: true, where: "portal" },
      { actor: "agent", writeAllowed: false }
    );
    expect(liveRes.ok).toBe(true);
    expect(urls[0]).toContain("https://ckan.govdata.de/api/3/action/package_search");
    expect(urls[0]).toContain(encodeURIComponent('["res_format","groups","organization"]'));
    const fr: any = (liveRes.result as any).facets;
    expect(fr.formats[0].label).toBe("CSV");
    expect(fr.groups[0].count).toBe(296);
    // degradation: db facets must NOT fall back to the live keyword search
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 502, json: async () => ({}) }))
    );
    const fail = await executeTool(
      "search_datasets",
      { query: "x", facets: true },
      { actor: "agent", writeAllowed: false }
    );
    expect(fail.ok).toBe(false);
    expect(String(fail.error)).toContain("agentSearch 502");
  });

  it("find_related_datasets happy path maps mode + rows; errors name the contract", async () => {
    const calls: any[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: any) => {
        calls.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ status: "ok", mode: "siblings", results: [{ id: "x" }] }) };
      })
    );
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool(
      "find_related_datasets",
      { id: "ka-tp:x:abc", mode: "siblings", rows: 9 },
      { actor: "agent", writeAllowed: false }
    );
    expect(res.ok).toBe(true);
    expect(calls[0].rows).toBe(6); // clamped to the endpoint maximum
    expect((res.result as any).mode).toBe("siblings");
    const bad = await executeTool(
      "find_related_datasets",
      { id: "ka-tp:x:abc", mode: "compare" },
      { actor: "agent", writeAllowed: false }
    );
    expect(bad.ok).toBe(false);
    expect(String(bad.error)).toContain("valid modes");
    const missing = await executeTool(
      "find_related_datasets",
      { mode: "similar" },
      { actor: "agent", writeAllowed: false }
    );
    expect(missing.ok).toBe(false);
    expect(String(missing.error)).toContain("required argument");
  });
});

// ------------------------------------------- URL provenance gate (loaders)
describe("URL provenance gate (agent loader urls)", () => {
  let psink: ReturnType<typeof makeSink>;
  beforeEach(async () => {
    resetProvenance();
    setActivePinia(createPinia());
    agentPrompts("en");
    // permissive sink: this describe exercises the tool-layer provenance
    // gate, not the option-shape validators (accept every configureNode)
    psink = makeSink({
      async configureNode(this: { called: string[] }, id: string) {
        this.called.push("configureNode:" + id);
        return true;
      },
    });
    useDesignOps().register(psink as any);
    const { searchFilters } = (await import("@/services/searchFilters")) as any;
    searchFilters().clear();
    const userStore = (await import("@/services/UserStore")).UserStore();
    userStore.$patch({ token: "test-token" } as any);
    (userStore as any).jwtVerify = async () => true;
    (window as any).location = { hostname: "test host" } as any;
  });

  it("search-result urls are tracked and configureNode accepts them (copy byte-for-byte)", async () => {
    initTools();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true, status: 200,
        json: async () => ({ status: "ok", results: [{ title: "t", portal: "ka-tp", url: "https://example.org/ka-r1.csv" }] }),
      }))
    );
    await executeTool("search_datasets", { query: "test" }, { actor: "agent", writeAllowed: false });
    expect(isKnownUrl("https://example.org/ka-r1.csv")).toBe(true);
    const r = await executeTool(
      "configureNode",
      { id: "L1", currents: { url: "https://example.org/ka-r1.csv" } },
      ctxWrite
    );
    expect(r.ok).toBe(true);
    expect(psink.called).toContain("configureNode:L1");
  });

  it("a fabricated loader url is refused with the fix named and nothing changed", async () => {
    const r = await executeTool(
      "configureNode",
      { id: "L1", currents: { url: "https://opendata.karlsruhe.de/dataset/00000000-0000-0000-0000-000000000000/download/fake.csv" } },
      ctxWrite
    );
    expect(r.ok).toBe(false);
    expect(String(r.error)).toContain("url not from a verified source");
    expect(String(r.error)).toContain("peek_dataset");
    expect(String(r.error)).toContain("Nothing was changed");
    expect(psink.called).not.toContain("configureNode:L1");
  });

  it("a user-pasted url passes the gate (extraction drives the note)", async () => {
    const sentence = "lad das: https://example.org/mine.csv.";
    for (const u of extractUrls(sentence)) noteUrl(u, "user");
    const r = await executeTool(
      "configureNode",
      { id: "L1", currents: { url: "https://example.org/mine.csv" } },
      ctxWrite
    );
    expect(r.ok).toBe(true);
  });

  it("catalogue seed urls pass after buildTools ran", async () => {
    initTools();
    expect(isKnownUrl(template.recommended[0].resource)).toBe(true);
    const r = await executeTool(
      "configureNode",
      { id: "L1", currents: { url: template.recommended[0].resource } },
      ctxWrite
    );
    expect(r.ok).toBe(true);
  });

  it("relative/local url values are not checked", async () => {
    const r = await executeTool(
      "configureNode",
      { id: "L1", currents: { url: "/data/sample.csv" } },
      ctxWrite
    );
    expect(r.ok).toBe(true);
    expect(psink.called).toContain("configureNode:L1");
  });

  it("an already-configured loader url in the design state passes", async () => {
    const loaderUrlOption = { id: "url", type: "url", label: "URL", value: "https://example.org/existing.csv" };
    const stateSink = {
      called: [] as string[],
      async addNode() { return "L1"; },
      async configureNode(this: { called: string[] }, id: string) {
        this.called.push("configureNode:" + id);
        return true;
      },
      async connectNode() { return "e1"; },
      async removeNode() { return true; },
      async removeEdge() { return true; },
      getState: () => ({
        nodes: [
          {
            id: "L0", classname: "loadcsv", type: "load", display: true,
            options: [loaderUrlOption],
            sigs: [], specs: [],
          },
        ],
        edges: [],
        journal: [],
      }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => ["A"],
    };
    useDesignOps().register(stateSink as any);
    const r = await executeTool(
      "configureNode",
      { id: "L1", currents: { url: "https://example.org/existing.csv" } },
      ctxWrite
    );
    expect(r.ok).toBe(true);
  });

  it("a peeked url counts as seen (echo on success only)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      headers: { get: () => "text/csv" },
      arrayBuffer: async () => new TextEncoder().encode("Stadtteil,Jahr\nA,2014\n").buffer,
    })));
    const peek = await executeTool("peek_dataset", { url: "https://example.org/peeked.csv" }, { actor: "agent", writeAllowed: false });
    expect(peek.ok).toBe(true);
    const r = await executeTool(
      "configureNode",
      { id: "L1", currents: { url: "https://example.org/peeked.csv" } },
      ctxWrite
    );
    expect(r.ok).toBe(true);
  });
});

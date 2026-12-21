// END-TO-END session replay (owner demand: I test, the owner only verifies):
// one realistic conversation against the REAL run loop — the incidents from
// the live tests all in one movie: greeting, catalog pre-warm, direct-op
// then refused second write, fenced plan card, chip approval, staged build,
// HTTP-200 backend failure wrapper, tool salvo, repeat spam, budget end.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const { noteUrl } = await import("@/services/urlProvenance");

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
    // (the scripted url https://x must read as session-seen for the
    // provenance gate — this test checks the build run, not the gate)
    noteUrl("https://x", "search");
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
    // writes are one-per-turn now (turn cap): the FIRST write executes, the
    // excess write calls get the actionable skip note + a wire answer,
    // re-issuable next turn
    expect(toolContents.some((c) => c.includes("Refused 'configureNode'"))).toBe(true);
    expect(toolContents.some((c) => c.includes("Refused 'connectNode'"))).toBe(true);
    expect(toolContents.some((c) => c.includes(prompts.texts.skipNote.split("'{name}'")[0]))).toBe(true);
    // the first salvo call still executed (answered with a result, not an error)
    expect(toolContents.some((c) => !c.startsWith("ERROR") && !c.startsWith("Refused '"))).toBe(true);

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

// the stateful fake workspace: real-ish option/edge semantics so the test
// can verify the RESULT DESIGN (topology + configuration), tolerant of the
// valid implementation variants the model may pick
type FakeNode = { id: string; classname: string; options: Record<string, unknown> };
type FakeEdge = { id: string; from: string; to: string; toPort: string; label: string };

const INPUT_PORTS: Record<string, string[]> = {
  loadcsv: [], loadjson: [], loadgeo: [], loadexcel: [],
  randomgen: [], realtime: [],
  datainfo: ["A"], tableplot: ["A"], lineplot: ["A"], barplot: ["A"],
  scatterplot: ["A"], histoplot: ["A"], linregress: ["A"],
  kmeanscluster: ["A"], pointmap: ["A"],
  addrows: ["A", "B"], joindata: ["A", "B"],
  renamecols: ["A"], grpitems: ["A"], aggvalues: ["A"], selrows: ["A", "B"], selvalues: ["A"],
};

// the fenced CSV from the live test (Stadtteil + Jahr + Anzahl)
const CSV_BODY = [
  "Stadtteil,Jahr,Anzahl",
  "Innenstadt-Ost,2014,3",
  "Innenstadt-Ost,2015,3",
  "Innenstadt-Ost,2016,3",
  "Nordweststadt,2014,5",
  "Nordweststadt,2015,6",
].join("\n");
const CSV_URL =
  "https://transparenz.karlsruhe.de/dataset/5e1001f4-2cef-4a37-b6c8-16896fa74678/resource/6a8f8357-8151-4afc-958a-dc869b284d79/download/spielflachenversorgung-kinderspielplatze.csv";
const STADTTEIL = "Nordweststadt";

describe("target-design replay (filter -> drop categories -> bar plot)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  function makeFakeWorkspace() {
    const design = {
      nodes: [] as FakeNode[],
      edges: [] as FakeEdge[],
      nextNode: 1,
      nextEdge: 1,
    };
    const free = (desired: string) => {
      const taken = new Set(design.nodes.map((n) => n.id));
      let id = desired;
      let k = 0;
      while (taken.has(id)) id = desired.replace(/(\d+)$/, "") + ++k;
      return id;
    };
    const sink = {
      addNode: async (type: string) => {
        const id = free("N" + design.nextNode++);
        design.nodes.push({ id, classname: type, options: {} });
        return id;
      },
      configureNode: async (id: string, currents: Record<string, unknown>) => {
        const n = design.nodes.find((x) => x.id === id);
        if (!n) return false;
        if (n.classname === "renamecols") {
          // drop rule: empty target marks the column deleted
          for (const [k, v] of Object.entries(currents)) {
            if (v === "") {
              n.options["__drop_" + k] = true;
            } else {
              n.options[k] = v;
            }
          }
          return true;
        }
        Object.assign(n.options, currents);
        return true;
      },
      connectNode: async (from: string, to: string, toPort?: string) => {
        const target = design.nodes.find((x) => x.id === to);
        if (!target) return null;
        const ports = INPUT_PORTS[target.classname] ?? [];
        const used = design.edges.filter((e) => e.to === to).map((e) => e.toPort);
        const wanted = toPort ?? ports.find((p) => !used.includes(p));
        if (!wanted || used.includes(wanted)) return null; // single occupancy
        const id = "E" + design.nextEdge++;
        design.edges.push({ id, from, to, toPort: wanted, label: "e" + design.nextEdge + "-" + wanted });
        return id;
      },
      removeNode: async (id: string) => {
        const idx = design.nodes.findIndex((x) => x.id === id);
        if (idx === -1) return false;
        design.nodes.splice(idx, 1);
        design.edges = design.edges.filter((e) => e.from !== id && e.to !== id);
        return true;
      },
      removeEdge: async (id: string) => {
        const idx = design.edges.findIndex((e) => e.id === id);
        if (idx === -1) return false;
        design.edges.splice(idx, 1);
        return true;
      },
      getState: () => ({
        nodes: design.nodes.map((n) => ({ id: n.id, classname: n.classname, options: [], specs: [] })),
        edges: design.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, toPort: e.toPort, label: e.label })),
        journal: [],
      }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: (classname: string) => INPUT_PORTS[classname] ?? [],
    };
    return { design, sink };
  }

  it("scripted model run: result design is close to the target (variants allowed)", async () => {
    const { useDesignOps } = await import("@/services/designOps");
    const { design, sink } = makeFakeWorkspace();
    useDesignOps().register(sink as any);

    const { UserStore } = await import("@/services/UserStore");
    const us = UserStore();
    vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);

    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    agent.greet("de");

    // ---- relay script (what a capable model would answer) -----------------
    const peekRelay = async () => ({
      ok: true, status: 200, text: async () => CSV_BODY,
      json: async () => plain("Spalten: Stadtteil, Jahr, Anzahl"),
    });
    const planRelay = async () => ({
      ok: true, status: 200,
      json: async () => ({
        status: "ok", model: "m", provider: "p",
        message: {
          role: "assistant",
          content: "```json\n" + JSON.stringify({
            reply: "Plan", plan: [
              { n: 1, action: "addNode", detail: "loadcsv url=" + CSV_URL },
              { n: 2, action: "addNode", detail: "selrows" },
              { n: 3, action: "configureNode", detail: "selrows mode=equal columns=Stadtteil filter=" + STADTTEIL },
              { n: 4, action: "addNode", detail: "renamecols (Stadtteil droppen)" },
              { n: 5, action: "addNode", detail: "barplot" },
              { n: 6, action: "connectNode", detail: "Kanten" },
            ],
          }) + "\n```",
          tool_calls: null,
        },
      }),
    });
    // one write call per relay round (the new turn cap); round 2 adds a
    // READ alongside the write to show reads execute while writes cap
    const buildRounds: Array<any[]> = [
      [...tc("s1", "addNode", '{"type":"loadcsv"}')],
      [...tc("s2", "configureNode", JSON.stringify({ id: "N1", currents: { url: CSV_URL } }))],
      [...tc("s3", "addNode", '{"type":"selrows"}')],
      [...tc("s4", "getState", "{}"), ...tc("s5", "connectNode", '{"from":"N1","to":"N2"}')],
      [...tc("s6", "configureNode", JSON.stringify({ id: "N2", currents: { mode: "equal", columns: "Stadtteil", filter: STADTTEIL } }))],
      [...tc("s7", "getState", "{}"), ...tc("s8", "addNode", '{"type":"renamecols"}')],
      [...tc("s9", "connectNode", '{"from":"N2","to":"N3"}')],
      [...tc("s10", "configureNode", JSON.stringify({ id: "N3", currents: { Stadtteil: "" } }))],
      [...tc("s11", "addNode", '{"type":"barplot"}')],
      [...tc("s12", "connectNode", '{"from":"N3","to":"N4"}')],
      [...tc("s13", "configureNode", JSON.stringify({ id: "N4", currents: { xaxis: "Jahr", yaxis: "Anzahl" } }))],
    ];
    const buildRelay = async () => {
      const round = buildRounds.shift();
      if (!round) return plain("Fertig gebaut.");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: "ok",
          model: "m",
          provider: "p",
          message: { role: "assistant", content: "", tool_calls: round },
        }),
      };
    };

    vi.stubGlobal("fetch", vi.fn(peekRelay));
    await agent.send("was ist in " + CSV_URL, "de");

    // turn 2: fenced plan card (recipes filter-by-data-class + drop)
    vi.stubGlobal("fetch", vi.fn(planRelay));
    await agent.send("mach", "de");
    expect(agent.pendingPlan).toBe(true);

    // turn 3: chip click -> the build executes
    agent.approvePlan();
    vi.stubGlobal("fetch", vi.fn(buildRelay));
    await agent.send("ja, baue", "de");

    // ---- result-design verification (target: load -> selrows -> drop the
    // categorical column -> barplot by Jahr/Anzahl; ids may differ) ---------
    const load = design.nodes.filter((n) => n.classname === "loadcsv");
    expect(load.length).toBe(1);
    expect(load[0].options.url).toBe(CSV_URL);

    const selrows = design.nodes.filter((n) => n.classname === "selrows");
    expect(selrows.length).toBe(1);
    expect(selrows[0].options.mode).toBe("equal");
    expect(selrows[0].options.columns).toBe("Stadtteil");
    expect(selrows[0].options.filter).toBe(STADTTEIL);

    const renames = design.nodes.filter((n) => n.classname === "renamecols" && n.options["__drop_Stadtteil"]);
    expect(renames.length).toBe(1);

    const barplots = design.nodes.filter((n) => n.classname === "barplot");
    expect(barplots.length).toBe(1);
    expect(barplots[0].options.xaxis).toBe("Jahr");
    expect(barplots[0].options.yaxis).toBe("Anzahl");

    const edgeChain = (fromClass: string, toClass: string) =>
      design.edges.some((e) => {
        const f = design.nodes.find((n) => n.id === e.from);
        const t = design.nodes.find((n) => n.id === e.to);
        return f?.classname === fromClass && t?.classname === toClass;
      });
    expect(edgeChain("loadcsv", "selrows")).toBe(true);
    expect(edgeChain("selrows", "renamecols")).toBe(true);
    expect(edgeChain("renamecols", "barplot")).toBe(true);

    // hard invariants: unique node ids, unique edge labels, no strays
    const ids = design.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    const labels = design.edges.map((e) => e.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(design.nodes.length).toBe(4);
    expect(design.edges.length).toBe(3);
  });
});

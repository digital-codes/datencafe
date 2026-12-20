// integration tests for the 0.8 design exchange (phase 07). A spec-less
// (e.g. migrated 0.7) design imported into the real node classes must
// restore saved choices after the schema rebuild and compute the pipeline
// dependency-ordered; a spec-carrying 0.8 export re-imported into a fresh
// store must reproduce configs, specs, sigs and story without any rebuild
// of options; a lightweight (no-data) import must defer, never clear.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import eventBus from "@/services/eventBus";
import { DelayTimer } from "@/services/DelayTimer";

// DcNode instantiates stores at module scope - set up Pinia first.
setActivePinia(createPinia());

const { DcNode } = await import("@/classes/DcNode");
const { LoadCsv } = await import("@/classes/LoadCsv");
const { JoinData } = await import("@/classes/JoinData");
const { RenameCols } = await import("@/classes/RenameCols");
const { GrpItems } = await import("@/classes/GrpItems");
const { AggValues } = await import("@/classes/AggValues");
const { LinePlot } = await import("@/classes/LinePlot");
const { RealTime } = await import("@/classes/RealTime");
const {
  topoOrder,
  buildFlowSection,
  migrateV07toV08,
  validateDesign,
  DESIGN_VERSION,
} = await import("@/services/designDoc");
import { DataFrame } from "dflib";

// filled by the round-trip test (declared early for the cleanup hook)
let createdRoundTrip: any[] = [];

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

// ---------------------------------------------------------------
// fixture: srcA (month,sales) + srcB (month,price) -> join1 -> ren1 ->
// grp1, ren1 -> vis1, realtime rt1 isolated, srcC -> agg1. Saved choices:
// join on month with mode outer, rename sales -> revenue, group by revenue,
// aggregate cat/val with fillna Backfill.

const srcA = [
  { month: "Jan", sales: 1 },
  { month: "Feb", sales: 2 },
  { month: "Mar", sales: 3 },
];
const srcB = [
  { month: "Jan", price: 10 },
  { month: "Feb", price: 20 },
  { month: "Apr", price: 40 },
];
const srcC = [
  { cat: "A", val: 1 },
  { cat: "A", val: NaN },
  { cat: "B", val: 3 },
];

const edges = [
  { id: "e1", from: "srcA", to: "join1", toPort: "A" },
  { id: "e2", from: "srcB", to: "join1", toPort: "B" },
  { id: "e3", from: "join1", to: "ren1", toPort: "A" },
  { id: "e4", from: "ren1", to: "grp1", toPort: "A" },
  { id: "e5", from: "ren1", to: "vis1", toPort: "A" },
];

// spec-less records (as a migrated 0.7 document arrives)
const specLessNodes = [
  {
    id: "srcA",
    name: "srcA",
    classname: "loadcsv",
    config: {},
    sigs: [],
  },
  {
    id: "srcB",
    name: "srcB",
    classname: "loadcsv",
    config: {},
    sigs: [],
  },
  {
    id: "join1",
    name: "join1",
    classname: "joindata",
    config: {
      pop: "mixed",
      options: [
        { id: "mode", type: "string", label: "Mode", select: true, value: ["inner", "outer", "left"], current: "outer" },
        { id: "month", type: "string", label: "month", column: true, select: true, value: ["Ignore", "First", "Second"], current: "First" },
        { id: "sales", type: "string", label: "sales", column: true, select: true, value: ["Ignore", "First", "Second"], current: "Ignore" },
      ],
    },
    sigs: [
      { signal: "UPD-srcA", port: "A" },
      { signal: "UPD-srcB", port: "B" },
    ],
  },
  {
    id: "ren1",
    name: "ren1",
    classname: "renamecols",
    config: {
      pop: "mixed",
      options: [
        { id: "month", type: "string", label: "month", select: false, value: "month", current: "month" },
        { id: "sales", type: "string", label: "sales", select: false, value: "sales", current: "revenue" },
        { id: "price", type: "string", label: "price", select: false, value: "price", current: "price" },
      ],
    },
    sigs: [{ signal: "UPD-join1", port: "A" }],
  },
  {
    id: "grp1",
    name: "grp1",
    classname: "grpitems",
    config: {
      pop: "mixed",
      options: [
        { id: "group", type: "string", label: "Select Group", select: true, current: "revenue" },
      ],
    },
    sigs: [{ signal: "UPD-ren1", port: "A" }],
  },
  {
    id: "agg1",
    name: "agg1",
    classname: "aggvalues",
    config: {
      pop: "mixed",
      options: [
        { id: "fillna", type: "string", label: "Fill NA (aggregates)", select: true, current: "Backfill" },
        { id: "cat", type: "string", label: "cat", select: true, current: "Group" },
        { id: "val", type: "string", label: "val", select: true, current: "Sum" },
      ],
    },
    sigs: [{ signal: "UPD-srcC", port: "A" }],
  },
  {
    id: "vis1",
    name: "vis1",
    classname: "lineplot",
    config: {
      pop: "mixed",
      options: [{ id: "xaxis", type: "string", label: "X-Axis", select: true, current: "month" }],
    },
    sigs: [{ signal: "UPD-ren1", port: "A" }],
  },
  {
    id: "rt1",
    name: "rt1",
    classname: "realtime",
    config: {
      pop: "value",
      options: [
        { id: "device", type: "string", label: "Device", value: "d1" },
        { id: "pwd", type: "string", label: "Password", value: "p1" },
        { id: "endpoint", type: "string", label: "Endpoint", value: "wss://example.org/ws" },
        { id: "run", type: "number", label: "Connect", value: "1" },
      ],
    },
    sigs: [],
  },
];

// deterministic 0.7-shaped document (nodes deliberately shuffled to prove
// order independence of the import)
function makeDoc(fullData: boolean) {
  return {
    version: "0.7",
    flow: {
      elements: [
        ...specLessNodes.map((n, i) => ({
          data: {
            id: n.id,
            name: n.name,
            instance: { id: n.id, name: n.name, type: "proc", display: 0 },
            type: { name: n.classname, shp: "roundrectangle", bd: "#000", img: "" },
          },
          position: { x: 10 * i, y: 20 * i },
        })),
        ...edges.map((e) => ({
          data: { id: e.id, source: e.from, target: e.to, port: e.toPort },
        })),
      ],
    },
    nodes: [...specLessNodes].sort(() => -0.5), // reversed order
    data: [
      { id: "srcA", data: fullData ? srcA : {}, root: true, loaded: fullData, meta: {} },
      { id: "srcB", data: fullData ? srcB : {}, root: true, loaded: fullData, meta: {} },
      { id: "srcC", data: fullData ? srcC : {}, root: true, loaded: fullData, meta: {} },
    ],
    next: 8,
    story: { title: "Round Trip", author: "phase07" },
  };
}

// mirrors the WorkFlow.initFlow instantiation steps (0.7 migration,
// topological order, config/specs restore, configured flag, signalling)
// without the canvas
async function simulateImport(design: any) {
  const doc = design.version === "0.7" ? migrateV07toV08(design) : design;
  const factories: Record<string, any> = {
    loadcsv: (id: string) => new LoadCsv(id, {}),
    joindata: (id: string) => new JoinData(id, {}),
    renamecols: (id: string) => new RenameCols(id, {}),
    grpitems: (id: string) => new GrpItems(id, {}),
    aggvalues: (id: string) => new AggValues(id, {}),
    lineplot: (id: string) => {
      const plot: any = new LinePlot(id, {});
      plot.draw = async () => {}; // jsdom: no echarts canvas target
      return plot;
    },
    realtime: (id: string) => new RealTime(id, {}),
  };
  const created: any[] = [];
  const ordered = topoOrder<any>(doc.nodes, doc.flow.edges);
  for (const n of ordered) {
    const instance = factories[n.classname](n.id);
    if (!instance) continue;
    instance.config = n.config;
    if (Array.isArray(n.specs)) {
      instance.specs = n.specs;
    }
    if (n.config?.options?.length > 0) {
      instance.configured = true;
    }
    // generators auto-run except realtime (phase 05 guard) - rt1 excluded
    for (const s of n.sigs ?? []) {
      await instance.msgOn(s.signal, s.port);
    }
    created.push(instance);
  }
  return created;
}

async function emitRoots(ids: string[]) {
  for (const id of ids) {
    await eventBus.emit("UPD-" + id);
    await DelayTimer(50);
  }
  await DelayTimer(300);
}

function liveNodes(instances: any[]) {
  return instances.map((i) => i.json());
}

// detach every handler so finished tests do not intercept later emits
function detach(instances: any[]) {
  for (const i of instances) {
    try {
      i.signals.forEach((s: { signal: string }) => i.msgOff(s.signal));
    } catch {
      /* already detached */
    }
  }
}

describe("0.8 design exchange round trip", () => {
  let createdLegacy: any[] = [];

  beforeEach(() => {
    setActivePinia(createPinia());
    FakeSocket.instances = [];
    (globalThis as any).WebSocket = FakeSocket;
    DcNode.providers.clear();
  });

  afterEach(() => {
    detach(createdLegacy);
    detach(createdRoundTrip);
  });

  it("imports a spec-less design in shuffled order and keeps every saved choice", async () => {
    const doc = makeDoc(true);
    // providers filled like initFlow: data section first
    DcNode.providers.init(doc.data);
    createdLegacy = await simulateImport(doc);

    // no graph wiring here beyond signals: trigger the roots like initFlow
    await emitRoots(["srcA", "srcB", "srcC"]);

    // join: rebuilt WITH restored selections (method keys + mode + join keys)
    const join = createdLegacy.find((i) => i.id == "join1");
    // the folded layout carries the method option FIRST (legacy keyed
    // designs keep behaving as keys, design decision 1)
    expect(join.config.options[0].id).toBe("method");
    expect(join.config.options[0].current).toBe("keys");
    expect(join.config.options[1].current).toBe("outer");
    expect(join.config.options.find((o: any) => o.id == "month").current).toBe(
      "First"
    );
    // and the restored selections actually produced output
    expect(DcNode.providers.hasData("join1")).toBe(true);
    const joined = new DataFrame(DcNode.providers.getDataById("join1"));
    expect(joined.columnNames()).toEqual(["month", "sales", "price"]);

    // rename: the saved rename (sales -> revenue) survived the rebuild
    const ren = createdLegacy.find((i) => i.id == "ren1");
    expect(
      ren.config.options.find((o: any) => o.id == "sales").current
    ).toBe("revenue");
    // ... and was applied to the computed output
    expect(DcNode.providers.hasData("ren1")).toBe(true);
    const renamed = new DataFrame(DcNode.providers.getDataById("ren1"));
    expect(renamed.columnNames()).toEqual(["month", "revenue", "price"]);

    // group: the saved grouping column survived and was applied
    const grp = createdLegacy.find((i) => i.id == "grp1");
    expect(grp.config.options[0].current).toBe("revenue");
    expect(DcNode.providers.hasData("grp1")).toBe(true);

    // aggvalues: saved roles + fill strategy survived and the aggregate ran
    const agg = createdLegacy.find((i) => i.id == "agg1");
    expect(agg.config.options.find((o: any) => o.id == "cat").current).toBe("Group");
    expect(agg.config.options.find((o: any) => o.id == "val").current).toBe("Sum");
    expect(agg.config.options.find((o: any) => o.id == "fillna").current).toBe("Backfill");
    expect(DcNode.providers.hasData("agg1")).toBe(true);
    const aggregated = new DataFrame(DcNode.providers.getDataById("agg1"));
    expect(aggregated.columnNames()).toEqual(["cat", "val"]);

    // viz node: saved axis restored after its own rebuild+merge
    const vis = createdLegacy.find((i) => i.id == "vis1");
    expect(
      vis.config.options.find((o: any) => o.id == "xaxis").current
    ).toBe("month");

    // realtime: stored config with run=1 never auto-connects (phase 05)
    const rt = createdLegacy.find((i) => i.id == "rt1");
    expect(String(rt.config.options.find((o: any) => o.id == "run").value)).toBe(
      "1"
    );
    expect(FakeSocket.instances.length).toBe(0);
  });

  it("exports the live state as a valid 0.8 document that re-imports equivalently", async () => {
    // reuse the legacy import as the live state under test
    const doc = makeDoc(true);
    DcNode.providers.init(doc.data);
    createdLegacy = await simulateImport(doc);
    await emitRoots(["srcA", "srcB", "srcC"]);
    const before = liveNodes(createdLegacy);

    // simulate generateFlowUrl: flow section from the live list, node
    // records via json() (now including specs)
    const flow = buildFlowSection(
      createdLegacy.map((inst, i) => ({
        id: inst.id,
        x: 10 * i,
        y: 20 * i,
        visual: { shape: "rect" as const, border: "#000", icon: null },
        classname: inst.classname,
      })),
      edges
    );
    const exported = {
      version: DESIGN_VERSION,
      flow,
      nodes: before,
      data: DcNode.providers.json(),
      next: 8,
      story: { title: "Round Trip", author: "phase07" },
    };
    expect(
      validateDesign(exported, {
        loadcsv: {},
        joindata: { ports: ["A", "B"] },
        renamecols: { ports: ["A"] },
        grpitems: { ports: ["A"] },
        aggvalues: { ports: ["A"] },
        lineplot: { ports: ["A"] },
        realtime: { ports: [] },
      }).filter((i) => i.severity === "error")
    ).toEqual([]);
    // story and graph survive the export byte-for-byte
    expect(exported.story).toEqual(doc.story);
    expect(exported.flow.edges).toEqual(edges);

    // ---- re-import into a fresh store (fresh instances, same services)
    DcNode.providers.clear();
    DcNode.providers.init(exported.data);
    createdRoundTrip = await simulateImport(exported);
    await emitRoots(["srcA", "srcB", "srcC"]);
    const afterNodes = liveNodes(createdRoundTrip);

    // node records equal: config, sigs and specs reproduced
    const strip = (recs: any[]) =>
      recs.map((r) => ({
        id: r.id,
        name: r.name,
        classname: r.classname,
        config: r.config,
        sigs: r.sigs,
        specs: r.specs,
      }));
    expect(strip(afterNodes)).toEqual(strip(before));

    // the computed pipeline data is reproduced without any schema rebuild
    const renamed = new DataFrame(DcNode.providers.getDataById("ren1"));
    expect(renamed.columnNames()).toEqual(["month", "revenue", "price"]);
    expect(DcNode.providers.hasData("grp1")).toBe(true);
    expect(DcNode.providers.hasData("agg1")).toBe(true);
    const reAggregated = new DataFrame(DcNode.providers.getDataById("agg1"));
    expect(reAggregated.columnNames()).toEqual(["cat", "val"]);
    // realtime still idle on re-import
    expect(FakeSocket.instances.length).toBe(0);
  });

  it("defers a lightweight import without clearing saved choices", async () => {
    const doc = makeDoc(false); // data emptied like a lightweight export
    DcNode.providers.init(doc.data);
    createdLegacy = await simulateImport(doc);

    const join = createdLegacy.find((i) => i.id == "join1");
    const savedOptions = JSON.parse(JSON.stringify(join.config.options));

    // no roots are loaded -> no automatic cascade; updates fire later on
    // data arrival and must defer, not clear
    await emitRoots([]); // no-op settle
    await eventBus.emit("UPD-srcA");
    await DelayTimer(200);

    expect(join.config.options.length).toBeGreaterThan(0);
    expect(join.config.options).toEqual(savedOptions);
    expect(DcNode.providers.hasData("srcA")).toBe(false);
    // nothing computed downstream
    expect(DcNode.providers.exists("join1")).toBe(true);
    expect(DcNode.providers.hasData("join1")).toBe(false);
    // realtime stays idle
    expect(FakeSocket.instances.length).toBe(0);
  });
});

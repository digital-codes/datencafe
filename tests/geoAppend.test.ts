// tests for add-geo-append-node: the geoappend processor stacks two
// FeatureCollections (A then B, properties pass through, crs from A),
// caps the combined set with the geo feature cap, refuses one-sided /
// wrong-payload inputs with port-naming diagnostics, and the registry
// wiring pins (factory case, INPUT_PORTS, nodeTypes entry).
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { readFileSync } from "node:fs";

// the pubstore stub: getDataById serves the fixture map, update captures
const h = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  const lastUpdate: { id: string; data: any } = { id: "", data: null };
  const stub = {
    add: async () => {},
    exists: async () => true,
    getMeta: async () => ({ date: "", storagetype: "" }),
    update: async (id: string, payload: unknown) => {
      lastUpdate.id = id;
      lastUpdate.data = JSON.parse(JSON.stringify(payload));
    },
    getDataById: async (id: string) => data[id],
  };
  return { stub, data, lastUpdate };
});
vi.mock("@/services/PubStore", () => ({ PubStore: () => h.stub }));
import { DcNode } from "@/classes/DcNode";

const FC = (n: number, tag: string) => ({
  type: "FeatureCollection",
  ...(tag === "A" ? { crs: { type: "name", properties: { name: "EPSG:25832-ish" } } } : {}),
  features: Array.from({ length: n }, (_, i) => ({
    type: "Feature",
    properties: { src: tag, i },
    geometry: { type: "Point", coordinates: [8 + i * 0.01, 49] },
  })),
});

beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetModules();
  h.data["N1"] = FC(2, "A");
  h.data["N2"] = FC(3, "B");
  h.lastUpdate.id = "";
  h.lastUpdate.data = null;
});

async function freshNode() {
  const { useDesignOps } = await import("@/services/designOps");
  useDesignOps().register({
    addNode: async () => "N1",
    configureNode: async () => true,
    connectNode: async () => "e1",
    removeNode: async () => true,
    removeEdge: async () => true,
    getState: () => ({ nodes: [], edges: [] }),
    getPreview: () => [],
    getCatalog: () => ({ classnames: [] }),
    getPorts: () => [],
  } as never);
  const { GeoAppend } = await import("@/classes/GeoAppend");
  return new GeoAppend("GA1", { label: "Append Features" } as never);
}

const asRunner = (node: unknown) => node as { updated: (m: string) => Promise<void>; signals: unknown };

describe("geoappend processor", () => {
  it("stacks two FeatureCollections (A then B, properties kept, crs from A)", async () => {
    const node = await freshNode();
    asRunner(node).signals = [
      { port: "A", signal: "UPD-N1" },
      { port: "B", signal: "UPD-N2" },
    ];
    await asRunner(node).updated("UPD-N1-N2");
    const out = h.lastUpdate.data;
    expect(h.lastUpdate.id).toBe("GA1");
    expect(out.features.length).toBe(5);
    expect(out.features[0].properties.src).toBe("A");
    expect(out.features[4].properties.src).toBe("B");
    expect(out.crs.properties.name).toContain("EPSG:25832");
    expect(out.storagetype ?? "featureset").toBe("featureset");
  });

  it("caps the combined set at the geo feature cap with a note", async () => {
    const { DATASET_LOADGEO_FEATURE_MAX } = await import("@/services/generatedConstants");
    h.data["N1"] = FC(DATASET_LOADGEO_FEATURE_MAX, "A");
    h.data["N2"] = FC(5, "B");
    const alertSpy = vi.fn();
    vi.stubGlobal("alert", alertSpy);
    const node = await freshNode();
    asRunner(node).signals = [
      { port: "A", signal: "UPD-N1" },
      { port: "B", signal: "UPD-N2" },
    ];
    await asRunner(node).updated("UPD-N1-N2");
    expect(h.lastUpdate.data.features.length).toBe(DATASET_LOADGEO_FEATURE_MAX);
    expect(alertSpy.mock.calls.some((c) => String(c[0]).includes("features"))).toBe(true);
  });

  it("refuses one-sided / wrong-payload inputs with port-naming diagnostics", async () => {
    const node = await freshNode();
    asRunner(node).signals = [
      { port: "A", signal: "UPD-N1" },
      { port: "B", signal: "UPD-N2" },
    ];
    h.data["N2"] = [[1, 2]]; // a dataframe on B
    const prints: string[] = [];
    vi.spyOn(console, "log").mockImplementation((m: unknown) => prints.push(String(m)));
    await asRunner(node).updated("UPD-N1-N2");
    expect(h.lastUpdate.data).toBeNull();
    expect(prints.some((p) => p.includes("port B carries dataframe"))).toBe(true);

    h.data["N1"] = [[1]];
    h.data["N2"] = FC(2, "B");
    await asRunner(node).updated("UPD-N1-N2");
    expect(prints.some((p) => p.includes("port A carries dataframe"))).toBe(true);
    expect(h.lastUpdate.data).toBeNull();
  });
});

describe("geoappend registry wiring", () => {
  it("nodeTypes entry is expert/processing/featureset with bounded texts", async () => {
    const d = JSON.parse(readFileSync("src/assets/nodes/nodeTypes.json", "utf8"));
    const e = d["geoappend"];
    expect(e).toBeTruthy();
    expect(e.expert).toBe(true);
    expect(e.out).toBe("featureset");
    expect(e.function.length).toBeLessThanOrEqual(600);
    expect(e.en.info.length).toBeLessThanOrEqual(300);
    expect(e.de.info.length).toBeLessThanOrEqual(300);
  });

  it("WorkFlow INPUT_PORTS + factory carry the node", () => {
    const wf = readFileSync("src/components/WorkFlow.vue", "utf8");
    expect(wf).toContain('geoappend: ["A", "B"]');
    const f = readFileSync("src/services/NodeFactory.ts", "utf8");
    expect(f).toContain('case "geoappend"');
  });
});

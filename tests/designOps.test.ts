// designOps store tests: configure error contract (phase 08 live test).
// The agent self-correction needs to distinguish unknown node ids from
// invalid option ids, and real configure() exceptions (e.g. "Invalid
// config at run") must surface as-is instead of being swallowed into a
// misleading "invalid option" message.
import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useDesignOps, boundCatalogInfo, uniqueIdWithin, type DesignOpsSink } from "@/services/designOps";

const baseSink = (over: Partial<DesignOpsSink> = {}): DesignOpsSink => ({
  addNode: async () => "N1",
  configureNode: async () => true,
  connectNode: async () => "E1",
  removeNode: async () => true,
  removeEdge: async () => true,
  getState: () => ({
    nodes: [
      {
        id: "N5",
        classname: "randomgen",
        type: "gen",
        display: false,
        options: [
          { id: "cols", value: "1" },
          { id: "text", value: "1" },
          { id: "rows", value: "10" },
        ],
        sigs: [],
        specs: [],
      },
    ],
    edges: [],
    journal: [],
  }),
  getPreview: () => [],
  getCatalog: () => ({ classnames: [] }),
  getPorts: () => [],
  ...over,
});

describe("designOps configure error contract", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("invalid option error names the bad ids and the valid ones", async () => {
    const ops = useDesignOps();
    ops.register(baseSink({ configureNode: async () => false }));
    await expect(ops.configureNode("N5", { outputCount: 3 })).rejects.toThrow(
      /invalid option id\(s\): outputCount; valid ids: cols, text, rows/
    );
  });

  it("unknown node id is reported as such", async () => {
    const ops = useDesignOps();
    ops.register(baseSink({ configureNode: async () => false }));
    await expect(ops.configureNode("N9", { cols: 3 })).rejects.toThrow(
      /unknown node id/
    );
  });

  it("configure() exceptions from the node class propagate unchanged", async () => {
    const ops = useDesignOps();
    ops.register(
      baseSink({
        configureNode: async () => {
          throw new Error("Invalid config at run");
        },
      })
    );
    await expect(ops.configureNode("N5", { run: 1 })).rejects.toThrow(
      "Invalid config at run"
    );
  });
});

describe("boundCatalogInfo (one-result catalog digest)", () => {
  it("truncates to the cap and flattens whitespace", () => {
    // default cap raised to 240 with the SQL-style option texts
    // (owner request 2026-12-16: semantics incl. every option per node)
    expect(boundCatalogInfo("A  very\nlong   text that exceeds")).toBe("A very long text that exceeds");
    expect(boundCatalogInfo("x".repeat(400)).length).toBe(240);
    expect(boundCatalogInfo("x".repeat(400)).endsWith("…")).toBe(true);
    expect(boundCatalogInfo("short")).toBe("short");
  });
});

describe("uniqueIdWithin (hard name uniqueness)", () => {
  it("keeps a free id unchanged", () => {
    expect(uniqueIdWithin(["N1", "N2"], "N3")).toEqual({ id: "N3", changed: false });
  });
  it("bumps until free, skipping taken numbers", () => {
    expect(uniqueIdWithin(["N1", "N2", "N3"], "N2")).toEqual({ id: "N4", changed: true });
    expect(uniqueIdWithin(["N1", "N3", "N4"], "N3")).toEqual({ id: "N5", changed: true });
  });
  it("handles non-numeric desired names", () => {
    expect(uniqueIdWithin(["loadcsv"], "loadcsv")).toEqual({ id: "loadcsv1", changed: true });
  });
});

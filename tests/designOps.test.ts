// designOps store tests: configure error contract (phase 08 live test).
// The agent self-correction needs to distinguish unknown node ids from
// invalid option ids, and real configure() exceptions (e.g. "Invalid
// config at run") must surface as-is instead of being swallowed into a
// misleading "invalid option" message.
import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useDesignOps, boundCatalogInfo, uniqueIdWithin, catalogLine, agentProtocolHtml, type DesignOpsSink } from "@/services/designOps";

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

  it("unfed dynamic selects are named as the rejection cause", async () => {
    // e.g. geocreate lat/lon before the coordinate input carries data:
    // the option exists, but its value list is still empty
    const ops = useDesignOps();
    const geoState = () => ({
      nodes: [
        {
          id: "G1",
          classname: "geocreate",
          type: "proc",
          display: false,
          options: [
            { id: "lat", value: [] as string[] },
            { id: "lon", value: [] as string[] },
            { id: "crs", value: ["EPSG:4326", "EPSG:25832"] },
          ],
          sigs: [],
          specs: [],
        },
      ],
      edges: [],
      journal: [],
    });
    ops.register(
      baseSink({ configureNode: async () => false, getState: geoState })
    );
    await expect(ops.configureNode("G1", { lat: "X", lon: "Y" })).rejects.toThrow(
      /select option\(s\) lat, lon have no choices yet: connect their data input first, then getState/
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

describe("catalogLine (anchor port formats)", () => {
  it("renders port ids AND kinds instead of [object Object]", () => {
    // regression 2026-12-16: the anchor joined the raw input objects
    const line = catalogLine({
      id: "geocreate",
      group: "processing",
      label: "Create point features",
      info: "Point feature builder.",
      inputs: [
        { id: "A", kind: "dataframe" },
        { id: "B", kind: "dataframe" },
      ],
      out: "featureset",
    });
    expect(line).toContain("(inputs: A:dataframe, B:dataframe)");
    expect(line).toContain("-> out:featureset");
    expect(line).not.toContain("[object Object]");
  });

  it("omits the kind when unknown and handles zero-input nodes", () => {
    expect(catalogLine({ id: "randomgen", group: "gen", label: "Random", info: "i", inputs: [], out: "dataframe" }))
      .toBe("randomgen [gen] Random: i -> out:dataframe");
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

describe("agentProtocolHtml (printable full protocol)", () => {
  const labels = { heading: "Assistenz-Protokoll", you: "Du", assistant: "Assistenz" };

  it("renders every task AND reply pair, replies as markdown", () => {
    const html = agentProtocolHtml(
      ["create a map from n1", "Soll ich bauen? Ja, baue den Plan."],
      ["Ich baue den Plan jetzt.", "Fertig — die Karte ist gebaut!\nWas jetzt in der Pipeline passiert:\n1. N1 (loadexcel)."],
      labels,
      { h2: "text-align:center" }
    );
    expect(html).toContain("Assistenz-Protokoll");
    // task lines: escaped plain text, newline flattened to <br>
    expect(html).toContain("Soll ich bauen? Ja, baue den Plan.");
    expect(html).not.toContain("\n1. N1"); // no raw newlines in the document
    // the reply that the tasks-only print dropped entirely
    expect(html).toContain("Fertig — die Karte ist gebaut!");
    // numbered reply lines render as a markdown list (no raw "1." markdown)
    expect(html).toContain("<li>N1 (loadexcel).</li>");
    expect(html).toContain("Du");
    expect(html).toContain("Assistenz");
  });

  it("no protocol content -> empty string (no empty section)", () => {
    expect(agentProtocolHtml([], [], labels, {})).toBe("");
  });
});

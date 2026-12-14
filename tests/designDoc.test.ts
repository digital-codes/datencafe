// unit tests for the 0.8 design document contract (phase 07): validation,
// 0.7 migration, topological ordering, deterministic export.

import { describe, it, expect } from "vitest";
import {
  DESIGN_VERSION,
  SUPPORTED_VERSIONS,
  validateDesign,
  hasErrors,
  migrateV07toV08,
  topoOrder,
  buildFlowSection,
  DesignIssue,
  DesignFlowNode,
} from "@/services/designDoc";

// node class ports by classname (subset for validation tests)
const classInfo: Record<string, { ports: string[] }> = {
  loadcsv: { ports: ["A"] },
  joindata: { ports: ["A", "B"] },
  tableplot: { ports: ["A"] },
  lineplot: { ports: ["A"] },
};

function validDoc() {
  return {
    version: DESIGN_VERSION,
    flow: {
      nodes: [
        {
          id: "loadcsv1",
          position: { x: 10, y: 20 },
          visuals: { shape: "octagon", border: "#00f", icon: null },
          classname: "loadcsv",
        },
        {
          id: "joindata1",
          position: { x: 100, y: 100 },
          visuals: { shape: "roundrect", border: "#000", icon: null },
          classname: "joindata",
        },
      ],
      edges: [
        { id: "e1", from: "loadcsv1", to: "joindata1", toPort: "A" },
      ],
    },
    nodes: [
      { id: "loadcsv1", name: "loadcsv1", classname: "loadcsv", config: {}, sigs: [] },
      { id: "joindata1", name: "joindata1", classname: "joindata", config: {}, sigs: [] },
    ],
    data: [{ id: "loadcsv1", data: {}, root: true, loaded: true, meta: {} }],
    next: 3,
    story: { title: "t", author: "a" },
  };
}

describe("validateDesign", () => {
  it("accepts a well-formed 0.8 document", () => {
    const issues = validateDesign(validDoc(), classInfo);
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("refuses a document with a missing section", () => {
    for (const field of ["version", "flow", "nodes", "data", "next", "story"]) {
      const doc = validDoc();
      delete (doc as Record<string, unknown>)[field];
      const issues = validateDesign(doc, classInfo);
      expect(issues.some((i) => i.severity === "error")).toBe(true);
    }
  });

  it("refuses unknown versions with a migration hint naming the supported set", () => {
    const doc = { ...validDoc(), version: "0.9" };
    const issues = validateDesign(doc, classInfo);
    const v = issues.find((i) => i.section === "version");
    expect(v?.severity).toBe("error");
    expect(v?.message).toContain("0.9");
    expect(v?.message).toContain(DESIGN_VERSION);
    expect(v?.message).toContain("migrated");
  });

  it("treats 0.7 as a known (migratable) version", () => {
    expect(SUPPORTED_VERSIONS).toContain("0.7");
    const doc = { ...validDoc(), version: "0.7" };
    const issues = validateDesign(doc, classInfo);
    expect(issues.filter((i) => i.section === "version")).toEqual([]);
  });

  it("refuses duplicate flow node ids", () => {
    const doc = validDoc();
    (doc.flow.nodes as DesignFlowNode[])[1].id = "loadcsv1";
    const issues = validateDesign(doc, classInfo);
    expect(
      issues.some((i) => i.section === "flow.nodes" && /Duplicate/.test(i.message))
    ).toBe(true);
  });

  it("refuses a cyclic flow with the offending path", () => {
    const doc = validDoc();
    (doc.flow.edges as { from: string; to: string; id: string; toPort?: string }[]).push({
      id: "e-back",
      from: "joindata1",
      to: "loadcsv1",
      toPort: "A",
    });
    const issues = validateDesign(doc, classInfo);
    const cycle = issues.find((i) => /cycle/i.test(i.message));
    expect(cycle?.severity).toBe("error");
    expect(cycle?.message).toContain("loadcsv1");
    expect(cycle?.message).toContain("joindata1");
    expect(cycle?.message).toContain("acyclic");
  });

  it("refuses edges referencing undeclared nodes", () => {
    const doc = validDoc();
    (doc.flow.edges as Array<Record<string, unknown>>)[0].to = "ghost";
    const issues = validateDesign(doc, classInfo);
    expect(
      issues.some((i) => i.section === "flow.edges" && /ghost/.test(i.message))
    ).toBe(true);
  });

  it("refuses edges using a port the target class does not declare", () => {
    const doc = validDoc();
    (doc.flow.edges as Array<Record<string, unknown>>)[0].toPort = "C";
    const issues = validateDesign(doc, classInfo);
    expect(
      issues.some((i) => i.severity === "error" && /does not declare/.test(i.message))
    ).toBe(true);
  });

  it("warns on an edge without a target port but accepts it", () => {
    const doc = validDoc();
    delete (doc.flow.edges as Array<Record<string, unknown>>)[0].toPort;
    const issues = validateDesign(doc, classInfo);
    expect(hasErrors(issues)).toBe(false);
    expect(issues.some((i) => i.section === "flow.edges")).toBe(true);
  });

  it("refuses unknown classnames in flow and nodes sections", () => {
    const doc = validDoc();
    (doc.flow.nodes as Array<Record<string, unknown>>)[0].classname = "wizard";
    (doc.nodes as Array<Record<string, unknown>>)[1].classname = "wizard";
    const issues = validateDesign(doc, classInfo);
    expect(issues.filter((i) => /wizard/.test(i.message)).length).toBe(2);
  });

  it("refuses malformed data entries", () => {
    const doc = validDoc();
    (doc.data as Array<Record<string, unknown>>)[0] = { data: {} };
    const issues = validateDesign(doc, classInfo);
    expect(issues.some((i) => i.section === "data" && i.severity === "error")).toBe(
      true
    );
  });

  it("rejects non-object roots", () => {
    const issues = validateDesign([1, 2], classInfo);
    expect(hasErrors(issues)).toBe(true);
  });
});

describe("topoOrder", () => {
  const mk = (...ids: string[]) => ids.map((id) => ({ id }));
  const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);

  it("orders dependencies before dependents regardless of document order", () => {
    const nodes = mk("join1", "grp1", "load1");
    const edges = [
      { from: "load1", to: "join1" },
      { from: "join1", to: "grp1" },
    ];
    expect(ids(topoOrder(nodes, edges))).toEqual(["load1", "join1", "grp1"]);
  });

  it("is stable: document order breaks ties", () => {
    const nodes = mk("b", "a"); // both roots
    expect(ids(topoOrder(nodes, []))).toEqual(["b", "a"]);
  });

  it("handles multiple roots and diamonds", () => {
    const nodes = mk("d", "c", "b", "a");
    const edges = [
      { from: "a", to: "b" },
      { from: "a", to: "c" },
      { from: "b", to: "d" },
      { from: "c", to: "d" },
    ];
    expect(ids(topoOrder(nodes, edges))[0]).toBe("a");
    expect(ids(topoOrder(nodes, edges))[3]).toBe("d");
  });

  it("keeps document order for cycles", () => {
    const nodes = mk("x", "y");
    const edges = [
      { from: "x", to: "y" },
      { from: "y", to: "x" },
    ];
    expect(ids(topoOrder(nodes, edges))).toEqual(["x", "y"]);
  });

  it("treats isolated nodes as roots (in-degree 0, document order first)", () => {
    const nodes = mk("float", "load1", "plot1");
    const edges = [{ from: "load1", to: "plot1" }];
    expect(ids(topoOrder(nodes, edges))).toEqual(["float", "load1", "plot1"]);
  });
});

// legacy 0.7 flow in the cytoscape vocabulary (as the old writeFlow wrote it)
// typed loosely: the tests mutate/delete fields of the fixture
function legacyDoc(): any {
  return {
    version: "0.7",
    flow: {
      elements: [
        {
          data: {
            id: "loadcsv1",
            name: "loadcsv1",
            ports: { A: false },
            instance: { id: "loadcsv1", name: "loadcsv1", type: "input", display: 0 },
            type: { name: "loadcsv", shp: "round-octagon", bd: "#00f", img: "url('icons/x.png')" },
          },
          position: { x: 10, y: 20 },
        },
        {
          data: {
            id: "joindata1",
            name: "joindata1",
            ports: { A: false, B: false },
            instance: { id: "joindata1", name: "joindata1", type: "proc", display: 0 },
            type: { name: "joindata", shp: "roundrectangle", bd: "#000", img: "" },
          },
          position: { x: 100.14, y: 100.25 },
        },
        {
          data: { id: "e1", source: "loadcsv1", target: "joindata1", port: "A", type: "e1-A" },
        },
      ],
    },
    nodes: [
      { id: "loadcsv1", name: "loadcsv1", classname: "loadcsv", config: {}, sigs: [] },
      { id: "joindata1", name: "joindata1", classname: "joindata", config: {}, sigs: [] },
    ],
    data: [{ id: "loadcsv1", data: {}, root: true, loaded: true, meta: {} }],
    next: 3,
    story: { title: "t", author: "a" },
  };
}

function directV8Doc() {
  const doc = validDoc();
  // adjust to match the migrated legacy fixture
  (doc.flow.nodes as DesignFlowNode[])[1].position = { x: 100.1, y: 100.3 };
  (doc.flow.nodes as DesignFlowNode[])[1].visuals.icon = null;
  (doc.flow.nodes as DesignFlowNode[])[0].visuals.icon = "icons/x.png";
  (doc.flow.edges as Array<Record<string, unknown>>)[0].label = "e1-A";
  return doc;
}

describe("migrateV07toV08", () => {
  it("migrates a legacy document to an equal 0.8 document", () => {
    const legacy = legacyDoc();
    const migrated = migrateV07toV08(legacy);
    expect(migrated.version).toBe(DESIGN_VERSION);
    const issues = validateDesign(migrated, classInfo);
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(migrated.flow.nodes.length).toBe(2);
    expect(migrated.flow.edges.length).toBe(1);
    expect(migrated.flow.edges[0]).toEqual({
      id: "e1",
      from: "loadcsv1",
      to: "joindata1",
      toPort: "A",
      label: "e1-A",
    });
    // legacy cytoscape shapes converted, icons unwrapped from url()
    expect(migrated.flow.nodes[0].visuals.shape).toBe("octagon");
    expect(migrated.flow.nodes[0].visuals.icon).toBe("icons/x.png");
    expect(migrated.flow.nodes[1].visuals.shape).toBe("roundrect");
    // positions survive (normalized to the export rounding, 0.1)
    expect(migrated.flow.nodes[1].position).toEqual({ x: 100.1, y: 100.3 });
    // story/data/next/nodes carried over
    expect(migrated.story).toEqual({ title: "t", author: "a" });
    expect(migrated.data.length).toBe(1);
    expect(migrated.next).toBe(3);
    expect(migrated.nodes.length).toBe(2);
  });

  it("migrated document equals the direct 0.8 build of the same graph", () => {
    const legacy = legacyDoc();
    const migrated = migrateV07toV08(legacy);
    // expected: the flow section rebuilt from the same graph via the
    // deterministic exporter (which sorts nodes by id)
    const rebuilt = buildFlowSection(
      migrated.flow.nodes.map((n) => ({
        id: n.id,
        x: n.position.x,
        y: n.position.y,
        visual: n.visuals,
        classname: n.classname,
      })),
      migrated.flow.edges
    );
    const byId = (a: DesignFlowNode, b: DesignFlowNode) =>
      a.id.localeCompare(b.id, undefined, { numeric: true });
    expect(rebuilt.edges).toEqual(migrated.flow.edges);
    expect([...rebuilt.nodes].sort(byId)).toEqual(
      [...migrated.flow.nodes].sort(byId)
    );
  });

  it("accepts the grouped elements form", () => {
    const legacy = legacyDoc();
    const els = (legacy.flow.elements as unknown[]).slice();
    legacy.flow = {
      elements: {
        nodes: els.filter((e) => (e as any).data && !(e as any).data.source),
        edges: els.filter((e) => (e as any).data && (e as any).data.source),
      },
    };
    const migrated = migrateV07toV08(legacy);
    expect(migrated.flow.nodes.length).toBe(2);
    expect(migrated.flow.edges.length).toBe(1);
  });

  it("falls back to the nodes section when a flow element lacks type data", () => {
    const legacy = legacyDoc();
    delete legacy.flow.elements[0].data.type;
    const migrated = migrateV07toV08(legacy);
    expect(migrated.flow.nodes[0].classname).toBe("loadcsv"); // from doc.nodes
  });

  it("throws on a missing flow section", () => {
    const legacy = legacyDoc();
    delete legacy.flow;
    expect(() => migrateV07toV08(legacy)).toThrow(/Flow missing/);
  });

  it("matches the direct 0.8 document for the full fixture", () => {
    const legacy = legacyDoc();
    const migrated = migrateV07toV08(legacy);
    expect(migrated).toEqual(directV8Doc());
  });
});

describe("buildFlowSection", () => {
  it("is deterministic: same graph, identical output", () => {
    const n = validDoc().flow.nodes as DesignFlowNode[];
    const e = validDoc().flow.edges;
    const a = buildFlowSection(
      n.map((x) => ({ id: x.id, x: x.position.x, y: x.position.y, visual: x.visuals, classname: x.classname })),
      e as any
    );
    const b = buildFlowSection(
      [...n].reverse().map((x) => ({ id: x.id, x: x.position.x, y: x.position.y, visual: x.visuals, classname: x.classname })),
      [...(e as any)].reverse()
    );
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("rounds positions to 0.1", () => {
    const flow = buildFlowSection(
      [{ id: "a", x: 10.145, y: 20.249, visual: { shape: "circle", border: "#000", icon: null }, classname: "loadcsv" }],
      []
    );
    expect(flow.nodes[0].position).toEqual({ x: 10.1, y: 20.2 });
  });

  it("omits empty labels and keeps ports", () => {
    const flow = buildFlowSection([], [
      { id: "e2", from: "a", to: "b", toPort: "B", label: "" },
      { id: "e1", from: "a", to: "c", toPort: "A", label: "e1-A" },
    ]);
    expect(flow.edges[0].id).toBe("e1");
    expect(flow.edges[0].label).toBe("e1-A");
    expect(flow.edges[1].label).toBeUndefined();
    expect(flow.edges[1].toPort).toBe("B");
  });
});

// sanity on the issue helper
describe("hasErrors", () => {
  it("treats warnings alone as non-fatal", () => {
    const warn: DesignIssue[] = [
      { section: "flow.edges", severity: "warning", message: "x" },
    ];
    expect(hasErrors(warn)).toBe(false);
  });
});

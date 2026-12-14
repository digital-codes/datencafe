// design document serialisation (phase 07): the 0.8 design exchange format
// DOM-free and canvas-free so the document contract stays unit-testable.
//
// 0.7 documents carry the cytoscape-shaped `flow.elements` array; 0.8
// carries the dataPipes-native graph shape:
//   flow.nodes: [{id, position, visuals, classname}]
//   flow.edges: [{id, from, to, toPort?, label?}]
// Import: migrate 0.7 -> 0.8 in memory, then validate; export stamps 0.8.
// The legacy reader/writer in pipelineGraph.ts remains as the migration
// source and documents the old vocabulary.

import { PipesShape, cytToPipesShape } from "@/services/pipelineGraph";
import { findCyclePath } from "@/services/pipelineDag";

export const DESIGN_VERSION = "0.8";
// versions accepted on import: 0.8 as-is, 0.7 via one-shot migration
export const SUPPORTED_VERSIONS = ["0.8", "0.7"];

export const PIPES_SHAPES: PipesShape[] = [
  "rect",
  "roundrect",
  "octagon",
  "circle",
  "square",
  "star",
];

// ---------------------------------------------------------------
// document types (0.8)

export interface DesignVisuals {
  shape: PipesShape;
  border: string;
  icon: string | null;
}

export interface DesignFlowNode {
  id: string;
  position: { x: number; y: number };
  visuals: DesignVisuals;
  classname: string;
}

export interface DesignFlowEdge {
  id: string;
  from: string;
  to: string;
  toPort?: string;
  label?: string;
}

export interface DesignFlow {
  nodes: DesignFlowNode[];
  edges: DesignFlowEdge[];
}

export interface DesignDocV8 {
  version: string;
  flow: DesignFlow;
  nodes: Array<Record<string, unknown>>;
  data: Array<Record<string, unknown>>;
  next: number;
  story: Record<string, unknown>;
}

// input class information for validation (from nodeTypes.json); ports are
// known only from the class constructors — pass them when available, then
// the validator checks edge `toPort`s against them
export interface DesignClassInfo {
  ports?: string[];
}

export type DesignSection =
  | "version"
  | "flow"
  | "flow.nodes"
  | "flow.edges"
  | "nodes"
  | "data"
  | "next"
  | "story";

export interface DesignIssue {
  section: DesignSection;
  severity: "error" | "warning";
  message: string;
}

export function hasErrors(issues: DesignIssue[]): boolean {
  return issues.some((i) => i.severity === "error");
}

// ---------------------------------------------------------------
// document-level validation

export function validateDesign(
  design: unknown,
  classInfo: Record<string, DesignClassInfo>
): DesignIssue[] {
  const issues: DesignIssue[] = [];
  if (typeof design !== "object" || design === null || Array.isArray(design)) {
    issues.push({
      section: "version",
      severity: "error",
      message: "Design root must be a JSON object",
    });
    return issues;
  }
  const doc = design as Record<string, unknown>;

  // version
  if (typeof doc.version !== "string") {
    issues.push({
      section: "version",
      severity: "error",
      message:
        'Missing "version" field (must be a string like "' +
        DESIGN_VERSION +
        '")',
    });
  } else if (!SUPPORTED_VERSIONS.includes(doc.version)) {
    issues.push({
      section: "version",
      severity: "error",
      message:
        'Unsupported design version "' +
        doc.version +
        '" — supported: ' +
        DESIGN_VERSION +
        " (0.7 designs are migrated automatically on import). Refusing not to corrupt the workspace.",
    });
  }

  // flow
  const flow = doc.flow as Record<string, unknown> | undefined;
  if (typeof flow !== "object" || flow === null || Array.isArray(flow)) {
    issues.push({
      section: "flow",
      severity: "error",
      message: 'Missing "flow" section (must be an object with nodes/edges)',
    });
  } else {
    validateFlow(flow, classInfo, issues);
    // acyclicity (change pipeline-dag-tracking): a cyclic pipeline is not
    // deterministically computable — refuse with the offending path
    const flowEdges = (flow as { edges?: unknown }).edges;
    if (Array.isArray(flowEdges)) {
      const cycle = findCyclePath(
        flowEdges
          .filter((e) => typeof e === "object" && e !== null)
          .map((e) => {
            const r = e as Record<string, unknown>;
            return { from: String(r.from ?? ""), to: String(r.to ?? "") };
          })
          .filter((e) => e.from !== "" && e.to !== "")
      );
      if (cycle) {
        issues.push({
          section: "flow",
          severity: "error",
          message:
            'Design contains a cycle "' +
            cycle.join(" -> ") +
            '" — pipelines must be acyclic',
        });
      }
    }
  }

  // nodes (per-node instance records)
  const nodes = doc.nodes;
  if (!Array.isArray(nodes)) {
    issues.push({
      section: "nodes",
      severity: "error",
      message: 'Missing "nodes" section (must be a list of node records)',
    });
  } else {
    nodes.forEach((n, i) => {
      if (typeof n !== "object" || n === null || Array.isArray(n)) {
        issues.push({
          section: "nodes",
          severity: "error",
          message: "Node record #" + i + " must be an object",
        });
        return;
      }
      const rec = n as Record<string, unknown>;
      if (typeof rec.id !== "string" || rec.id === "") {
        issues.push({
          section: "nodes",
          severity: "error",
          message: 'Node record #' + i + ' has no "id"',
        });
      } else if (
        typeof rec.classname !== "string" ||
        !(rec.classname in classInfo)
      ) {
        issues.push({
          section: "nodes",
          severity: "error",
          message:
            'Node "' +
            String(rec.id) +
            '" has unknown classname "' +
            String(rec.classname) +
            '"',
        });
      }
      if (!Array.isArray(rec.sigs)) {
        issues.push({
          section: "nodes",
          severity: "warning",
          message: 'Node "' + String(rec.id) + '" has no "sigs" list',
        });
      }
    });
  }

  // data (store entries: DataSrc records)
  const data = doc.data;
  if (!Array.isArray(data)) {
    issues.push({
      section: "data",
      severity: "error",
      message: 'Missing "data" section (must be a list of store entries)',
    });
  } else {
    data.forEach((d, i) => {
      if (typeof d !== "object" || d === null || Array.isArray(d)) {
        issues.push({
          section: "data",
          severity: "error",
          message: "Data entry #" + i + " must be an object",
        });
        return;
      }
      const rec = d as Record<string, unknown>;
      if (typeof rec.id !== "string" || rec.id === "") {
        issues.push({
          section: "data",
          severity: "error",
          message: 'Data entry #' + i + ' has no "id"',
        });
      }
    });
  }

  // next (node id counter)
  if (typeof doc.next !== "number" || isNaN(doc.next)) {
    issues.push({
      section: "next",
      severity: "error",
      message: 'Missing or invalid "next" node-id counter (must be a number)',
    });
  }

  // story (plain metadata object)
  if (
    typeof doc.story !== "object" ||
    doc.story === null ||
    Array.isArray(doc.story)
  ) {
    issues.push({
      section: "story",
      severity: "error",
      message: 'Missing "story" section (must be an object)',
    });
  }

  return issues;
}

function validateFlow(
  flow: Record<string, unknown>,
  classInfo: Record<string, DesignClassInfo>,
  issues: DesignIssue[]
): void {
  if (!Array.isArray(flow.nodes)) {
    issues.push({
      section: "flow.nodes",
      severity: "error",
      message: '"flow.nodes" must be a list of graph nodes',
    });
    flow.nodes = [];
  }
  if (!Array.isArray(flow.edges)) {
    issues.push({
      section: "flow.edges",
      severity: "error",
      message: '"flow.edges" must be a list of graph edges',
    });
    flow.edges = [];
  }

  const nodes = flow.nodes as Array<Record<string, unknown>>;
  const nodeIds = new Set<string>();
  for (const n of nodes) {
    if (typeof n !== "object" || n === null || Array.isArray(n)) {
      issues.push({
        section: "flow.nodes",
        severity: "error",
        message: "Flow node must be an object",
      });
      continue;
    }
    const rec = n as Record<string, unknown>;
    if (typeof rec.id !== "string" || rec.id === "") {
      issues.push({
        section: "flow.nodes",
        severity: "error",
        message: "Flow node has no id",
      });
      continue;
    }
    if (nodeIds.has(rec.id)) {
      issues.push({
        section: "flow.nodes",
        severity: "error",
        message: 'Duplicate flow node id "' + rec.id + '"',
      });
      continue;
    }
    nodeIds.add(rec.id);
    if (typeof rec.classname !== "string" || !(rec.classname in classInfo)) {
      issues.push({
        section: "flow.nodes",
        severity: "error",
        message:
          'Flow node "' +
          rec.id +
          '" has unknown classname "' +
          String(rec.classname) +
          '"',
      });
    }
    const v = rec.visuals as Record<string, unknown> | undefined;
    if (typeof v !== "object" || v === null || v === undefined) {
      issues.push({
        section: "flow.nodes",
        severity: "warning",
        message:
          'Flow node "' + rec.id + '" has no visuals (derived from class defs)',
      });
    } else if (
      typeof v.shape !== "string" ||
      !PIPES_SHAPES.includes(v.shape as PipesShape)
    ) {
      issues.push({
        section: "flow.nodes",
        severity: "warning",
        message:
          'Flow node "' +
          rec.id +
          '" has unknown shape "' +
          String(v?.shape) +
          '" (drawn as circle)',
      });
    }
    if (
      typeof rec.position !== "object" ||
      rec.position === null ||
      typeof (rec.position as Record<string, unknown>).x !== "number" ||
      typeof (rec.position as Record<string, unknown>).y !== "number"
    ) {
      issues.push({
        section: "flow.nodes",
        severity: "warning",
        message:
          'Flow node "' + rec.id + '" has no numeric position (defaults to 0,0)',
      });
    }
  }

  const edges = flow.edges as Array<Record<string, unknown>>;
  const edgeIds = new Set<string>();
  for (const e of edges) {
    if (typeof e !== "object" || e === null || Array.isArray(e)) {
      issues.push({
        section: "flow.edges",
        severity: "error",
        message: "Flow edge must be an object",
      });
      continue;
    }
    const rec = e as Record<string, unknown>;
    if (typeof rec.id !== "string" || rec.id === "") {
      issues.push({
        section: "flow.edges",
        severity: "error",
        message: "Flow edge has no id",
      });
      continue;
    }
    if (edgeIds.has(rec.id)) {
      issues.push({
        section: "flow.edges",
        severity: "error",
        message: 'Duplicate flow edge id "' + rec.id + '"',
      });
      continue;
    }
    edgeIds.add(rec.id);
    if (typeof rec.from !== "string" || !nodeIds.has(rec.from)) {
      issues.push({
        section: "flow.edges",
        severity: "error",
        message:
          'Edge "' +
          rec.id +
          '" references unknown source node "' +
          String(rec.from) +
          '"',
      });
    }
    if (typeof rec.to !== "string" || !nodeIds.has(rec.to)) {
      issues.push({
        section: "flow.edges",
        severity: "error",
        message:
          'Edge "' +
          rec.id +
          '" references unknown target node "' +
          String(rec.to) +
          '"',
      });
      continue;
    }
    if (rec.toPort === undefined || rec.toPort === null || rec.toPort === "") {
      issues.push({
        section: "flow.edges",
        severity: "warning",
        message: 'Edge "' + rec.id + '" declares no target port',
      });
    } else {
      const target = nodeIds.has(rec.to)
        ? nodes.find((n) => (n as Record<string, unknown>).id === rec.to)
        : undefined;
      const cls = target
        ? String((target as Record<string, unknown>).classname)
        : "";
      const ports = cls && classInfo[cls] ? classInfo[cls].ports : undefined;
      if (ports && ports.length > 0 && !ports.includes(String(rec.toPort))) {
        issues.push({
          section: "flow.edges",
          severity: "error",
          message:
            'Edge "' +
            rec.id +
            '" uses port "' +
            String(rec.toPort) +
            '" which node "' +
            rec.to +
            '" (' +
            cls +
            ") does not declare",
        });
      }
    }
  }
}

// ---------------------------------------------------------------
// 0.7 -> 0.8 migration (one-shot, in memory)

// legacy flow element (cytoscape vocabulary, see pipelineGraph writeFlow)
interface LegacyElement {
  data?: {
    id?: string;
    source?: string;
    target?: string;
    port?: string;
    type?: string | { name?: string; shp?: string; bd?: string; img?: string };
    [key: string]: unknown;
  };
  position?: { x: number; y: number };
}

interface LegacyDesign extends Record<string, unknown> {
  version?: unknown;
  flow?: unknown;
}

// extracts `icon` from the legacy "url('<path>')" wrapper
function legacyIcon(img: unknown): string | null {
  if (typeof img !== "string" || img === "") return null;
  const m = img.match(/^url\('(.*)'\)$/);
  return m ? m[1] : img;
}

// positions are normalized to 0.1 exactly like the deterministic exporter
// (the old 0.7 export applied the same rounding)
function roundPos(v: number): number {
  return Math.round(v * 10) / 10;
}

export function migrateV07toV08(design: LegacyDesign): DesignDocV8 {
  const flow = design.flow;
  // accepts: {elements: [...]} (flat), {elements: {nodes, edges}} (grouped,
  // same acceptance as the legacy readFlow) or a bare element array
  let elements: LegacyElement[];
  if (Array.isArray(flow)) {
    elements = flow;
  } else if (flow && Array.isArray((flow as LegacyDesign).elements)) {
    elements = (flow as { elements: LegacyElement[] }).elements;
  } else if (
    flow &&
    typeof (flow as LegacyDesign).elements === "object" &&
    (flow as LegacyDesign).elements !== null
  ) {
    const grouped = (flow as { elements: { nodes?: unknown[]; edges?: unknown[] } })
      .elements;
    elements = [
      ...(grouped.nodes ?? []),
      ...(grouped.edges ?? []),
    ] as LegacyElement[];
  } else {
    throw new Error("Flow missing");
  }

  // the doc's nodes section carries classname per id; use it when a legacy
  // flow element lacks the type data (hand-written documents)
  const docNodes = Array.isArray(design.nodes) ? design.nodes : [];
  const classnameById = new Map<string, string>();
  for (const n of docNodes) {
    if (typeof n === "object" && n !== null) {
      const rec = n as Record<string, unknown>;
      if (typeof rec.id === "string" && typeof rec.classname === "string") {
        classnameById.set(rec.id, rec.classname);
      }
    }
  }

  const gnodes: DesignFlowNode[] = [];
  const gedges: DesignFlowEdge[] = [];
  for (const el of elements) {
    const d = el?.data;
    if (!d || !d.id) continue;
    if (d.source !== undefined && d.target !== undefined) {
      const edge: DesignFlowEdge = {
        id: d.id,
        from: d.source,
        to: d.target,
      };
      if (d.port !== undefined) edge.toPort = d.port;
      if (typeof d.type === "string" && d.type !== "") edge.label = d.type;
      gedges.push(edge);
    } else {
      const t = (d.type && typeof d.type === "object" ? d.type : {}) as {
        name?: string;
        shp?: string;
        bd?: string;
        img?: string;
      };
      const classname =
        typeof t.name === "string" && t.name !== ""
          ? t.name
          : (classnameById.get(d.id) ?? "");
      const gnode: DesignFlowNode = {
        id: d.id,
        position: {
          x: roundPos(el.position?.x ?? 0),
          y: roundPos(el.position?.y ?? 0),
        },
        visuals: {
          shape: cytToPipesShape(t.shp ?? ""),
          border: typeof t.bd === "string" ? t.bd : "#f00",
          icon: legacyIcon(t.img),
        },
        classname,
      };
      gnodes.push(gnode);
    }
  }

  return {
    version: DESIGN_VERSION,
    flow: { nodes: gnodes, edges: gedges },
    nodes: docNodes as Array<Record<string, unknown>>,
    data: (Array.isArray(design.data) ? design.data : []) as Array<
      Record<string, unknown>
    >,
    next:
      typeof design.next === "number" && !isNaN(design.next)
        ? design.next
        : 1,
    story: (typeof design.story === "object" && design.story !== null
      ? design.story
      : {}) as Record<string, unknown>,
  };
}

// ---------------------------------------------------------------
// topological ordering (stable, cycle-safe)

// Kahn's algorithm with document order as tie-break; nodes unreachable from
// the graph (or on a cycle) keep their document position strategy: the
// remaining nodes are appended in document order, the deferred-configuration
// mechanism makes processing order safe for them.
export function topoOrder<T extends { id: string }>(
  nodes: T[],
  edges: Array<{ from: string; to: string }>
): T[] {
  const index = new Map<string, number>();
  nodes.forEach((n, i) => index.set(n.id, i));
  const indeg = new Map<string, number>(
    nodes.map((n) => [n.id, 0] as [string, number])
  );
  const succ = new Map<string, string[]>(
    nodes.map((n) => [n.id, [] as string[]] as [string, string[]])
  );
  for (const e of edges) {
    if (!indeg.has(e.to) || !indeg.has(e.from)) continue; // unknown/canvas noise
    if (e.from === e.to) continue; // self-edge
    indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
    succ.get(e.from)!.push(e.to);
  }
  // ready queue seeded in document order, popped first-in-first-out
  const ready = nodes
    .filter((n) => (indeg.get(n.id) ?? 0) === 0)
    .map((n) => n.id);
  const ordered: T[] = [];
  const done = new Set<string>();
  while (ready.length > 0) {
    const id = ready.shift()!;
    ordered.push(nodes[index.get(id)!]);
    done.add(id);
    for (const s of succ.get(id) ?? []) {
      const d = (indeg.get(s) ?? 0) - 1;
      indeg.set(s, d);
      if (d === 0) ready.push(s);
    }
  }
  // cycles / unreachables keep document order
  for (const n of nodes) {
    if (!done.has(n.id)) ordered.push(n);
  }
  return ordered;
}

// ---------------------------------------------------------------
// deterministic export (graph -> 0.8 flow section)

export interface FlowNodeInput {
  id: string;
  x: number;
  y: number;
  visual: DesignVisuals;
  classname: string;
}

export interface FlowEdgeInput {
  id: string;
  from: string;
  to: string;
  toPort?: string;
  label?: string;
}

// natural id comparator (same rule the legacy writeFlow used, so exports
// stay stable across versions)
function natural(a: string, b: string): number {
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

// deterministic 0.8 flow section: nodes sorted by id (natural), edges sorted
// by id, positions rounded to 0.1
export function buildFlowSection(
  nodes: FlowNodeInput[],
  edges: FlowEdgeInput[]
): DesignFlow {
  const round = (v: number) => Math.round(v * 10) / 10;
  return {
    nodes: [...nodes]
      .sort((a, b) => natural(a.id, b.id))
      .map((n) => ({
        id: n.id,
        position: { x: round(n.x), y: round(n.y) },
        visuals: n.visual,
        classname: n.classname,
      })),
    edges: [...edges]
      .sort((a, b) => natural(a.id, b.id))
      .map((e) => {
        const edge: DesignFlowEdge = { id: e.id, from: e.from, to: e.to };
        if (e.toPort !== undefined) edge.toPort = e.toPort;
        if (e.label !== undefined && e.label !== "") edge.label = e.label;
        return edge;
      }),
  };
}

// export wrapper mirroring the import contract: 0.8 documents only
export function buildDesignDoc(
  flow: DesignFlow,
  nodes: Array<Record<string, unknown>>,
  data: Array<Record<string, unknown>>,
  next: number,
  story: Record<string, unknown>
): DesignDocV8 {
  return {
    version: DESIGN_VERSION,
    flow,
    nodes,
    data,
    next,
    story,
  };
}

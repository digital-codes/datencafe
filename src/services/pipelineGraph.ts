// pure graph-mapping layer between the design JSON's cytoscape-flavoured
// `flow` shape and the dataPipes graph — no DOM/canvas dependencies so the
// serialisation contract stays unit-testable in jsdom (phase 04; the final
// serialisation decision is phase 07).

// shapes in the design JSON (cytoscape vocabulary, kept for compat)
export type CytoscapeShape =
  | "rectangle"
  | "roundrectangle"
  | "round-octagon"
  | "ellipse"
  | "star";

// shapes dataPipes draws
export type PipesShape =
  | "rect"
  | "roundrect"
  | "octagon"
  | "circle"
  | "square"
  | "star";

export function cytToPipesShape(shp: string): PipesShape {
  switch (shp) {
    case "rectangle":
      return "rect";
    case "roundrectangle":
      return "roundrect";
    case "round-octagon":
      return "octagon";
    case "star":
      return "star";
    case "square":
      return "square";
    default:
      return "circle"; // ellipse and anything unknown
  }
}

export function pipesToCytShape(shape: string): CytoscapeShape {
  switch (shape) {
    case "rect":
    case "square":
      return "rectangle";
    case "roundrect":
      return "roundrectangle";
    case "octagon":
      return "round-octagon";
    case "star":
      return "star";
    default:
      return "ellipse";
  }
}

// visual mapping from the node class type to canvas visuals (the switch that
// used to live in WorkFlow.newNode; shapes follow the design-JSON vocabulary)
export interface NodeVisual {
  shp: CytoscapeShape;
  pipes: PipesShape;
  border: string;
  size: number;
}

export function nodeVisuals(type: string): NodeVisual {
  switch (type) {
    case "chart":
    case "table":
      return { shp: "rectangle", pipes: "rect", border: "#0f0", size: 30 };
    case "proc":
      return { shp: "roundrectangle", pipes: "roundrect", border: "#000", size: 30 };
    case "input":
    case "gen":
      return { shp: "round-octagon", pipes: "octagon", border: "#00f", size: 30 };
    default:
      return { shp: "ellipse", pipes: "circle", border: "#f00", size: 30 };
  }
}

// placement of a newly added node: centre of the visible graph area plus a
// small stagger so consecutive nodes do not stack exactly (old
// nextInsertedX behaviour)
export function centrePlacement(
  extent: { x1: number; y1: number; w: number; h: number },
  stagger: number
): { x: number; y: number } {
  return {
    x: extent.x1 + extent.w / 2 + stagger * 5,
    y: extent.y1 + extent.h / 2 + stagger * 5,
  };
}

// ---------------------------------------------------------------
// graph DTOs (independent of dataPipes runtime objects)

export interface PipeNode {
  id: string;
  x: number;
  y: number;
  shape: PipesShape;
  label: string;
  icon?: string;
}

export interface PipeEdge {
  id: string;
  from: string;
  to: string;
  toPort?: string;
  label?: string;
}

// ---------------------------------------------------------------
// design-JSON flow -> graph (import)

interface FlowElementDef {
  group?: string;
  data: {
    id?: string;
    name?: string;
    source?: string;
    target?: string;
    port?: string;
    type?: string;
    [key: string]: unknown;
  };
  position?: { x: number; y: number };
}

// accepts: {elements: [...]} (cytoscape json() dump and our export),
// {elements: {nodes: [], edges: []}} (cytoscape grouping) or a bare array
export function readFlow(flow: any): { nodes: PipeNode[]; edges: PipeEdge[] } {
  if (!flow) throw new Error("Flow missing");
  let elements: FlowElementDef[];
  if (Array.isArray(flow)) {
    elements = flow;
  } else if (Array.isArray(flow.elements)) {
    elements = flow.elements;
  } else if (flow.elements && Array.isArray(flow.elements.nodes)) {
    elements = [...flow.elements.nodes, ...flow.elements.edges];
  } else {
    throw new Error("Flow missing");
  }
  const nodes: PipeNode[] = [];
  const edges: PipeEdge[] = [];
  for (const el of elements) {
    if (!el || !el.data || !el.data.id) continue;
    if (el.data.source !== undefined && el.data.target !== undefined) {
      edges.push({
        id: el.data.id,
        from: el.data.source,
        to: el.data.target,
        toPort: el.data.port,
        label: el.data.type,
      });
    } else {
      nodes.push({
        id: el.data.id,
        x: el.position?.x ?? 0,
        y: el.position?.y ?? 0,
        shape: "circle", // overwritten by the node visuals mapping on draw
        label: el.data.name ?? el.data.id,
      });
    }
  }
  return { nodes, edges };
}

// derive the compat `data.ports` occupancy map for one node from its edges
export function portsMap(
  ports: string[],
  nodeId: string,
  edges: Array<{ to: string; toPort?: string }>
): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const p of ports) {
    map[p] = edges.some((e) => e.to === nodeId && e.toPort === p);
  }
  return map;
}

// ---------------------------------------------------------------
// graph -> design-JSON flow (export, deterministic)

export interface FlowNodeData {
  id: string;
  name: string;
  ports: Record<string, boolean>;
  instance: { id: string; name: string; type: string; display: number };
  typeName: string;
  shp: CytoscapeShape;
  border: string;
  icon: string | null;
  x: number;
  y: number;
}

export interface FlowEdgeData {
  id: string;
  source: string;
  target: string;
  port?: string;
  type: string; // label, e.g. "e1-A"
}

export function writeFlow(
  nodes: FlowNodeData[],
  edges: FlowEdgeData[]
): { elements: Array<Record<string, unknown>> } {
  const round = (v: number) => Math.round(v * 10) / 10;
  const natural = (a?: string, b?: string) =>
    String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true });

  const elements = [
    ...[...nodes]
      .sort((a, b) => natural(a.id, b.id))
      .map((n) => ({
        data: {
          id: n.id,
          name: n.name,
          ports: n.ports,
          instance: n.instance,
          type: {
            name: n.typeName,
            shp: n.shp,
            bd: n.border,
            img: n.icon ? "url('" + n.icon + "')" : "",
          },
        },
        position: { x: round(n.x), y: round(n.y) },
      })),
    ...[...edges]
      .sort((a, b) => natural(a.id, b.id))
      .map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          port: e.port,
          type: e.type,
        },
      })),
  ];
  return { elements };
}

// edge label/type in the old shape: temporary source marker + port
export function edgeTypeString(port: string): string {
  return "e1-" + port;
}

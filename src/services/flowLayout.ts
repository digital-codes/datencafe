// flowLayout (owner request 2026-12-16): layered left-to-right node
// placement for the flow canvas — input nodes on the LEFT, output/display
// nodes on the RIGHT, processing nodes in between, everything on a snap
// grid. A tiny layered compiler in ~120 lines instead of pulling a layout
// library (graphology-layout-forceatlas2 is force-directed anyway — the
// apple-tree columns the owner wants are a longest-path layering problem,
// which a DAG gives us for free since the canvas refuses cycles).
//
// The result is pure data: WorkFlow applies it to the live canvas nodes
// and re-renders; drag snapping uses the same anGrid constant.
//
// Owner tuning after the first live run (2026-12-16, story-layout.png):
// - NO global display column: displays take their natural layer
//   (max(feed)+1) — a chart after a short chain sits next to its feed,
//   not stacked on the far right edge (that one-hot column was what drew
//   the long diagonals).
// - BARYCENTER row ordering (two sweeps): a node takes the mean row of
//   its feeds, so edges stay short and straight instead of crossing the
//   whole pane ("some force towards shortest paths").
// - Column pitch kept monotonically rightward ("prevent too many
//   horizontal steps" = one left-to-right direction, no zig-zag), with a
//   COMPACT grid so the result fits the 2000px interactive canvas
//   (the 240px pitch of the first run did not).

export interface LayoutNode {
  id: string;
  classname: string;
  /** NodeSpec value: "input" | "proc" | "chart" | "table" | "map" | "output" ... */
  type: string;
}
export interface LayoutEdge {
  from: string;
  to: string;
}
export interface LayoutPoint {
  x: number;
  y: number;
}

/** grid pitch: all coordinates land on multiples of this */
export const anGrid = 10;
/** horizontal distance between layer columns, in px */
const COL_PITCH = 150;
/** vertical distance between rows, in px */
const ROW_PITCH = 90;
/** content origin (first column / first row) */
const ORIGIN = 40;
/** the interactive canvas is square-ish; band planning targets it */
const CANVAS_SIZE = 2000;
/** rows used by a column (its population) */
const membersRowCount = (members: string[]): number => members.length;

export const isDisplayType = (type: string): boolean =>
  ["chart", "table", "map", "leaflet", "output"].includes(type);

/**
 * layered layout:
 * 1. column = longest path from the sources (DAG; the canvas refuses
 *    cycles) — inputs land in column 0, every node right of its feed,
 *    display nodes take their natural rightmost-of-chain position;
 * 2. barycenter row ordering: mean row of the feed rows (feed-fed nodes
 *    nest beside their feeds), stabilized with a pass back to the left
 *    and natural id order on ties.
 */
export function computeLayeredLayout(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  opts: {
    originX?: number;
    originY?: number;
    colPitch?: number;
    rowPitch?: number;
    /** interactive canvas width the plan must fit (default 2000) */
    canvas?: number;
    /** target box aspect w/h (default 1 = square, the pane shape) */
    aspect?: number;
  } = {}
): Record<string, LayoutPoint> {
  const ids = nodes.map((n) => n.id);
  const known = new Set(ids);
  const inEdges = new Map<string, string[]>(ids.map((id) => [id, []]));
  const outEdges = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of edges) {
    if (!known.has(e.from) || !known.has(e.to) || e.from === e.to) continue;
    outEdges.get(e.from)!.push(e.to);
    inEdges.get(e.to)!.push(e.from);
  }

  // ---- 1. layers: longest path from the sources — bounded relaxation
  // (DAG so the sweep converges; the node-count bound makes a stray cycle
  // impossible to hang on)
  const layers = new Map<string, number>(ids.map((id) => [id, 0]));
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const e of edges) {
      if (!known.has(e.from) || !known.has(e.to) || e.from === e.to) continue;
      const cand = layers.get(e.from)! + 1;
      if (cand > ids.length) continue; // cycle self-defense
      if (cand > layers.get(e.to)!) {
        layers.set(e.to, cand);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // ---- 2. barycenter row ordering (feed-following, two sweeps)
  const rows = new Map<string, number>();
  const columns = new Map<number, string[]>();
  const tentative = new Map<string, number>();
  for (const id of ids) {
    const lv = layers.get(id)!;
    if (!columns.has(lv)) columns.set(lv, []);
    columns.get(lv)!.push(id);
  }
  // seed: input nodes first (natural id order), others after their feeds
  // appear — inputs = class "input" first, everything else by id
  const assignStack = () => {
    for (const [lv, members] of columns) {
      members.sort((a, b) => {
        const na = nodes.find((n) => n.id === a)!;
        const nb = nodes.find((n) => n.id === b)!;
        if ((na.type === "input") !== (nb.type === "input")) return na.type === "input" ? -1 : 1;
        const ba = rows.get(a)!,
          bb = rows.get(b)!;
        if (ba !== bb) return ba - bb;
        return a.localeCompare(b, undefined, { numeric: true });
      });
      members.forEach((id, idx) => rows.set(id, idx));
    }
  };
  assignStack();
  // sweeps left->right / right->left: median feed row dominates the
  // placement wish (the "shortest path" force); feeds of column 0 none
  const colKeys = [...columns.keys()].sort((a, b) => a - b);
  for (let sweep = 0; sweep < 4; sweep++) {
    const order = sweep % 2 === 0 ? colKeys : [...colKeys].reverse();
    for (const lv of order) {
      for (const id of columns.get(lv)!) {
        if (layers.get(id)! === 0) {
          tentative.set(id, 0); // inputs hug the top of their column
          continue;
        }
        const feeds = inEdges.get(id)!.filter((f) => f !== id);
        if (feeds.length === 0) {
          tentative.set(id, rows.get(id)!); // isolated node: keep seed
          continue;
        }
        const ys = feeds.map((f) => rows.get(f) ?? 0);
        ys.sort((a, b) => a - b);
        tentative.set(id, ys[Math.floor((ys.length - 1) / 2)]);
      }
      // park the wish into rows so the next sweep reads it
      const members = [...(columns.get(lv) ?? [])];
      members.sort((a, b) => {
        const ba = tentative.get(a)!,
          bb = tentative.get(b)!;
        if (ba !== bb) return ba - bb;
        return a.localeCompare(b, undefined, { numeric: true });
      });
      members.forEach((id, idx) => rows.set(id, idx));
    }
  }
  // final placement wishes -> centered stacking per column: consecutive
  // rows CENTERED on the column's mean wish (a sibling fan keeps the feed
  // row in its middle instead of restarting at 0), then one global shift
  // so the smallest row is 0 (cross-column alignment is preserved)
  let globalMinRow = Infinity;
  for (const [lv, members] of columns) {
    members.sort((a, b) => {
      const ba = tentative.get(a)!,
        bb = tentative.get(b)!;
      if (ba !== bb) return ba - bb;
      return a.localeCompare(b, undefined, { numeric: true });
    });
    const wishes = members.map((id) => tentative.get(id) ?? 0);
    const mean = wishes.reduce((s, v) => s + v, 0) / wishes.length;
    const base = Math.round(mean) - Math.floor((members.length - 1) / 2);
    members.forEach((id, idx) => rows.set(id, base + idx));
    globalMinRow = Math.min(globalMinRow, base);
  }
  if (globalMinRow !== Infinity && globalMinRow < 0) {
    for (const [, members] of columns)
      for (const id of members) rows.set(id, rows.get(id)! - globalMinRow);
  }

  // ---- 3. place, aspect-aware: deep graphs WRAP into serpentine bands
  // (owner follow-up on story-layout.png — near-square pane on mobile AND
  // desktop, so the bounding box should be near-square too: a 10-column
  // chain in one row wastes the whole height and zooms tiny). Band choice
  // = the band count whose box aspect best matches opts.aspect (default
  // 1 = square), ties prefer FEWER bands; every candidate must fit the
  // interactive canvas width. Even bands read left->right, odd bands
  // right->left, so a band change continues vertically on the SAME side
  // (no long wrap diagonals).
  const originX = opts.originX ?? ORIGIN;
  const originY = opts.originY ?? ORIGIN;
  const colPitch = opts.colPitch ?? COL_PITCH;
  const rowPitch = opts.rowPitch ?? ROW_PITCH;
  const canvas = opts.canvas ?? CANVAS_SIZE;
  const targetAspect = opts.aspect ?? 1;

  const colKeys2 = [...columns.keys()].sort((a, b) => a - b);
  const colsTotal = colKeys2.length;
  const maxColsOnCanvas = Math.max(1, Math.floor((canvas - 2 * ORIGIN) / colPitch));
  const heightRowsOfCol = new Map<number, number>(
    colKeys2.map((lv) => [lv, membersRowCount(columns.get(lv) ?? [])])
  );
  const bandPlan = (() => {
    let best: { bands: number; perBand: number; score: number } | null = null;
    for (let bands = 1; bands <= colsTotal; bands++) {
      const perBand = Math.ceil(colsTotal / bands);
      if (perBand * colPitch + 2 * ORIGIN > canvas) continue; // must fit the width
      let heightRows = 0;
      for (let b = 0; b < bands; b++) {
        let maxRows = 1;
        for (let p = 0; p < perBand; p++) {
          const col = b * perBand + p;
          if (col >= colsTotal) break;
          maxRows = Math.max(maxRows, heightRowsOfCol.get(col) ?? 1);
        }
        heightRows += maxRows + 1; // +1: gap row between bands
      }
      const w = perBand * colPitch;
      const h = heightRows * rowPitch;
      const score = Math.abs(Math.log((w + 1) / (h + 1)) - Math.log(targetAspect));
      // ties prefer fewer bands (wider bands read better)
      if (best === null || score < best.score - 0.25) best = { bands, perBand, score };
    }
    return best ?? { bands: 1, perBand: colsTotal, score: 0 };
  })();

  const { bands, perBand } = bandPlan;
  const bandHeightRows: number[] = [];
  for (let b = 0; b < bands; b++) {
    let maxRows = 1;
    for (let p = 0; p < perBand; p++) {
      const col = b * perBand + p;
      if (col >= colsTotal) break;
      maxRows = Math.max(maxRows, heightRowsOfCol.get(col) ?? 1);
    }
    bandHeightRows.push(maxRows);
  }
  const snap = (v: number) => Math.round(v / anGrid) * anGrid;
  const out: Record<string, LayoutPoint> = {};
  let bandOffsetRows = 0;
  for (let b = 0; b < bands; b++) {
    for (let p = 0; p < perBand; p++) {
      const col = b * perBand + p;
      if (col >= colsTotal) break;
      const serpX = b % 2 === 0 ? p : perBand - 1 - p;
      const x = snap(originX + serpX * colPitch);
      const y = snap(originY + bandOffsetRows * rowPitch);
      const members = columns.get(colKeys2[col]) ?? [];
      for (const id of members) {
        const row = rows.get(id) ?? 0;
        out[id] = { x, y: snap(y + row * rowPitch) };
      }
    }
    bandOffsetRows += bandHeightRows[b] + 1; // gap row between bands
  }
  return out;
}

/** snap a free position onto the grid (drag hook) */
export function snapPoint(p: LayoutPoint): LayoutPoint {
  return {
    x: Math.round(p.x / anGrid) * anGrid,
    y: Math.round(p.y / anGrid) * anGrid,
  };
}

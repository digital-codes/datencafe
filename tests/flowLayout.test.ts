// tests for the layered flow layout (owner request 2026-12-16): inputs in
// column 0, displays right of their feeds, processing layered by DAG
// depth. Owner follow-ups: the box is ASPECT-AWARE (near-square pane on
// mobile + desktop -> deep chains wrap into serpentine bands on a compact
// grid, inside the 2000px interactive canvas), barycenter rows keep
// children beside their feeds (shortest-path force), and the
// display-refusal helper shared with the wire choke point.

import { describe, it, expect } from "vitest";
import {
  computeLayeredLayout,
  snapPoint,
  isDisplayType,
  anGrid,
} from "@/services/flowLayout";

const N = (id: string, classname: string, type: string) => ({ id, classname, type });

const pts = (l: Record<string, { x: number; y: number }>) => l;

describe("computeLayeredLayout (layered, aspect-aware)", () => {
  it("flows monotonically: each edge one column over (same band) or straight down (band wrap)", () => {
    const nodes = [
      N("N1", "loadcsv", "input"),
      N("N2", "barplot", "chart"),
      N("N3", "selrows", "proc"),
      N("N4", "renamecols", "proc"),
    ];
    const edges = [
      { from: "N1", to: "N3" },
      { from: "N3", to: "N4" },
      { from: "N4", to: "N2" },
    ];
    const l = pts(computeLayeredLayout(nodes, edges));
    for (const e of edges) {
      const a = l[e.from],
        b = l[e.to];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const sameBandStep = Math.abs(dx) === 150 && dy === 0; // serpentine may read leftward
      const bandWrap = dx === 0 && dy > 0;
      expect(sameBandStep || bandWrap).toBe(true);
    }
    // the display is one band step away from its feed (serpentine bands
    // read alternating directions — the S keeps the box square)
    expect(Math.abs(l.N2.x - l.N4.x) === 150 || (l.N2.x === l.N4.x && l.N2.y > l.N4.y)).toBe(true);
  });

  it("keeps every node right of its feed within a band (displays included)", () => {
    const nodes = [
      N("N1", "loadcsv", "input"),
      N("N2", "barplot", "chart"),
      N("N3", "selrows", "proc"),
    ];
    const edges = [
      { from: "N1", to: "N2" },
      { from: "N1", to: "N3" },
    ];
    const l = pts(computeLayeredLayout(nodes, edges));
    // 3 columns, 2 rows -> single band: both children right of the feed
    expect(l.N2.x).toBe(l.N3.x);
    expect(l.N2.x).toBe(l.N1.x + 150);
  });

  it("keeps fan-out children near their feed (barycenter rows)", () => {
    const nodes = [
      N("N1", "loadcsv", "input"),
      N("N2", "joindata", "proc"),
      N("N3", "renamecols", "proc"),
      N("N4", "tableplot", "table"),
      N("N5", "lineplot", "chart"),
      N("N6", "barplot", "chart"),
    ];
    const edges = [
      { from: "N1", to: "N2" },
      { from: "N2", to: "N3" },
      { from: "N3", to: "N4" },
      { from: "N3", to: "N5" },
      { from: "N3", to: "N6" },
    ];
    const l = pts(computeLayeredLayout(nodes, edges));
    // the three siblings share one column with CONSECUTIVE rows centered
    // on their feed's row -> every sibling edge spans one row max
    const sibs = [l.N4.y, l.N5.y, l.N6.y].sort((a, b) => a - b);
    expect(sibs[1] - l.N3.y).toBeLessThanOrEqual(90);
    expect(sibs[2] - sibs[0]).toBe(180); // 2 rows apart, compact pitch
  });

  it("wraps deep chains into near-square serpentine bands on the canvas", () => {
    const nodes = Array.from({ length: 13 }, (_, i) =>
      N(`N${i + 1}`, i === 12 ? "tableplot" : "selrows", i === 12 ? "table" : "proc")
    );
    const edges = Array.from({ length: 12 }, (_, i) => ({ from: `N${i + 1}`, to: `N${i + 2}` }));
    const l = pts(computeLayeredLayout(nodes, edges));
    const xs = Object.values(l).map((p) => p.x);
    const ys = Object.values(l).map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    // inside the interactive canvas AND near-square (the pane shape)
    expect(Math.max(...xs)).toBeLessThan(2000);
    expect(Math.max(...ys)).toBeLessThan(2000);
    expect(w / h).toBeGreaterThan(0.45);
    expect(w / h).toBeLessThan(2.2);
    // continuity holds over the whole wrapped chain
    for (let i = 1; i <= 12; i++) {
      const a = l[`N${i}`],
        b = l[`N${i + 1}`];
      const dx = Math.abs(b.x - a.x);
      const ok =
        (dx === 150 && b.y === a.y) || (dx === 0 && b.y > a.y);
      expect(ok).toBe(true);
    }
  });

  it("spacing uses the grid and stacks rows without overlap", () => {
    const nodes = [
      N("N1", "loadcsv", "input"),
      N("N5", "loadcsv", "input"),
      N("N2", "barplot", "chart"),
    ];
    const l = pts(computeLayeredLayout(nodes, [{ from: "N1", to: "N2" }]));
    for (const p of Object.values(l)) {
      expect(p.x % anGrid).toBe(0);
      expect(p.y % anGrid).toBe(0);
    }
    const col0 = [l.N1.y, l.N5.y];
    expect(new Set(col0).size).toBe(col0.length); // inputs stack
    expect(l.N2.y).toBe(l.N1.y); // single-member column at origin
  });

  it("snapPoint rounds onto the grid", () => {
    expect(snapPoint({ x: 137, y: 99 })).toEqual({ x: 140, y: 100 });
    expect(snapPoint({ x: 130, y: 100 })).toEqual({ x: 130, y: 100 });
  });

  it("handles a stray cycle without hanging (defensive)", () => {
    const nodes = [
      N("N1", "loadcsv", "input"),
      N("N2", "selrows", "proc"),
      N("N3", "barplot", "chart"),
    ];
    const edges = [
      { from: "N1", to: "N2" },
      { from: "N2", to: "N3" },
      { from: "N3", to: "N2" }, // would be refused upstream; stay safe
    ];
    const l = pts(computeLayeredLayout(nodes, edges));
    expect(Object.keys(l).length).toBe(3);
  });
});

describe("isDisplayType (shared with the wire choke point)", () => {
  it("treats chart/table/map/leaflet/output as sinks", () => {
    for (const t of ["chart", "table", "map", "leaflet", "output"]) {
      expect(isDisplayType(t)).toBe(true);
    }
    for (const t of ["input", "proc", "gen"]) {
      expect(isDisplayType(t)).toBe(false);
    }
  });
});

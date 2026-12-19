# Design

## Context

The canvas is the pinned companion library `datapipes@0.2.2`. Two facts
drive the approach:

- **Touch abort**: dataPipes attaches `pointerdown/move/up/cancel` handlers
  to its wrapper (`dist/DataPipes.js:919-1121`) but sets only
  `position/width/height/overflow/transformOrigin` on the wrapper — no
  `touch-action`. With the browser default (`touch-action: auto`), a touch
  drag on a node is claimed by the page-scroll gesture after a few pixels
  and the browser fires `pointercancel`; the library's cancel handler
  clears `isDragging`, which is exactly the observed "drags ~10 px then
  stops". The long-press logic itself is sound (>5 px movement cancels the
  hold timer), but iOS can additionally raise the native selection/callout
  UI on a long press, competing with the `nodeHold` menu gesture.
- **Overlapping parallel edges**: edges are drawn straight centre-to-centre
  (`drawScene` → `drawEdgeLine`), with label and arrowhead at the line
  midpoint. `addEdge` deliberately allows the same `from`/`to` pair twice
  when the `toPort` differs (only an identical port is replaced), so two
  wires A→B render pixel-identical and the lower one cannot be hovered or
  selected.

The fan-out change necessarily lives in the dataPipes repo (all drawing and
hit-testing is library-internal); the touch fix can be app-local.

## Goals / Non-Goals

**Goals:**

- Touch drags, background pan, pinch zoom and long-press menus work on the
  canvas without the browser hijacking the gesture.
- Same-pair parallel edges are automatically drawn as separated curves;
  selection, hover, labels and arrowheads follow the curve.
- Deterministic, reload-stable separation (same edges always fan out the
  same way).

**Non-Goals:**

- No obstacle avoidance for edges crossing unrelated nodes (user moves
  nodes instead).
- No changes to connect validation, the port model, design JSON shape,
  journal format or edge numbering.
- No new EdgeConfig option for the curve (automatic only).

## Decisions

1. **Touch fix: app-side CSS on `.pipeline-canvas`** (PipelineCanvas.vue).
   Set `touch-action: none` on the host plus
   `-webkit-user-select/user-select: none` and
   `-webkit-touch-callout: none` for the iOS callout. Rationale: browsers
   intersect the `touch-action` of the event target with its ancestors, so
   the host covers the library's wrapper without touching the pinned dist;
   no dataPipes release is needed and the fix ships immediately.
   *Alternative*: upstream wrapper style — rejected as the primary path
   (release dependency), but harmless to add to the library in the same
   upstream release as general hygiene (optional, not required).
2. **Fan-out: automatic grouping by directed pair in dataPipes.** In
   `drawScene`, group edges by the key `` `${from}->${to}` `` (directed — a
   reverse pair is a different key). Groups of size 1 keep the straight
   line; groups of n > 1 draw each member as a quadratic Bézier curve whose
   control point is the straight midpoint shifted perpendicular to the
   line by `(i - (n-1)/2) * spacing` (spacing ≈ 16 model px, tuned in the
   reference app). Group members are ordered by edge id with the library's
   existing natural-id sort so rendering is stable across reloads and
   renders.
3. **One geometry source for draw and hit-test.** The curve path
   (endpoint pair + per-edge control point) and its sampled points are
   produced by one shared helper in dataPipes; `drawEdgeLine`, the label
   position (curve point at t = 0.5, shifted perpendicular), the arrowhead
   (tangent at the curve end) and `hitTestEdge` (min distance to the
   sampled points, same threshold as today) all consume it. This prevents
   draw/hit-test drift — the classic failure mode of duplicated geometry.
4. **Library release as `0.3.0`** (visible behaviour change, no API
   change): upstream repo gets the fan-out + shared geometry + its own
   unit tests (geometry determinism, group ordering, hit-test on curve);
   datencafe bumps the pin from `~0.2.2` to `~0.3.0`.

## Risks / Trade-offs

- [`touch-action: none` disables page scrolling from the canvas area on
  phones] → the mobile workspace layout already scrolls in the surrounding
  panes, and the canvas implements its own pan/zoom; verify in the
  device walk (todo item 10) and via CDP touch emulation.
- [Curve geometry drift between rendering and hit-testing] → single shared
  path helper in the library, covered by dataPipes unit tests (decision 3).
- [dataPipes release dependency stalls the fan-out] → tasks are split so
  the touch fix lands independently; the pin bump is its own task and the
  suite stays green without it.
- [n-edge groups with awkward geometry (very short edges, many parallel
  wires)] → spacing is a single tuned constant; three-plus parallel edges
  are rare in teaching pipelines (port count bounds them in practice).
- [Pin bump changes third-party surface] → dependency set unchanged (no
  libraries added or removed), only the pinned version of the in-house
  companion package moves `~0.2.2` → `~0.3.0`.

## Migration Plan

1. Ship the app-side touch CSS (independent, no release coupling).
2. Upstream: implement fan-out + shared geometry in the dataPipes repo,
   release `0.3.0`.
3. Here: bump the pin, run `npm run build` (vue-tsc gate) + `npx vitest
   run`, verify with chromium-CDP touch emulation that node drag survives
   past the scroll-takeover point and that same-pair wires render
   separated.
   Rollback: revert the CSS change and re-pin `~0.2.2` (straight-edge
   behaviour restored; no data migration involved — design JSON is
   untouched by both parts).

## Open Questions

- Exact spacing constant and curve tightness — tuned against simpleDraw /
  datencafe screenshots during implementation, not a spec concern.

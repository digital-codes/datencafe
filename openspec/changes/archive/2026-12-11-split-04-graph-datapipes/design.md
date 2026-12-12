# Design

Phase 04 of `datencafe-modernization`: replace cytoscape.js + cytoscape-edgehandles
with the in-house **dataPipes** canvas library behind a new **`PipelineCanvas`**
wrapper component. See proposal.md for motivation; capability requirements in
`specs/node-graph-editor/spec.md`, hand-over facts in
`docs/phase-01-notes.md` ("Phase 03 hand-over" + "Phase 04" sections).

## Context

- `WorkFlow.vue` (fork `~/repos/datencafe`, branch `split-01-shell-and-mobile`,
  ~2.6k lines) concentrates all cytoscape usage: graph style/elements defs,
  `flowInit` (cytoscape + edgehandles init, `ehcomplete` port wiring),
  `taphold` node/edge context menus (replaced later by cytoscape-context-menus,
  which already moved to the Vuestic `CtxPopover`), `removeNode` + edge
  `_remove` handlers (port freeing + `msgOff`), `initFlow`
  (`cy.json(design.flow)` import of the design JSON), `generateFlowUrl`
  (`cy.json()` export), print/screenshot via `cy.fit()` + `cy.png()`,
  `NODEANIMATE` shape flicker, pan/zoom helpers bound to `FlowSpec
  (.5–10)`, resize subscription.
- Node/port model (datencafe side): every node class declares `ports`
  (input slots, e.g. `["A"]`, JoinData-style nodes `["A","B"]`, sources `[]`)
  and `edges`; instances live in `nodeList` (`nodeFactory`), wiring is
  `msgOn("UPD-<src>", port)` / `msgOff`. Occupancy map `data.ports[id]=bool`
  lives in the cytoscape node data today and is part of the design JSON.
- dataPipes (fork `~/repos/dataPipes`, branch `main`, v0.1.0, 490 lines):
  one canvas class — add/removeNode/addEdge/removeEdge, circle/square/star
  shapes, label/icon drawing, CSS-transform viewport (pan/zoom/center/reset),
  hit-testing for select/drag via `offsetX/Y`, two callback states
  (`init`, `up`), own vitest browser suite. Missing everything else.
- datencafe tests run in jsdom (no real canvas); the split-03 precedent keeps
  unit tests pure-function and verifies DOM interaction headless (chromium +
  `drive.mjs` design-JSON upload via `DataTransfer`).
- `keep-alive` on `WorkPage` (print round-trip) means the canvas component
  must survive deactivate/reactivate.

## Goals / Non-Goals

**Goals:**
- dataPipes covers the pipeline-editor needs of datencafe (ports, drag
  edge-creation, hit-test/delete edges, icons/shapes, JSON round-trip,
  fit-to-content, events, PNG export) with its own tests green first.
- `PipelineCanvas.vue` + a pure mapping module take over all graph work in
  datencafe; `WorkFlow.vue` keeps only node lifecycle (nodeFactory, providers,
  `msgOn`/`msgOff`, config/ctx popover chains, story/print flows).
- Design JSON keeps loading old files and exports a stable, diffable
  `flow` shape (compat shim; final serialisation is phase 07).
- cytoscape + edgehandles removed from dependencies.

**Non-Goals:**
- Design-JSON schema change (phase 07), agent-assistant graph tools (08),
  dataset IO (05), ML (06).
- Pixel-perfect parity of styles/hover/snap niceties with cytoscape —
  functional parity bar (same interaction tells the same story).
- Whole-page PNG/PDF formatting (owner-delayed, untouched alongside).

## Decisions

- **D1 Library-first, two-repo cut (spike containment):** all canvas
  mechanics are added in the **dataPipes repo** (new branch
  `split-04-graph-editor`, version 0.1.0 → 0.2.0, own vitest suite extended
  first), then consumed as a vendored pinned tarball
  (`datencafe/vendor/datapipes-0.2.0.tgz`, `file:` dep, gitignore exception
  like the other tarballs). datencafe gets only a thin wrapper — if the
  spike fails (edge drag-creation/hit-testing too immature), we stop without
  touching datencafe and cytoscape stays (owner-agreed fallback in the
  breakdown; phases 05+ unaffected). Alternative (fork-and-modify WorkFlow
  directly) rejected: it couples the risky spike to the migration.
- **D2 dataPipes API shape (ports + events in the library):**
  - `NodeConfig` gains optional `inputs: Array<{id, kind?}>` (input ports)
    and `outputKind?`; `EdgeConfig` gains `toPort?`. `addEdge` enforces:
    target declares the input, input not occupied (single edge per input,
    re-adding frees the previous), kind compatibility (`outputKind` vs input
    `kind`; empty = matches any). Every node keeps one implicit output.
  - `startEdge(nodeId)` enters edge-drag mode (out of `ptr-open-connection`
    or the context menu): preview follows the pointer, landing on a node
    emits callback `edgeTarget {from, to, freeInputs}` — **the host creates
    the edge** via `addEdge` (single-source decision point: port choice
    needs the datencafe `InputselPopover`); `edgeCancel` on drop elsewhere.
  - Callback event vocabulary (single callback, as today): `init`, `up`,
    `nodeHold` (long-press ≥ 600 ms, replaces cytoscape `taphold` node),
    `edgeHold` (long-press on edge), `edgeTarget`, `edgeCancel`,
    `nodeSelect` (selection changed). Payloads are plain objects; the
    constructor callback (function or CustomEvent name) stays.
  - `removeNode` also drops connected edges and reports removed edges
    (callback or return) so the host can detach listeners; `removeEdge`
    stays positional (`from`,`to`) + by id.
  - Icons: decoded `Image` cache keyed by source (no per-render
    `img.decode()` flicker); new shapes `rect`, `roundrect`, `octagon`
    (datencafe types chart/table → rect, proc → roundrect, input/gen →
    octagon, default → circle), border/bg colour per node already supported.
  - `toJSON()`/`fromJSON()` round-trip: nodes (id, x, y, size, shape,
    icon, label, colours, inputs/kinds) and edges (id, from, to, toPort,
    label) with **deterministic ordering** (nodes then edges, sorted by id,
    coordinates rounded to 0.1) — satisfies the round-trip spec scenario
    and diffability.
  - `fitToContent(padding?)`; zoom limits `zoomLimits {min,max}` (datencafe
    sets 0.5–10 from `FlowSpec`) replacing the hard-coded 0.25–1 clamp;
    `png({bg, maxWidth})` → dataURL (scale down via offscreen canvas).
  - Alternatives: DOM-based rendering (rejected — canvas keeps the
    dependency-free footprint and export path), emitting port choice into
    the library (rejected — UI belongs to the host).
- **D3 PipelineCanvas wrapper (datencafe):** `src/components/PipelineCanvas.vue`
  owns the DataPipes instance lifecycle (mount/activate/resize, exposes the
  ops WorkFlow needs: `addNode/removeEdge/...`, `startEdge`, `fit`, `png`,
  `animateNode`, `fromJSON/toJSON`) and translates the callback vocabulary
  into Vue emits. Node visuals (shape/border/icon/label) computed from the
  node type by a **pure module `src/services/pipelineGraph.ts`** which also
  owns the serialisation shim (D4) — unit-testable in jsdom without a
  canvas. WorkFlow keeps `nodeList`/instances/port bookkeeping and calls the
  component through a ref.
- **D4 Design-JSON `flow` compat shim (resolves the proposal's open
  question):** keep reading/writing the cytoscape-flavoured `elements` shape
  until phase 07 decides the new serialisation. Import accepts the old full
  cytoscape dump (uses only `elements[].data` + `.position`, ignores the
  rest) and our subset; export writes `{elements: [...]}` with the same
  data/payload fields the current code relies on (`id,name,ports,type`
  node data; `id,source,target,port,type` edge data), deterministic order.
  Port occupancy for export is *derived* from the dataPipes edges (no
  double bookkeeping); on import `fromJSON` marks occupied inputs. Old
  exports stay loadable, new exports stay diffable — strict break recorded
  as a phase-07 owner decision instead. Node ids/types/classnames are
  preserved so `initFlow`'s instance recreation and signal seeding
  (`msgOn(s.signal, s.port)`) continue unchanged.
- **D5 Interaction mapping (behaviour parity):** node long-press → existing
  `CtxPopover` (config/upload/download/connect/remove per instance type);
  edge long-press → remove; "connect" → `startEdge` → on `edgeTarget`: one
  free input auto-binds, several free inputs open `InputselPopover`,
  cancel/incompatible → no edge (user informed) — then `msgOn("UPD-<id>",
  port)` + root-data kick as today; edge removal (via node removal or menu)
  → `msgOff` + port freed. New node placement = viewport-centre + small
  stagger (same idea as `nextInsertedX`). `NODEANIMATE` = shape-to-star
  flicker via `animateNode`. `RESIZE` event and keep-alive reactivation →
  component re-fit (fixed-size canvas; no per-frame sizing needed).
- **D6 Migration order (per config rule):**
  1. dataPipes repo: library additions + tests + version bump + build/pack.
  2. datencafe: vendor tarball + `file:` dep, gitignore exception.
  3. `pipelineGraph.ts` (mapping + shim) with unit tests.
  4. `PipelineCanvas.vue` replaces the `.flow` container in `WorkFlow.vue`.
  5. Node add/remove + selection/hold interaction migrated.
  6. Edge creation/removal + `msgOn`/`msgOff` wiring migrated.
  7. Design JSON import/export through the shim; story start; PrintPage
     keep-alive round-trip intact.
  8. Print/screenshot PNG + `NODEANIMATE` migrated.
  9. Dependencies removed (`cytoscape`, `cytoscape-edgehandles`,
     `@types/cytoscape`, `@types/cytoscape-edgehandles`), type-only
     `cytoscape-context-menus` reference deleted; bundle-size record in
     `docs/phase-01-notes.md`; headless smoke; README update.
  Rollback: single revert range on the datencafe fork (back to split-03
  commit `1bdc404`); vendor tarball and dataPipes branch are inert side
  work.
- **D7 Dependency swap (record):** removed from `datencafe/package.json`:
  `cytoscape`, `cytoscape-edgehandles`, `@types/cytoscape`,
  `@types/cytoscape-edgehandles`; added: `datapipes`
  (`file:vendor/datapipes-0.2.0.tgz`). Nothing else changes in the dep tree
  (html2canvas stays for whole-page flows; store note kept from split-03).

## Risks / Trade-offs

- [Drag edge-creation / hit-testing on a bare canvas turns out immature]
  → spike containment: library work with its own suite comes first; stop
  without touching datencafe if it fails (owner-agreed fallback; capability
  stays open, cytoscape remains).
- [jsdom cannot execute canvas code] → keep DTO/mapping/serialisation pure
  in `pipelineGraph.ts` (unit tests; round-trip incl. port occupancy),
  verify DOM interaction headless via the split-03 `drive.mjs` pattern.
- [Pointer-event offsets vs CSS-transform viewport double-counting on
  mobile] → dataPipes already maps pointer coords through the transform;
  add touch-able long-press and pinch-free stepping (buttons only), verify
  in the headless + on-device pass the owner keeps per phase.
- [Compat shim drift vs real old design files] → round-trip unit tests plus
  headless upload of the existing sample `design-*.json` flows (incl. ports
  and sigs) before cutting the release bundle.
- [Render loop grows slow with icons/animation] → image cache, single-canvas
  redraw; teaching aid scale (tens of nodes) — performance explicitly not a
  primary goal (project constraint).
- [Behaviour gaps in edge labels / occupancy after import] → edge `type`
  string ("e1-A") and `data.ports` map preserved verbatim through the shim;
  initFlow path untouched.

## Migration Plan

See D6 order; each datencafe step keeps `npm run typecheck` (vue-tsc strict,
zero errors) and `npm test` green before the next, matching the process
recommendations in `docs/phase-01-notes.md`. Library step one is a separate
repo/branch so a failure costs nothing in datencafe. After step 9: rebuild
the web bundle (`datencafe-web-dist.zip`) per the phase notes.

## Open Questions

None blocking. The proposal's open question (compat shim vs strict break
for the design-JSON `flow` shape) is resolved here as **compat shim until
phase 07** (D4); the owner can still choose a strict break at 07 without
reopening this phase.

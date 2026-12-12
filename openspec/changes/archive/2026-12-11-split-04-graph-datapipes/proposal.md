# Proposal

> Draft prepared at the end of the split-03 session (2026-12-10) from the
> umbrella plan (`docs/change-breakdown.md` phase 04) and the hand-over notes
> in `docs/phase-01-notes.md` ("Phase 03 hand-over" section). The next
> session should refine this via the normal propose flow (specs/design/tasks)
> before applying.

## Why

Phase 04 of the datencafe modernization (graph editor). The pipeline canvas
is built with cytoscape.js + cytoscape-edgehandles (~800+ lines of canvas,
port, menu and drag logic concentrated in `WorkFlow.vue`). The owner
maintains an in-house canvas library, **dataPipes** (`~/repos/dataPipes`,
v0.1.0: nodes/edges/shapes/pan/zoom/select + callback on a plain canvas),
which covers the core drawing needs. Per umbrella design D2, node/edge
authoring logic moves into a `PipelineCanvas` wrapper component and cytoscape
is removed (large, DOM-based, unmaintained in this fork). This phase is the
**riskiest spike** of the sequence: edge drag-creation and hit-testing on a
bare canvas may fail — the breakdown explicitly allows the spike to stop
without blocking phases 05+ (cytoscape would stay, capability stays open).

## What Changes (draft — refine in design)

- Extend **dataPipes** (in its own repo + tests before vendoring):
  - input/output **ports** with occupied-check and compatible-kind validation
  - **drag edge-creation** (edgehandles equivalent) + edge **hit-testing**
    and delete
  - node **icons** (thumbnail images) and datencafe-style shapes/labels
  - **JSON round-trip** (graph + positions, stable for diffing)
  - **fit-to-content**, node select/move/drag events, delete-edge UX,
    an animation hook for `NODEANIMATE`
- Introduce **`PipelineCanvas.vue`** wrapping dataPipes; `WorkFlow.vue`
  keeps node lifecycle (nodeFactory, providers, `msgOn`/`UPD-<id>`,
  `initialize`d signals) and the existing popovers/config chain.
- Port Mediterranean graph behaviour: add node (NodeSel), connect (compat
  port per `DcNode.ports/edges`), remove (listeners detached, generator
  stopped), data preview/download from a node.
- Keep reading/writing the design-JSON `flow` shape until phase 07 decides
  the serialisation (owner decision: compat shim vs strict break — open
  question for design).

## Capabilities

### New Capabilities
- `node-graph-editor`: canvas graph rendering, interactive edge creation,
  node lifecycle sync, data inspection on nodes, deterministic
  serialisation (requirements copied from umbrella
  `datencafe-modernization/specs/node-graph-editor/spec.md`).

### Modified Capabilities
<!-- None. -->

## Impact

- **datencafe**: `src/components/WorkFlow.vue` (cytoscape/edgehandles out,
  PipelineCanvas in), new `src/components/PipelineCanvas.vue`,
  `src/assets/nodes/` type defs stay, popovers unchanged.
- **dataPipes repo**: API additions above; vendored tarball refresh
  (`datencafe/vendor/datapipes-<v>.tgz`, recipe in phase-01-notes).
- Export flows: print/PDF needs a graph raster (former `cy.value.png()`).
- Bundle shrinks with cytoscape + edgehandles removed (record in
  `docs/phase-01-notes.md` like phase 03 did).

## Out of scope

- Design-JSON schema change (phase 07), agent-assistant graph tools (08),
  dataset IO (05), ML (06).

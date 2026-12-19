# Proposal

## Why

Two usability defects in the pipeline canvas: on touch devices, dragging a
node starts and then aborts after roughly ten pixels (the browser takes the
gesture over for page scrolling and cancels the pointer), and parallel edges
between the same node pair — one source wired to two input ports of the same
destination — are drawn as identical straight lines that fully overlap, so
the wires and their labels/arrows are indistinguishable and the lower one
cannot be selected.

## What Changes

- Suppress the browser's scroll-gesture takeover on the canvas: app-side
  CSS (`touch-action: none` plus touch-callout/user-select suppression) on
  the `.pipeline-canvas` host so node drags, background panning, pinch zoom
  and the long-press menu gesture work on touch devices.
- In the dataPipes companion library (upstream, then pin bump here): detect
  edges that share the same `from` + `to` pair and fan them out
  automatically as separated curved (bent) lines instead of identical
  straight lines. No config change is needed by the app; single edges
  between a node pair keep the straight rendering.
- Out of scope: automatic obstacle avoidance for edges crossing unrelated
  third nodes (the user resolves that by moving nodes), edge routing
  changes for edges between different node pairs, and any change to the
  connect validation, port model, serialization or journal formats.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `node-graph-editor`: new touch-gesture requirement (node drag, pan, pinch
  zoom and long-press work on touch devices without browser gesture
  takeover) and new parallel-edge rendering requirement (same-pair edges
  render as separated curves; hit-testing and labels follow the curve).

## Impact

- `src/components/PipelineCanvas.vue` (host CSS only) — touch fix.
- dataPipes companion repo (not this repo): `drawScene`/`drawEdgeLine`
  fan-out of same-pair edges plus edge hit-testing and label/arrow
  placement on curved edges; released and pinned here
  (`package.json`, `semver:~0.2.2` → new release) once available.
- Tests: new vitest coverage for the fan-out behaviour (graph shape and
  rendering-independent checks) and for the touch-CSS presence; no design
  JSON format changes, so export/import and the journal stay untouched.

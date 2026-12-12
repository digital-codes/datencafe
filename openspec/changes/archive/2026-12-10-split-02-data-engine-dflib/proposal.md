# Proposal

## Why

Phase 02 of the datencafe modernization (see `docs/change-breakdown.md`; depends
on phase 01 `split-01-shell-and-mobile`). datencafe's data engine runs on
danfojs (bundled with a full TensorFlow.js runtime, ~7.9 MB chunk for the
workflow alone) and drags SheetJS transitive dependencies. The in-house
`dflib`/`dfConverters` libraries are meant to replace it, keeping the tool
light, teachable and dependency-minimal. Swapping the engine now gives every
later phase (visualization, graph editor, ML lab) a small, fully typed data
core, and removes the last SheetJS trace plus the danfojs IO/plotly baggage.

## What Changes

- **BREAKING** Replace danfojs with the in-house `dflib` DataFrame everywhere
  in the data engine (all node classes, the shared `DcNode.dfd` facade,
  WorkFlow import/export, ImportPopover prop typing).
- Extend **dflib** with the capabilities the nodes need (Series arithmetic and
  comparison operations, empty/column-object constructors, row/column concat,
  column-wise NaN culling, per-column statistics for the describe table,
  multi-key frame join with inner/outer/left modes) and implement missing
  pieces with tests in dflib, not in datencafe.
- Fix and centralise **dfConverters** conversions (DataFrame↔tensor round-trip
  bug, image blob conversions) and use them from the webcam/sketch popovers so
  TensorFlow.js is confined to conversion boundaries — data preprocessing runs
  without tfjs.
- Replace danfojs IO in loaders: CSV via a small in-repo parser (delimiter
  sniffing, no new dependency), JSON via FileReader, Excel stays on
  `xlsxreader` (header-row handling moves to the call site).
- Rebase **RealTime** streaming on dflib with a row-batch strategy and stable
  column semantics replacing `concat`+`dropNa(axis:1)`.
- Delete the danfojs plumbing from phase 01 (vite aliases,
  `src/types/danfojs-deep.d.ts` shims, `overrides` + vendored
  `vendor/xlsx-0.19.3.tgz`) and the danfojs/transitive-papa dependency lines.
- Preserve the PubStore wire format (`Row[]` JSON) — no stored-data migration
  needed — and keep the dtype vocabulary (`int32|float32|string`) via a facade
  adapter over dflib dtypes.

Out of scope (later phases): visualization swap (Plotly→ECharts and danfojs
`.plot()` demos — phase 03), graph editor (cytoscape→dataPipes — phase 04),
CORS/proxy work (phase 05), tfjs removal for the ML lab (phase 06 keeps dfLib
despite tfjs? no — tfjs stays only inside dfConverters/webcam paths until
phase 06 drops it), design exchange (phase 07), agent assistant (phase 08).

## Capabilities

### New Capabilities
- `data-engine`: tabular operations on the in-house dflib DataFrame, loader IO
  without danfojs, tfjs confined to conversion boundaries, schema (columns +
  types) propagation between nodes.

### Modified Capabilities
<!-- None: the capability locale is fresh; app-shell/typescript-quality from
     phase 01 keep their requirements. -->

## Impact

- **datencafe** (`~/repos/datencafe`): `src/classes/*` (all node classes
  repointed to the facade), `src/classes/DcNode.ts` (facade + ctypes adapter),
  `src/services/csvParse.ts` (new, small CSV parser), WorkFlow export path,
  ImportPopover/cam/sketch popovers, `package.json` (danfojs out; direct
  pinned `@tensorflow/tfjs` in until phase 06), `vite.config.ts` (danfojs
  aliases out), `src/types/danfojs-deep.d.ts` (deleted).
- **dfLib** (`~/repos/dfLib`): Series ops, constructors, concat, dropNa
  columns, statistics, multi-key join — each with vitest coverage; vendored
  tarball into `datencafe/vendor/` and pinned dep.
- **dfConverters** (`~/repos/dfConverters`): fromTensor index bug, image blob
  entry points used by cam/sketch popovers.
- Bundle: WorkFlow chunk is expected to shrink dramatically (~7.9 MB incl.
  danfojs+tfjs+plotly → dflib-only path, tfjs kept for cam/sketch until 06).
- CI/tests: data-engine parity tests replaced with dfLib-based unit tests.

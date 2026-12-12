# Design

## Context

Phase 01 delivered Vite + Vuestic + strict TS + vitest and Capacitor 8; the
data engine still runs on danfojs 1.2 (which pulls TensorFlow.js 3.x and the
SheetJS tarball transitively, ~7.9 MB workflow chunk). A full inventory of
node-class danfojs usage and dflib 0.1.7 gaps exists
(`docs/phase-01-notes.md` updates, proven findings):

- Single choke point: every node uses `DcNode.dfd` ({DataFrame, toJSON, toCSV,
  readExcel, readCVS, readJSON, concat, merge}); loaders additionally use
  danfojs deep imports (`readCSVBrowser`, `readJSONBrowser`).
- Store wire format: `dfd.toJSON(df)` → `Row[]` via `PubStore` — dflib
  `toJSON(true)`/`fromJSON(Row[])` round-trips byte-compatibly.
- Dtype vocabulary used by `specs`: positional strings `int32|float32|string`
  compared by `DcNode.specsChanged()`; dflib exposes `getDtypes()` as a
  `{column: 'number'|'string'|'mixed'}` record — needs an adapter.
- Concrete dflib gaps: Series (column access + add/sub/mul/div/pow, eq/ne/lt/
  le/gt/ge, sum, apply), zero-arg + column-object constructors, concat
  (axis 0 and 1), column-wise NaN culling, statistics beyond mean/min/max
  (std/median/mode for describe), multi-key join with `inner|outer|left`.
- dfConverters has a `fromTensor` row/column indexing bug and contains the
  conversion helpers CamPop/SketchPop currently hand-roll inline with tfjs.
- RealTime streams via WebSocket with `concat`+`dropNa(axis:1)` per message.

## Goals / Non-Goals

**Goals:**
- One data type in the app: `dflib.DataFrame` behind the `DcNode.dfd` facade.
- All 25 node classes behavioural parity (loading, transform, stats, charts).
- danfojs + its transitive chain gone from datencafe; tfjs usage confined to
  dfConverters/webcam/sketch (removed in phase 06).
- Util tests for every new dflib capability; parity unit tests in datencafe.

**Non-Goals:**
- Visualization swap (Phase 03; charts only get their data access repointed).
- cytoscape/dataPipes (04), CORS/bridge/proxy (05), tfjs removal + in-house ML
  (06), design exchange (07), assistant (08).
- Configurable RealTime endpoint beyond the umbrella's noted item (a): keep
  hardcoded host handling as-is unless trivial to type.

## Decisions

- **D1 Migration order** (mirrors danfojs complexity ranking):
  1. dflib gaps + tests (in `~/repos/dfLib`) → vendored tarball, pinned dep.
  2. dfConverters fixes + tests (in `~/repos/dfConverters`) → tarball.
  3. Facade swap in `DcNode.ts` (dflib re-exports + ctypes adapter +
     concat/merge/toCSV-download helpers) — danfojs imports deleted.
  4. Loaders (LoadCsv via new `src/services/csvParse.ts`, LoadJson via
     FileReader, LoadExcel header-slice, LoadGeo import clean-up).
  5. Generators/streaming (RandomGen, WebCam col-object ctor; RealTime batch).
  6. Processor nodes (RenameCols, AddRows, AddCols, SelRows, JoinData,
     GrpItems, DataInfo, KmeansCluster, LinRegress; stubs compile-check only).
  7. Read-only chart nodes + ImportPopover + WorkFlow export path.
  8. Cam/Sketch popovers onto dfConverters; verify no preprocessing tfjs.
  9. Cleanup: danfojs deps/overrides/tarball/aliases/shims; typecheck/test/CI;
     vendored-tarball refresh note in README.
- **D2 Facade & dtype adapter**: `DcNode.dfd` stays THE access point, now
  wrapping dflib (`DataFrame`, `toJSON = df.toJSON`, `concat`, `merge`) plus a
  `ctypes(df): string[]` helper mapping dflib dtypes to the app vocabulary:
  `number → all-integer ? 'int32' : 'float32'`, `string|mixed → 'string'`,
  `undefined → 'string'`. Column order from `columnNames()`. All nodes keep
  their current specs-building code shape.
- **D3 dflib gaps implemented in dfLib** (not in datencafe):
  Series value-holder with binops (+scalar broadcast), comparators (returning
  boolean Series), `sum`, `apply`; constructors accepting `Row[] | any[][] |
  Record<string, any[]>` and `new DataFrame()`; `concat({dfList, axis})` with
  axis 0 (rows) and 1 (columns incl. Series); `dropNa(axis: 'columns' | 1)`
  column culling; `std/median/mode(column)` for the describe table;
  `join(left, right, on: string[], how: 'inner'|'outer'|'left')` (extends the
  first-column join; existing callers keep a single-key default); `unique`
  powers GrpItems. CSV/JSON/Excel IO stay OUT of dflib (converters/parsers live
  in the consumers).
- **D4 CSV parsing in-repo**: `src/services/csvParse.ts` (~80 lines): snapshot
  RFC-quoted fields, delimiter sniffing between `,` `;` `\t` on the first
  lines, header=false semantics matching danfojs's papaparse defaults used
  today (first row = header). No new dependency.
- **D5 RealTime strategy**: keep the WebSocket + per-message notify; replace
  `concat`+`dropNa` with a class-side `rows: Row[]` accumulator + running
  intersection of message keys; rebuild `new dflib.DataFrame(rows, columns)`
  per message (teaching-scale volumes), publish per message as before.
- **D6 tfjs boundary**: `dfConverters` gains `fromImageBlob`/`toTensor`/
  `fromTensor` as the only tf-importing module boundary for data; CamPop/
  SketchPop delegate. datencafe declares tfjs directly (pinned) until phase 06
  removes it.
- **D7 Removed dependencies** (all in this change): `danfojs`, its
  `overrides` block, `vendor/xlsx-0.19.3.tgz`, vite danfojs aliases,
  `src/types/danfojs-deep.d.ts`; added: pinned `dflib`, `dfConverters`
  vendored tarballs, pinned `@tensorflow/tfjs` (direct, phase-06-bound).

## Risks / Trade-offs

- **Parity subtleties**: describe-table row labels (danfojs describe index),
  integer/float dtype inference vs danfojs ctypes, merged join ordering.
  Mitigation: parity unit tests per node family against recorded danfojs
  behaviour; explicit dtype adapter tests.
- **Bundle metric**: WorkFlow chunk should shrink from ~7.9 MB; tfjs remains
  via dfConverters/cam until 06 — measure and record, don't promise 06 numbers.
- **Streaming throughput**: per-message rebuild is O(batch) — acceptable at
  teaching scale; batched rebuild documented as trade-off vs danfojs concat.
- **dfConverters fromTensor bug fix changes layouts** — only the cam/sketch
  paths and the dead InfoPage demo consume tensors today; low blast radius.
- Vendored tarball mechanism keeps working (proven by xlsxreader in phase 01).

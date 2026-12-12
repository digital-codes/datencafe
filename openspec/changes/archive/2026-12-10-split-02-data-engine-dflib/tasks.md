# Tasks

> Phase 02 of `datencafe-modernization` (see `docs/change-breakdown.md`; hand-over notes in `docs/phase-01-notes.md`).
> Adds capability `data-engine`. Work happens on the local forks
> `~/repos/dfLib`, `~/repos/dfConverters` and `~/repos/datencafe`
> (commit-only; never push `origin`), consumed in datencafe via vendored
> tarballs (recipe in `docs/phase-01-notes.md`).

## 1. dfLib gaps (~/repos/dfLib, vendored into datencafe)

- [x] 1.1 In `dfLib/src/DataFrame.ts`: support `new DataFrame()` (empty) and a `Record<string, any[]>` column-object argument next to `Row[]`/`any[][]`
- [x] 1.2 In `dfLib/src/Series.ts`: add a Series value-holder with `add/sub/mul/div/pow` (incl. scalar broadcast), `eq/ne/lt/le/gt/ge` (boolean Series), `sum/mean/min/max`, `map/apply(fn)` — exported and used by DataFrame.column(col)
- [x] 1.3 In `dfLib/src/DataFrame.ts`: add `concat({dfList, axis})` with axis 0 (row concat) and axis 1 (column stack incl. Series), column union semantics pseudo-matching danfojs
- [x] 1.4 In `dfLib/src/DataFrame.ts`: add `dropNa({axis})` dropping columns (axis 1) with any NaN/undefined value
- [x] 1.5 In `dfLib/src/DataFrame.ts`: add per-column `std/median/mode(column)` statistics (describe-table support for DataInfo)
- [x] 1.6 In `dfLib/src/DataFrame.ts`: extend `join(left, right, on: string[], how: 'inner'|'outer'|'left')` to n-column keys (keep existing single-key caller shape working)
- [x] 1.7 In `dfLib/tests/`: vitest coverage for every new capability (constructors, Series ops, comparators, concat both axes, dropNa columns, stats, multi-key join, Row[] round-trip)
- [x] 1.8 In `dfLib`: build, `npm pack`, vendor tarball into `datencafe/vendor/`, pin dependency in `datencafe/package.json`, add gitignore exception

## 2. dfConverters fixes (~/repos/dfConverters, vendored into datencafe)

- [x] 2.1 In `dfConverters/src/DfConverters.ts`: fix `fromTensor` row/column mapping bug (columns must not transpose across rows)
- [x] 2.2 In `dfConverters/src/DfConverters.ts`: align `toTensor` dtype handling (numeric-only guard with a clear error on string columns) and review the `toImageBlob` double-scaling of RGBA values against its test expectations
- [x] 2.3 In `dfConverters/tests/`: round-trip tests `DataFrame→tensor→DataFrame` (values + column names) and image blob conversion tests stay green after fixes
- [x] 2.4 In `dfConverters`: build, `npm pack`, vendor tarball into `datencafe/vendor/`, pin dependency in `datencafe/package.json`

## 3. Facade swap (~/repos/datencafe/src/classes/DcNode.ts)

- [x] 3.1 In `datencafe/src/classes/DcNode.ts`: repoint the static `DcNode.dfd` facade to dflib — `DataFrame`, `toJSON`, `renameColumns/dropCols` passthroughs, `concat`, `merge` — including the multi-key join signature
- [x] 3.2 In `datencafe/src/classes/DcNode.ts`: add the `ctypes(df): string[]` dtype adapter (`number→int32|float32`, `string|mixed→string`) preserving the `specsChanged()` vocabulary
- [x] 3.3 In `datencafe/src/classes/DcNode.ts`: drop danfojs imports, drop the unused facade entries (`readExcel/readCVS/readJSON`), drop the `danfojs/dist` deep import
- [x] 3.4 In `datencafe/src/classes/DcNode.ts`: replace `dfd.toCSV(df,{fileName,download})` with a small download helper over `toArray(true)` (CSV string → Blob → object URL) keeping the export feature

## 4. Loaders (~/repos/datencafe/src/classes)

- [x] 4.1 In `datencafe/src/services/csvParse.ts` (new): minimal quoted-field CSV parser with `,`/`;`/tab delimiter sniffing and papaparse-parity options used by LoadCsv (header row as columns)
- [x] 4.2 In `datencafe/src/classes/LoadCsv.ts`: replace `readCSVBrowser` with `csvParse` + `dflib.fromArray/constructor`, keep fetch/upload/provider-publish flow, update per-message `ctypes` usage to the adapter
- [x] 4.3 In `datencafe/src/classes/LoadJson.ts`: replace `readJSONBrowser` with FileReader+JSON.parse + column-object constructor, keep GeoJSON guard
- [x] 4.4 In `datencafe/src/classes/LoadExcel.ts`: slice off the header row before constructing the DataFrame (drop/reset index gone), keep xlsxreader numeric coercion
- [x] 4.5 In `datencafe/src/classes/LoadGeo.ts`: remove the unused danfojs imports (geojson passthrough unchanged)

## 5. Generators and streaming (~/repos/datencafe/src/classes)

- [x] 5.1 In `datencafe/src/classes/RandomGen.ts` and `WebCam.ts`: use the column-object constructor; keep the interval publish flow
- [x] 5.2 In `datencafe/src/classes/RealTime.ts`: replace `concat`+`dropNa(axis:1)` with the row-batch accumulator (rows + running key intersection → rebuild DataFrame per message), emit `NODEANIMATE`/`UPD-` per message as before

## 6. Processor nodes (~/repos/datencafe/src/classes)

- [x] 6.1 In `datencafe/src/classes/RenameCols.ts`, `AddRows.ts`: `renameColumns/dropCols` and row `concat` via the facade
- [x] 6.2 In `datencafe/src/classes/SelRows.ts`: rewrite the query/eq-ne-lt-le-gt-ge filter chain on dflib Series comparators with the ctypes adapter for coercion
- [x] 6.3 In `datencafe/src/classes/AddCols.ts`: rewrite column-merge arithmetic (`Series` add/sub/mul/div, index length check, axis-1 concat with suffix rename) on dflib
- [x] 6.4 In `datencafe/src/classes/JoinData.ts`: use the multi-key `join` with inner/outer/left and the First/Second column resolution
- [x] 6.5 In `datencafe/src/classes/GrpItems.ts`: replace `groupby().groups` with `unique(column)` + group-key frame construction
- [x] 6.6 In `datencafe/src/classes/DataInfo.ts`: rebuild the describe table from dflib `count/std/median/mean/min/max` with explicit row labels (NaN-guard fillNA stays)
- [x] 6.7 In `datencafe/src/classes/KmeansCluster.ts` and `LinRegress.ts`: repoint `loc/values` and the Series arithmetic chain to dflib (k-means stays hand-rolled; LinRegress OLS over Series ops)
- [x] 6.8 In `datencafe/src/classes/*` stubs (DfMath, ScalarMath, SelCell*, SetValue, SelCols): compile-check only, no logic

## 7. Chart nodes and shell (~/repos/datencafe/src)

- [x] 7.1 In `datencafe/src/classes/{TablePlot,BarPlot,ScatterPlot,HistoPlot,LinePlot}.ts`: repoint `columns/ctypes/values` and LinePlot's `apply(formatFloat)` to the facade/dflib (no Plotly changes)
- [x] 7.2 In `datencafe/src/components/ImportPopover.vue`: retype the `dt: DataFrame` prop to dflib and `preview.values` via `toArray(false)`
- [x] 7.3 In `datencafe/src/components/WorkFlow.vue`: repoint the dummy-data round-trip test and the CSV export/download path to dflib + the download helper (FEATURESET branch unchanged)

## 8. TensorFlow boundary (~/repos/datencafe/src/components/popovers)

- [x] 8.1 In `datencafe/src/components/popovers/CamPop.vue` and `SketchPop.vue`: delegate resize/normalise/toPixels/toDataURL plumbing to `dfConverters` (toTensor/of-image helpers), keeping behaviour identical
- [x] 8.2 In `datencafe/package.json`: add direct pinned `@tensorflow/tfjs` (used by dfConverters boundary; removed entirely in phase 06) and delete `danfojs`, its `overrides`, `vendor/xlsx-0.19.3.tgz`, the vite danfojs aliases and `src/types/danfojs-deep.d.ts`

## 9. Typecheck, tests, parity and CI (~/repos/datencafe)

- [x] 9.1 In `datencafe/tests/`: add data-engine parity tests (Row[] round-trip, ctypes adapter mapping incl. int-vs-float inference, concat both axes, join inner/outer/left, group-key output, RealTime stable-columns behaviour)
- [x] 9.2 In `datencafe`: strict typecheck passes with zero errors and the vitest suite is green; bundle-size note: record the new WorkFlow chunk size (before: ~7.9 MB) in `docs/phase-01-notes.md`
- [x] 9.3 In `datencafe`: smoke-verified RandomGenerator → line chart flow on the dev server (user's proven flow from phase 01), plus CSV/JSON/Excel loads in the browser
- [x] 9.4 In `datencafe/README.md`: update the framework/libraries XLSX/danfojs sections (SheetJS trace fully gone from the app)

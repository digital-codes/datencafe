# Proposal

## Why

The owner reviewed `docs/node-function-review.md` and recorded a **Solution**
line for each of the 10 code observations (todo item 15): three catalog info
texts contradict the implementations, the manual download/upload bridge is
broken end-to-end, two loader failure paths are invisible (LoadExcel read
errors hang forever; LoadGeo mis-validates), one upload type slips past the
FeatureCollection refusal, the DataInfo fill option ignores its configured
value, and four dead class stubs linger. This change implements those nine
actionable solutions (item 7/RealTime is a decided no-op).

## What Changes

- Catalog info texts (en+de, nodeTypes.json): `randomgen` drops the "(seed
  option)" claim; `kmeanscluster` drops the "adds a cluster label column"
  claim; `histoplot` reworded to the real `xaxis` select + automatic
  Freedman–Diaconis binning. DataInfo's `function` text updated to the new
  fill-value semantics.
- Manual bridge (WorkFlow `openIframe` + loaders): remove the four
  loader-side duplicate `URLOADPREFIX` emits (fetchFile's step 3 already
  emits `{id, url}`); guard the handler against malformed payloads
  (`!url`); keep the auto-click of the download link and show a visible
  hint naming the requesting node and the suggested bridge filename.
- LoadGeo: replace the inverted (and crashing) validity check with standard
  error handling — refuse non-FeatureCollection JSON (missing `type`, wrong
  `type`, or missing `features`) with the visible alert and no publish.
- LoadExcel: add the missing upload `FileReader.onerror` so a read error
  surfaces instead of leaving a pending promise.
- LoadJson: refuse `.geojson` uploads immediately with the use-loadgeo hint
  (matching the URL path's refusal).
- DataInfo: the fill option becomes the FILL VALUE — NA cells are replaced
  with the configured number before describe (`0` stays the off/default
  state); drop the misleading 0/1 min/max clamp; recipe + fn text updated to
  the new semantics.
- Delete dead class stubs `ScalarMath.ts`, `SelCell.ts`, `SelCols.ts`,
  `SetValue.ts` (and the equally unreferenced `SelCellByFeature.ts`/
  `SelCellByIndex.ts` if also orphaned) after a reachability check.
- Out of scope: RealTime internals (decided no-op), the fn/info text
  rewording beyond the five named classes, any new node behaviour.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `data-engine`: loader IO gains the visible-failure contract (LoadExcel
  upload read error surfaces; JSON upload refuses geo packages) and the
  DataInfo fill option semantics (fill value, `0` = off).
- `dataset-io`: the manual download/upload bridge requirement is extended —
  exactly one bridge signal per failed load with the `{id, url}` payload,
  the download click verified, and a hint naming the node + suggested
  filename.
- `geo-nodes`: loadgeo input validation — a non-FeatureCollection JSON is
  refused visibly instead of crashing on the inverted check.

## Impact

- `src/assets/nodes/nodeTypes.json` (5 info texts en/de + datainfo fn),
  `src/classes/{LoadCsv,LoadJson,LoadText,LoadGeo,LoadExcel,DataInfo}.ts`,
  `src/components/WorkFlow.vue` (`openIframe`), deletion of 4–6 stub class
  files (+ classlist script references if any).
- `src/assets/agent/recipes.en.json`/`de.json` (dataset-stats-table fill
  semantics), docs (`node-function-review.md` status column, todo item 15).
- Tests: loader refusal/failure tests, DataInfo fill-value test, bridge
  payload tests (`dataBridge` naming untouched).

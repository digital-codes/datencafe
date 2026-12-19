# Tasks

## 1. Catalog info texts (en/de) + fn text

- [x] 1.1 nodeTypes.json: randomgen — remove "(seed option)" claim (en+de info); kmeanscluster — remove the "adds a cluster label column" claim (en+de); histoplot — replace "column option"/"bins option" wording with the `xaxis` select + automatic Freedman-Diaconis binning (en+de); datainfo — replace "pass-through" wording with statistics-frame output (en+de); update the datainfo `function` text to the new fill-value semantics. Verify: `npx vitest run tests/nodeTypesFunction.test.ts` green.

## 2. Loader fixes

- [x] 2.1 LoadGeo: standard validity check (has type + FeatureCollection + features array; else alert + meta.warning + no publish) in `saveContent`; valid FCs unchanged. Verify: new tests for missing type / wrong type / missing features / valid FC pass.
- [x] 2.2 Bridge: remove the duplicate `URLOADPREFIX` emits in LoadCsv/LoadJson/LoadText/LoadGeo failure paths; add `bridgePayloadOk` pure helper in `src/services/dataBridge.ts`; WorkFlow `openIframe` uses it and shows the upload hint (node id + `bridgeName`) after the download click; keep the click. Verify: unit tests for the helper (undefined/string payload ignored, object passes) + a loader failure test asserting exactly one IFRAME signal.
- [x] 2.3 LoadExcel: add `fileReader.onerror` (surface "read error" alert + reject, nothing published). Verify: FileReader-error test passes.
- [x] 2.4 LoadJson: refuse `.geojson` uploads with the use-loadgeo hint. Verify: upload('.geojson') test passes, .json upload unaffected.
- [x] 2.5 DataInfo: fill option stores/reads the effective value via a `current ?? value` accessor written to both fields; remove min/max 0/1 clamps; compute `df.fillNA(fillValue)` with `0` = off; alert wording updated. Verify: new DataInfo test (fill=4 replaces NA cells; 0 leaves NaN) + agent-seam configure path.

## 3. Stub cleanup

- [x] 3.1 Reachability check (rg imports/NodeFactory/tests/scripts) for ScalarMath/SelCell/SelCols/SetValue/SelCellByFeature/SelCellByIndex; delete the orphaned files + fix any dangling script references. Verify: `npx vue-tsc --noEmit` clean, suite still green, no references remain.

## 4. Docs + integration

- [x] 4.1 Docs: node-function-review.md — mark observations 1-6/8-10 solved (or statuses); dataset-stats-table recipe en/de corrected to the fill-value semantics (`{fillna: 4}` example); agent-assistant capability-table row for datainfo if needed; todo item 15 completion record. Verify: docs grep clean of the old claims.
- [x] 4.2 Full gate: `npx vue-tsc --noEmit`, `npx vitest run`. Verify: suite green, vue-tsc clean.

## Workflow follow-up

- Archive after review; live bridge smoke (download hint + upload round trip) once the owner runs a serverless session next.

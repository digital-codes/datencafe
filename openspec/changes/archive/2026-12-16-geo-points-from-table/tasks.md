# Tasks

All tasks touch the datencafe repo (`/mnt_ai/agent/datencafe`); no other
repository is involved.

## 1. geocreate skip-and-warn (`src/classes/GeoCreate.ts`)

- [x] 1.1 In `src/classes/GeoCreate.ts`: replace the all-or-nothing NaN abort — collect row indices of non-numeric coordinates, publish the FeatureCollection of valid rows, set `meta.warning` with skipped count + first 5 indices; publish an empty collection + warning when all rows are invalid. Verify with a new vitest case in `tests/` feeding 2 numeric + 1 units-row coordinates and asserting 2 features and the warning text.
- [x] 1.3 In `src/classes/DcNode.ts` + all `src/classes/*.ts` msgOff wrappers + `src/components/WorkFlow.vue` (onEdgeRemoved): make signal bookkeeping PER PORT so the same source can feed both geocreate ports (listenSignal books one entry per (signal, port); unlistenSignal drops a single port's entry while other ports of the signal remain listening; `msgOff(signal, port)` port-scoped, `msgOff(signal)` stays a full detach). Fix revealed by `tmp/flow-geo-fail.json`: one signal entry per NAME left geocreate at 1 signal even with both edges wired. Verify: `tests/signalDetach.test.ts` new cases (two ports share one source signal; scoped msgOff keeps B listening; no-port msgOff full-detach) + `tests/geoNodes.test.ts` same-source publish still green.
- [x] 1.5 In `src/services/mapColumns.ts` + `src/classes/PointMap.ts` + `tests/pointmapColumns.test.ts`: point map auto-centre — pure `featureBounds` helper (deep-flattens Point/Polygon/Multi geometry into a lat/lon bounding box, skips non-finite pairs) and `updated()` fits the rendered set's bounds once per new collection (src:count signature; re-renders keep the user's view; maxZoom 14 for single points). Owner request: the map defaulted to Karlsruhe (PointMap ensureMap center [49.0, 8.4]) while POIs can be anywhere. Verify: pointmapColumns 15/15 (featureBounds cases incl. single-ring polygon + non-finite skip; stub-map fit-once/re-render-keep/new-collection-re-fit).
- [x] 1.4 In `src/classes/GeoCreate.ts`: the rebuild's setOpt no longer guesses `colsCoords[0]` when the stored current is empty/unknown - selections stay empty, and the unconfigured guard publishes `meta.warning` "coordinate columns not configured" instead of silently mapping the first (id-like) column as coordinates. Verify: `tests/geoNodes.test.ts` "unconfigured selects never guess column 0" (empty current after rebuild, nothing published, warning text).
- [x] 1.2 In `tests/`: add the all-invalid case (empty collection + warning) and the unfed-port case: with only one geocreate input carrying data, getState shows the "port B (coordinates) missing; same source to both ports is fine" warning. Verify with `npx vitest run <newtest>.test.ts` in datencafe.

## 2. configureNode feedback (`src/services/designOps.ts`)

- [x] 2.1 In `src/services/designOps.ts` (`configureNode`, ~line 213): before the generic invalid-ids error, emit the unfed-select message ("select <ids> has no choices yet — connect its data input first, then getState") when ALL failing currents target options with empty value lists. Verify via the existing designOps test file (`tests/designOps.test.ts` or its successor): mock sink returning `ok:false` and assert the message.
- [x] 2.2 Update the designOps test suite for the new message. Verify with `npx vitest run tests/designOps.test.ts` (or path per repo layout).
- [x] 2.3 In `src/components/WorkFlow.vue` (connectNode sink) + `src/services/agentTools.ts`: when the wired target is geocreate and its coordinates input (port B) is still unattached, attach a `tip` to the connectNode tool result ("port B (coordinates) missing — connecting the same source to both ports is fine"); no change to the `designOps.connectNode` signature (the tip is derived from getState in the agentTools layer). Verify in the agentTools test: first geocreate connect result contains the tip, second (both ports fed) does not.

## 3. Catalog text (`src/assets/nodes/nodeTypes.json`)

- [x] 3.1 In `src/assets/nodes/nodeTypes.json`: rewrite geocreate `en.info`/`de.info` to the two-port contract (A properties -> feature properties; B coordinates -> lat/lon selects; positional pairing; selects empty until B feeds), within the 240-char `boundCatalogInfo` bound. Verify: node build passes AND the rendered digest (`boundCatalogInfo`) is not truncated mid-sentence — manual sanity + existing catalog test `tests/nodesel.test.ts` still green. (en 230 / de 237 chars; nodesel + agentTools green)
- [x] 3.2 In `src/services/designOps.ts` + `src/services/agent.ts` + `src/assets/agent/prompts.{en,de}.json`: fix the catalog-anchor port rendering — the anchor joined raw `{id,kind}` objects with "/" and showed `inputs: [object Object]/[object Object]`; new pure helper `catalogLine` renders `inputs: A:dataframe, B:dataframe -> out:featureset`, anchor text gains the dataframe/featureset legend; update `tests/designOps.test.ts` (catalogLine cases) and `tests/agentLoop.test.ts` (anchor assertion + object-shaped mock). Verify with `npx vitest run tests/designOps.test.ts tests/agentLoop.test.ts` and the full suite.

## 4. Curated recipe (`src/assets/agent/recipes.de.json`, `src/assets/agent/recipes.en.json`)

- [x] 4.1 Add the "points from table" recipe to BOTH locale files: preview source first (units-row trap; determine which column is latitude — POI file: X = Breitengrad), connectNode source -> geocreate twice (A and B), getState then configureNode {lat, lon, crs}, connectNode geocreate -> pointmap, verify getPreview/getState. Verify by loading the JSON (parse check) and asserting `list_recipes` returns the new recipe id in both locales via `tests/agentRecipes.test.ts` additions.
- [x] 4.2 Extend `tests/agentRecipes.test.ts`: recipe present in de/en with identical step counts, and step text contains the connect-both-ports instruction. Verify with `npx vitest run tests/agentRecipes.test.ts`.

## 5. Integration check

- [x] 5.0 Headless POI e2e (throwaway test, ran once and deleted, not committed): real regiomove xlsx -> LoadExcel-style coercion -> GeoCreate with the fixed flow config from `tmp/flow-geo-fail.json` (same source on A+B, lat=X lon=Y): 9446 features published (9447 data rows minus the units row), NAME in properties, coordinates in the Rastatt range, storagetype featureset, warning "skipped 1". The fixed design JSON was written to /tmp/opencode/flow-geo-fixed.json (the user's `tmp/` is not agent-writable).

- [x] 5.1 Run the full datencafe suite `npx vitest run`; confirm no regressions beyond the known pre-existing unhandled rejection (`flowxRepro`, BarPlot DOM id) documented in `vitest.config.ts` history.
## 6. Empty rows of real sheets (owner follow-up, 2026-12-16)

- [x] 6.1 In `src/classes/GeoCreate.ts`: treat null/empty coordinate cells as skipped (like non-numeric) so `Number(null) === 0` no longer publishes (0,0) "Null Island" points — 9,351 of the POI export's 9,447 rows are fully empty. Verify: `tests/geoNodes.test.ts` "null/empty coordinate cells are skipped".
- [x] 6.2 In `src/classes/LoadExcel.ts`: count fully-empty rows after coercion; report the share via `meta.warning` ("N of M rows (P%) are empty — consider dropping them (dropEmpty=1)"); `dropEmpty` 0/1 option (appended last for positional-compat) drops exactly those rows on explicit configuration; refuse-and-warn when cleaning empties the sheet; clear stale warnings on clean loads. Verify: `tests/loadExcelEmptyRows.test.ts` (report default-keep, drop on toggle, clean-sheet no stale warning).
- [x] 6.3 In `src/assets/agent/recipes.{en,de}.json`: recipe asks before cleaning — after preview, if the load node reports empty rows, ASK the user; on an explicit yes configureNode {dropEmpty: 1}. Verify: recipe parity test step count en==de and content markers.
- [x] 6.4 Spec deltas: `specs/dataset-io/spec.md` added ("Empty-row report and cleanup"), geo-nodes + agent-assistant scenarios extended. Verify: `openspec validate --strict`.

## 7. Print protocol full text (owner follow-up, 2026-12-16)

- [x] 7.1 In `src/components/WorkFlow.vue` (htmlDocs) + `src/services/designOps.ts` + `src/services/UserStore.ts`: the PDF's agent section printed ONLY the user queries (one <li> per agentTasks entry) and dropped the assistant replies; new pure helper `agentProtocolHtml` renders full Du/Assistenz pairs (newline -> <br>, localized headings from catsAndTags), `addAgentReply` bound raised 800 -> 4000 so weekly-report summaries fit. Verify: `tests/designOps.test.ts` agentProtocolHtml cases + `tests/agentTasks.test.ts` reply-cap/pairing cases.
- [x] 7.2 Spec delta `specs/app-shell/spec.md` ("Printable story carries the full agent protocol"). Verify: `openspec validate --strict`.

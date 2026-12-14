# Tasks

## 1. Type metadata in the catalog

- [x] 1.1 `nodeTypes.json`: add optional `out` (`"dataframe"` default, `"featureset"` for `loadgeo`) and optional `in` port-kind maps (`pointmap {A: featureset}`, `gpMerge {A: featureset, B: dataframe}`, `geoCreate {A: dataframe, B: dataframe}`, `gpCopy {A: featureset}`); type the convention in the entry docs.
- [x] 1.2 WorkFlow: build `NodeConfig.outputKind` and `inputs[].kind` from the catalog at all node-creation sites (create, import restore ×2, agent/journal node creation); extend `getCatalog` INPUT_PORTS with the kinds so the agent digest sees them.
- [x] 1.3 Unit test: kind metadata maps through to the canvas node configs for a gpMerge placement (both kinds + outputKind featureset) and a plain dataframe node (default, no regressions).

## 2. Shared CRS helpers

- [x] 2.1 Extract `src/services/geoCrs.ts` from `LoadGeo`: the EPSG:25832→WGS84 map (proj4), plus `EPSG:3857`; `toWGS84(x, y, crs)` helper returning lon/lat; `LoadGeo` refactored to use it (no behavior change).
- [x] 2.2 Unit tests: identity for 4326, 25832 sample coordinate matches LoadGeo's historical output, out-of-range CRS falls back to identity with a warning.

## 3. geoCreate

- [x] 3.1 `src/classes/GeoCreate.ts`: ports A (properties) + B (coordinates), JoinData-style per-port signals; `pop: "mixed"` config with lat/lon selects keyed by port-B columns (defaults: `lat`/`lon` names, else first columns) and CRS select (default 4326); defers until both ports attach; rebuilds options on schema change (`specsChanged`); publishes a Point FeatureCollection (properties row → `properties`, coordinate row → geometry in WGS84) with `meta.storagetype = featureset`, `meta.crs = "EPSG:4326"`; row-count mismatch truncates to the shorter side with a captured meta warning; non-numeric coordinate cells → captured warning, no output.
- [x] 3.2 NodeFactory case + nodeTypes entry (group `processing`, thumb `GeoTransform.png`, de/en labels, `out: "featureset"`, `in` kinds) + agent catalog port declarations.
- [x] 3.3 Unit test: frame with 3 rows + coordinates (4326 and 25832 cases) → FC geometry order/properties; mismatched row counts truncate; non-numeric lat yields the warning and no publish.

## 4. gpCopy

- [x] 4.1 `src/classes/GpCopy.ts`: single featureset input, configless; produces the properties DataFrame (union of keys in first-seen order, `null` for missing) + numeric `feature` index column (collision-suffixed); `meta.storagetype = dataframe`.
- [x] 4.2 NodeFactory case + nodeTypes entry (thumb `Geocoding.png`, `out: dataframe`, `in {A: featureset}`) + catalog ports.
- [x] 4.3 Unit test: 2 features with differing property keys → 2 rows, key union, `feature` column `0,1`; missing keys → null cells.

## 5. gpMerge

- [x] 5.1 `src/classes/GpMerge.ts`: port A featureset (raw object), port B dataframe; `pop: "mixed"` with the mode select (`merge` default / `overwrite`); structural guards in `updated()` (A must be a FeatureCollection object, B must construct a DataFrame — otherwise captured warning + no output, defence in depth for hand-written docs); merge keeps colliding property names, overwrite replaces the properties object; truncation to the shorter count with a meta warning; publishes the FC with `meta.storagetype = featureset`.
- [x] 5.2 NodeFactory case + nodeTypes entry (thumb `MergeData.png`, de/en labels, `out: "featureset"`, `in` kinds) + catalog ports.
- [x] 5.3 Unit tests: merge adds non-colliding columns and keeps colliding originals; overwrite replaces; runtime guards reject FC/FC and DF/DF wiring data; truncation warning.

## 6. Canvas wiring and connect refusal

- [x] 6.1 Verify refusals end-to-end through `wireEdge`: df-producer → gpMerge featureset port refused (kind-mismatch reason surfaced), FC-producer → gpMerge dataframe port refused, loadgeo → gpMerge A accepted; drag/agent/journal paths all route through the same check.
- [x] 6.2 Design-doc round trip: gpMerge/gpCopy/geoCreate configs survive export→import (config `current`s, sigs), ports render with kinds on canvas restore.
- [x] 6.3 Agent compatibility: `agentTools` designOps y接管 the new classnames (validatePort digest via getCatalog; no new tool needed — addNode/configureNode/connector jets cover them); node picker shows the three nodes in processing with de/en labels.

## 7. Docs and verification

- [x] 7.1 `docs/design-json.md`: catalog metadata convention (`out`/`in` fields) + gpMerge type guards note; point-map displayable note in the geo section if present.
- [x] 7.2 `npm run typecheck && npm test` green; build emits; manual session: build a loadcsv → geoCreate → pointmap chain and a loadgeo → gpCopy → gpMerge round trip on the dev server.

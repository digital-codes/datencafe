# Proposal

## Why

The pipeline has two fundamental data types — `DATAFRAME` and `FEATURESET`
(GeoJSON FeatureCollection) — but nothing in the editor declares or checks
what an edge carries: every producer looks like every other, and a
FeatureCollection wired into a DataFrame node breaks at compute time. At the
same time there is no way to *construct* a FeatureCollection from tabular
data or to run tabular processing over map properties: loadgeo is the only
producer, pointmap the only consumer, and the gap between "table with
coordinates" and "features on a map" must be bridged by hand-crafted file
round-trips.

## What Changes

- **Edge typing stays visible to nodes** — producers declare their output
  type and consumers declare their input kinds; incompatible wires are
  refused at connect time (the dataPipes `kind`/`outputKind` check becomes
  active), and mixed-type nodes re-verify structurally at compute time.
- **New node `geoCreate`** — two DataFrame inputs (properties, point
  coordinates) + CRS configuration: builds a GeoJSON FeatureCollection of
  point features (properties from the property frame, geometry from the
  coordinate frame, same row order); non-WGS84 CRS inputs are transformed
  to WGS84 (proj4, reusing the LoadGeo EPSG map); output carries
  `storagetype: FEATURESET` and renders on the point map.
- **New node `gpCopy`** — FeatureCollection input: extracts the feature
  properties as a DataFrame in feature order with an additional numeric
  `feature` index column (0-based feature index) for round-trip safe
  re-association; output `storagetype: DATAFRAME`.
- **New node `gpMerge`** — FeatureCollection input on one port and a
  DataFrame input on the other; configuration selects whether the DataFrame
  columns are *merged* into the existing feature properties
  (same feature order, colliding names keep the original) or *overwrite*
  the properties entirely; output FeatureCollection. Wiring **both inputs
  as feature collections or both as dataframes is refused at connect time**
  (port kinds) and rejected at compute time (structural guard).
- All three nodes are created with the standard class mechanics
  (`src/classes/`, NodeFactory case, `nodeTypes.json` entry, unbundled i18n
  labels in the nodeTypes locale blocks) and appear in the node picker and
  the agent tool catalog.

Out of scope: polygon/linestring geometries (point features only for
geoCreate), property type coercion beyond dflib ctypes, choropleth/GeoMap
rendering (unimplemented nodeTypes entries stay as they are), and re-typing
*existing* legacy nodes' ports beyond declaring their default output kind.

## Capabilities

### New Capabilities
- `geo-nodes`: the dataframe↔FeatureCollection bridge nodes — `geoCreate`,
  `gpCopy`, `gpMerge` — their input/output data contracts, CRS handling,
  property merge semantics, and point-map viewability.

### Modified Capabilities
- `node-graph-editor`: connect validation becomes **type-aware** — producer
  nodes declare an output kind (`dataframe` / `featureset` from the node
  catalog metadata), typed consumers declare port kinds, and a
  kind-mismatch (including both-sides-equal on an explicitly mixed node)
  refuses the connection with a comprehensible reason.

## Impact

- Three new classes `src/classes/GeoCreate.ts`, `GpCopy.ts`, `GpMerge.ts`
  (JoinData/AddPorts two-port pattern; gpMerge's FeatureCollection leg
  consumed as raw object with a structural guard — no existing mixed-node
  template exists).
- `src/services/NodeFactory.ts` cases; `src/assets/nodes/nodeTypes.json`
  entries (+ per-node `out`/port-kind metadata new convention); thumbs from
  existing `public/img/widgets/` (`GeoTransform.png`, `Geocoding.png`,
  `MergeData.png`).
- `WorkFlow.vue` `createFlowNode`, import restore and `getCursor` node
  config paths: `inputs` gain `kind`, producer nodes gain `outputKind`
  (from the nodeTypes catalog; default `dataframe`).
- Shared EPSG mapping extracted from `LoadGeo.ts` (proj4 already a
  dependency) for reuse by `geoCreate`.
- No design-document format change; specs/config restore via the existing
  0.8 mechanics; no change to the remaining pipeline classes beyond the
  catalog metadata.

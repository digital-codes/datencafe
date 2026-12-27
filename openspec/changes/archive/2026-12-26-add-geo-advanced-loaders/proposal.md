# Proposal: add-geo-advanced-loaders

## Why

Two important geo sources are invisible to the app today: zipped
shapefile archives (69 corpus rows carry mimetype `shapezip` — the
search surfaces them but the picker marks them uncheckable, so they can
never be loaded) and WFS services (the ka-tp corpus stores GetFeature
export urls whose `outputFormat=json` variants the crawler already
proved writable). Both belong to the geo teaching path as advanced
(expert-mode) loader nodes.

## What Changes

- **NEW advanced node `loadshapezip`**: URL/upload of a zipped shapefile
  archive (.zip with .shp/.shx/.dbf, optional .prj/.cpg) — parsed
  in-house (jszip for the zip, in-house binary readers for .shp
  geometry and .dbf attributes, .prj → CRS) into a GeoJSON
  FeatureCollection on the same featureset port LoadGeo uses. Expert
  mode (not in the default node drawer).
- **NEW advanced node `loadwfs`**: takes a WFS base/GetCapabilities
  URL, fetches the layer list (FeatureTypeNames) for a Layer select,
  then fetches that layer as GeoJSON (GetFeature with
  `outputFormat=json`, bounded feature count) into the featureset port.
  Expert mode.
- **Structured vocabulary**: the shared structured-format constant
  extends with `shapezip` (the dataset-search spec anticipates this:
  "future loaders like WFS join it") — the standalone picker now offers
  shapezip rows (checkable → LoadShapeZip) and rows whose url carries
  `service=wfs` (→ LoadWfs); the DB-scope structured narrowing and the
  structured chip follow the same constant.
- **Toolbar search shows structured datasets only**: the standalone
  search keeps only packages with at least one loadable resource
  (structured mimetypes mixed by the shared constant, `shapezip`
  included, plus `service=wfs` urls) — groups that could never be
  loaded on the geo/data path are not offered.
- LoadGeo, LoadText and all other loaders unchanged.

Out of scope: geopackage (.gpkg parsing needs SQLite — not loadable,
stays unstructured), generating shapefiles (read-only), WFS writing/
transactions, CRS reprojection beyond what .prj/layer metadata exposes
(features stay in their source CRS like LoadGeo today), the agent
tool/catalog texts change only as far as the node catalog requires.

## Capabilities

- New Capabilities:
  - none
- Modified Capabilities:
  - `geo-nodes` — ADDED requirements for the two advanced geo source
    loaders (LoadShapeZip archives, LoadWfs service node).

## Impact

- `src/classes/` NEW `LoadShapeZip.ts` + `LoadWfs.ts` (featureset update
  contract mirroring LoadGeo), `src/services/shapefile.ts` (in-house
  zip/shp/dbf/prj readers) + `src/services/wfs.ts` (capabilities/feature
  fetches; TestFetch chain with the php-proxy fallback).
- Node registration: `src/assets/nodes/nodeTypes.json` (2 entries,
  expert/advanced), factory cases, port map rows, icon assets, locales
  (function/info catalog texts en+de within the digest bounds).
- `src/services/searchFilters.ts` STRUCTURED_FORMATS + `shapezip`
  (single shared constant — picker typing, structured chip, DB narrowing
  follow automatically); `standaloneSearch.loaderClassFor` gains
  shapezip → `loadshapezip` and `service=wfs` → `loadwfs`.
- Tests: in-house shapefile reader unit tests (point/polyline/polygon
  fixtures), WFS capabilities/feature mocks, picker mapping pins,
  loader-registry tests; CDP smoke for both nodes.
- Constants via `tools/constants/sharedConstants.json` ->
  `npm run constants:gen` (feature caps, timeouts).

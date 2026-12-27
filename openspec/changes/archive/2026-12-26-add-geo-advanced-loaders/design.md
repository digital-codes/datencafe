# Design: add-geo-advanced-loaders

## Context

LoadGeo (geo-nodes spec) is the reference geo source node: url/upload
configure, FeatureCollection validation with standard error handling,
featureset port, publish-on-configure. The corpus already carries
`shapezip` mimetype rows (69) and WFS `service=wfs&outputFormat=json`
urls (the crawler geofix rewrote 77 of them to FeatureCollection-
serving links). jszip is already a runtime dependency (xlsxReader), so
zip extraction costs no new dependency. The two new loaders are
advanced/expert-mode like LoadText and dfmath (expert module toggle).

## Goals / Non-Goals

- Goals: loadable shapefile archives + WFS layers on the geo path; the
  picker/structured fuse extended with `shapezip`/wfs-aware typing.
- Non-Goals: geopackage, writing shapefiles, WFS-T, CRS reprojection,
  rasters, stored WFS queries (cache layering).

## Decisions

1. **In-house shapefile reader (`src/services/shapefile.ts`)** — extract
   the archive with jszip, then binary-parse: .shx records (8-byte
   headers, 100-byte fixed header) for the geometry index; .shp shapes
   (codes 1 point, 3/8 polyline/multipoint family, 5/15 polygons, with
   Z/M tolerated by skipping their trailing doubles); .dbf attributes
   (dBASE III/V: field descriptor table, per-record deletion flag,
   trimmed string/number/date fields); .prj kept as the published
   `crs` string when present. Multi-file archives (multiple .shp
   members) load the FIRST .shp and ignore others with a warning.
   Alternatives rejected: shpjs (new dependency; the house rule prefers
   in-house readers like xlsxReader).
2. **LoadWfs client (`src/services/wfs.ts`)** — GetCapabilities with
   `service=WFS&request=GetCapabilities&version=2.0.0` (retry with
   1.1.0/1.0.0 on "invalid version"/XML failures), namespaces
   `wfs:FeatureTypeList/wfs:FeatureType` (Name + Title children);
   GetFeature as `service=WFS&request=GetFeature&version=<probed>&
   typeNames=<layer>&outputFormat=json&count=cap` (csw-style bbox
   untouched). Some deployments answer keyCase CNN — a returned
   html/403 (WAF, e.g. daten-bw tier) surfaces as the captured warning.
   fetch rides TestFetch (json type, proxy fallback chain identical to
   agentTools fetchJson).
3. **Feature cap + timeouts** — reuse the LoadGeo feature bounds
   (`DATASET_LOADGEO_FEATURE_MAX` constant, already named); WFS
   GetFeature timeout named `GEO_WFS_FETCH_TIMEOUT` (60s), capabilities
   20s — via sharedConstants geogroup extension.
4. **Expert mode** — both nodeTypes entries carry the same expert flag
   treatment as LoadText (drawer hidden unless expert mode), icon assets
   `src/assets/widgets/` (pencil-simple style additions accepted; a
   simple distinct glyph suffices for v1), catalog entries with
   function/info texts (en/de) within the 600/300 digest bounds.
5. **Structured-constant extension** — `STRUCTURED_FORMATS` gains
   `shapezip` (single shared source: searchFilters.ts); effects: DB
   narrowing + structured chip include shapezip rows, standalone picker
   typing maps `mime includes shape(zip)` → `loadshapezip`, and urls
   containing `service=wfs` map `loadwfs` (ahead of the mimetype match,
   since WFS corpus rows carry geojson mimetype). LoadText `.txt`
   stays unstructured per spec. The dataset-search spec scenarios
   already define the extension contract — no delta needed there.
6. **Wrap around LoadGeo's validation** — both nodes build a
   FeatureCollection then delegate to the SAME validation + publish
   path LoadGeo uses (extracted helper where needed), so spec reuses
   ("refuses non-FeatureCollection inputs" stays true by construction).

## Risks / Trade-offs

- [Shapefile format corners (curve geometries, multipart edge flags)]
  → v1 supports the common kinds with honest warnings on unknown shape
  codes (logged, captured); fixtures from the real corpus cover
  regression.
- [WFS deploy outputFormat variance] → capabilities probe + bounded
  attempts across version spellings; failures are captured warnings
  (honest, spec-pinned), plus the picker load path still offers the
  corpus's pre-rewritten json GetFeature links via loadgeo.
- [Large dbf attribute blobs] → .dbf read is sequential, memory-OK for
  urban datasets; row cap mirrors the feature cap.

## Migration Plan

Additive nodes/constant extension; no data migration. Deploy = frontend
rebuild only (no php changes). Rollback = previous bundle (nodes
unknown-class-guarded on import like all factories).

## Open Questions

None — owner decisions recorded in the proposal Q&A (shapezip only;
capabilities + layer select).

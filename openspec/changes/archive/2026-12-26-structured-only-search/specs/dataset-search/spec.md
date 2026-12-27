# Spec Delta

## REMOVED Requirements

### Requirement: Structured-data scope chip
**Reason**: searching is structured-only everywhere (owner decision:
the app never surfaces files it cannot process) — the opt-in chip, its
store field and the client-side mimetype narrowing with the
`structuredDropped` echo are obsolete. Replaced by the ADDED
structured-only searching contract.

## ADDED Requirements

### Requirement: Structured-only searching

Corpus and live searches SHALL surface only loadable rows from the
shared structured-kinds constant (excludes `.txt` per owner decision).
The backend SHALL hard-restrict DB results to kind-matching rows (or
wfs/ArcGIS url markers); the client narrowing + echo are removed. The
GovData live scope applies the same OR-union unconditionally; Genesis
passes as before. No UI toggle exists.

#### Scenario: Server-side structured filter
- **WHEN** a corpus search runs (anonymous, authorized, agent-driven
  alike)
- **THEN** rows with pdf/html/empty mimetypes and no geo url markers
  never appear in the results, regardless of any client flags

#### Scenario: Kind set evolves with the loader family
- **WHEN** a new geo loader joins (e.g. wfs)
- **THEN** the shared kind constant extends (shapezip, wfs carried) and
  both the server filter and the picker mapping accept the stored
  mimetype

#### Scenario: Live scope narrows unconditionally
- **WHEN** the GovData (live) scope runs with a query
- **THEN** the request's fq carries the OR-union of the loader-backed
  format facets without any chip being set

#### Scenario: No structured echo remains
- **WHEN** a query matches rows that are all non-loadable
- **THEN** the empty result flows through the honest empty-state paths
  (no `structuredDropped` echo, no narrowing hint)

### Requirement: One-time geo mimetype migration

A one-time CLI migration (pgMimetypesFromUrl pattern) SHALL stamp the
geo kinds onto stored rows: `wfs` for service-only WFS urls, `geojson`
for ArcGIS FeatureServer/MapServer `N/query` rows — only where the
stored mimetype is empty or non-loadable; rewritten GetFeature export
links that already carry `geojson` stay untouched (they load via
LoadGeo). The run reports per-kind update counts and is idempotent.

#### Scenario: Service WFS urls gain the wfs kind
- **WHEN** the migration runs on a corpus containing a capabilities
  service url (no embedded layer/GetFeature marker)
- **THEN** the row's mimetype becomes `wfs` and the row becomes
  searchable/loadable via LoadWfs

#### Scenario: ArcGIS query rows gain geojson
- **WHEN** the migration meets a FeatureServer/MapServer
  `N/query?...f=geojson` url with a non-loadable mimetype
- **THEN** the mimetype becomes `geojson` (the endpoint answers
  FeatureCollections; LoadGeo ingests)

#### Scenario: Idempotent re-run
- **WHEN** the migration runs twice
- **THEN** the second run updates nothing (rows already carry the geo
  kinds) and reports zero changes

### Requirement: Crawler geo mimetype inference

The corpus crawler SHALL apply the same inference at harvest time:
service-only WFS urls carry mimetype `wfs`, ArcGIS FeatureServer/
MapServer query urls carry `geojson` — so newly crawled rows are
searchable without a migration; already-geojson GetFeature rewrite rows
(geofix) stay `geojson`.

#### Scenario: Crawled WFS capability rows typed
- **WHEN** a crawl meets a new service-only WFS url
- **THEN** the mapped row carries mimetype `wfs` before the sync engine
  classifies it

#### Scenario: Crawled ArcGIS query rows typed
- **WHEN** a crawl meets a FeatureServer/MapServer query url with no
  declared format
- **THEN** the mapped row carries mimetype `geojson`

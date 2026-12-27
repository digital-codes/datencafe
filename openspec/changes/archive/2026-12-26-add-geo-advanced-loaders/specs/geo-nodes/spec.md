# Spec Delta

## ADDED Requirements

### Requirement: LoadShapeZip archives

An advanced loader node `loadshapezip` SHALL load a zipped ESRI
shapefile archive from URL or upload (.zip with .shp/.shx/.dbf;
.prj/.cpg optional) and publish a GeoJSON FeatureCollection on the
featureset port. Parsing SHALL be in-house (no new runtime
dependency), supporting point, polyline and polygon kinds. The node is
expert-mode and follows the LoadGeo config contract (publish on
configure, reload on re-publish).

#### Scenario: Point archive publishes features
- **WHEN** a .zip with point .shp/.shx/.dbf (attributes joined) is
  loaded from URL
- **THEN** the node publishes a FeatureCollection whose features carry
  Point geometry and one properties entry per .dbf record, and the
  featureset port updates the pipeline like a LoadGeo publish

#### Scenario: Polygon archive publishes features
- **WHEN** a .zip with polygon .shp/.shx/.dbf is loaded
- **THEN** the node publishes Polygon/MultiPolygon features in source
  coordinates with their attributes

#### Scenario: Broken or incomplete archive answers honestly
- **WHEN** the archive lacks .shp/.shx, or the .shp parse fails
- **THEN** the node keeps empty state, shows the captured warning
  naming the missing/broken member, and does not publish a partial
  FeatureCollection

#### Scenario: Properties join per dbf record
- **WHEN** the archive's .dbf carries N attribute records for N
  geometries
- **THEN** every published feature's properties carry that record's
  fields (trimmed values), joined by record order

### Requirement: LoadWfs service node

An advanced loader node `loadwfs` SHALL load WFS service data: from a
WFS base/GetCapabilities url it fetches GetCapabilities
(version-tolerant), offers one selectable entry per FeatureTypeList
layer, and fetches the configured layer via GetFeature
`outputFormat=json` into the featureset port, bounded by the geo
feature cap. Failures answer captured warnings naming the failing
stage; fetches ride the existing cross-origin chain with the
php-proxy fallback. The node is expert-mode.

#### Scenario: Capabilities list the layers
- **WHEN** a WFS base url is configured (e.g. the karlsruhe geoportal
  service)
- **THEN** the layer select fills from FeatureTypeList (name + human
  title), the first layer preselected and a layer re-selection
  re-fetches that layer

#### Scenario: Layer data arrives as GeoJSON
- **WHEN** a layer is configured/confirmed
- **THEN** the node publishes the GetFeature response as a
  FeatureCollection on the featureset port (features bounded like
  LoadGeo; a truncated fetch answers the bounded set with
  the warning naming the bound)

#### Scenario: Unreachable service answers honestly
- **WHEN** GetCapabilities fails (404/offline/no XML) or the layer
  GetFeature fails
- **THEN** the node answers with the captured warning naming the stage
  (capability vs feature fetch) and keeps the previous featureset

# geo-nodes Specification

## Purpose

Defines the dataframe ↔ FeatureCollection bridge nodes of the pipeline:
geoCreate (properties + coordinates → point features), gpCopy (feature
properties → dataframe with a feature index) and gpMerge (properties back
onto features), including their input type guards and point-map
viewability — the edge type itself is determined by the source node's
declared output kind (see node-graph-editor).

## Requirements

### Requirement: geoCreate builds a point FeatureCollection
The `geoCreate` node SHALL take a properties DataFrame, a coordinate
DataFrame and a CRS configuration, and SHALL produce a GeoJSON
FeatureCollection of point features in input row order: properties from the
properties row, geometry from the coordinate row, coordinates read in the
configured CRS and stored as WGS84. Rows with non-numeric coordinates SHALL
be skipped with a published warning, not suppress the output. Output
publishes as `storagetype: featureset` and renders on a point map node.

#### Scenario: Build with matching row counts
- **WHEN** both inputs have the same row count and the coordinate column
  selects are configured
- **THEN** the output FeatureCollection contains one point feature per row
  in row order, with the configured CRS transformed to WGS84

#### Scenario: Config selects coordinate columns and CRS
- **WHEN** the node is configured
- **THEN** the configuration offers the coordinate frame's columns for
  latitude/longitude and a CRS choice (including the LoadGeo EPSG:25832
  mapping), defaulting to WGS84

#### Scenario: Point map display
- **WHEN** the output is wired to a point map node
- **THEN** the features render as points on the map

#### Scenario: Some coordinate rows are non-numeric
- **WHEN** the coordinate frame contains rows whose selected columns do not
  hold numeric values (e.g. a units row carrying "Breitengrad"/"Längengrad")
- **THEN** the node publishes the features of the numeric rows and records a
  warning naming the skipped row indices/count

#### Scenario: Same source on both ports
- **WHEN** one source node feeds both the properties input (port A) and the
  coordinates input (port B) of geocreate (single-table datasets, e.g. the
  RegioMovePort POI Excel)
- **THEN** both ports are booked per port (signal bookkeeping is per
  (signal, port), not per signal name) and the node processes with
  configured lat/lon selections

#### Scenario: All coordinate rows are non-numeric
- **WHEN** every row of the coordinate frame is non-numeric
- **THEN** the node publishes an empty FeatureCollection with the warning, so
  downstream nodes terminate observably instead of hanging

#### Scenario: Unconfigured selections never guess a column
- **WHEN** the coordinate selects are unconfigured or empty (e.g. a
  re-imported saved design with empty selections)
- **THEN** the node does not guess the first column as coordinates, nothing
  publishes, and a warning asks to configure lat/lon explicitly

#### Scenario: Unfed coordinates input is signalled
- **WHEN** only one of geocreate's two inputs carries data
- **THEN** the node publishes a warning naming the missing coordinates input
  (port B) and that connecting the same source to both ports is allowed,
  readable via getState

### Requirement: gpCopy extracts properties as a DataFrame
The `gpCopy` node SHALL consume a FeatureCollection and produce a DataFrame
holding each feature's properties as one row in feature order, plus one
additional numeric column `feature` carrying the feature index (0-based),
published with `storagetype: dataframe`.

#### Scenario: Extraction
- **WHEN** a FeatureCollection with point/polygon features and properties
  is wired in
- **THEN** the output DataFrame has one row per feature in feature order,
  one column per property key (union, first-seen key order) and a `feature`
  index column aligned with the feature position

### Requirement: gpMerge combines properties with the dataframe
The `gpMerge` node SHALL take a FeatureCollection on one input and a
properties DataFrame on the other and SHALL produce a FeatureCollection,
publishing it with `storagetype: featureset`.

#### Scenario: Merge mode
- **WHEN** configured as `merge` and the DataFrame rows align with the
  feature order
- **THEN** each feature keeps its original properties plus the DataFrame
  columns; colliding names keep the feature's original value

#### Scenario: Overwrite mode
- **WHEN** configured as `overwrite`
- **THEN** each feature's properties are replaced by the corresponding
  DataFrame row

#### Scenario: Publishing
- **WHEN** the merge runs
- **THEN** the output can feed a point map and further geo nodes

### Requirement: gpMerge input type guards
The `gpMerge` node SHALL require exactly one featureset input and one
dataframe input — declaratively on the canvas (port kinds) and
structurally at compute time. Connecting two feature collections or two
dataframes SHALL be refused at connect time and rejected at compute time
without publishing an output.

#### Scenario: Wrong wire combination refused
- **WHEN** a second feature collection or a second dataframe is wired to
  the other port
- **THEN** the connection is refused with the kind-mismatch reason

#### Scenario: Contradicting compute data rejected
- **WHEN** the runtime types on the ports contradict the declaration
  (e.g. a hand-written design document wired it wrongly)
- **THEN** the update is rejected with a captured warning and no output is
  published

### Requirement: Colour column drives polygon colouring
The point map SHALL let the user select one property column of the loaded
FeatureCollection as the colour source for polygon rendering. The chroma
colour scale domain SHALL derive from that column's values (numeric range
min→max, non-numeric: sorted distinct categories) instead of the feature
index; features without a usable value in that column SHALL render in a
neutral colour. Without a colour selection the index-based colouring stays
as the default.

#### Scenario: Numeric colour column
- **WHEN** a numeric column (e.g. population) is selected as the colour
  column and the collection renders
- **THEN** polygon fill/stroke colours sample the red→blue chroma scale at
  the feature's value position between the column's minimum and maximum

#### Scenario: Categorical colour column
- **WHEN** the selected colour column contains strings
- **THEN** the scale maps each distinct value to a colour of the same scale
  and equal-valued polygons share the colour

#### Scenario: Missing or non-convertible value
- **WHEN** a feature's colour-column value is absent or (numeric mode)
  non-convertible
- **THEN** that feature renders in a neutral grey and the rest of the map
  still colours correctly

#### Scenario: Default keeps parity
- **WHEN** no colour column is selected
- **THEN** the rendering matches the previous index-based behaviour

### Requirement: Configurable click-popup text
The point map SHALL let the user select up to three property columns whose
values form the click-popup text for points and polygons, rendered as
label: value lines or equivalent readable text. The legacy lookups
(`popupContent` / `NAME` for points, `name` for polygons) SHALL remain the
fallback when no columns are selected.

#### Scenario: Three columns selected
- **WHEN** three property columns are configured and a point or polygon is
  clicked
- **THEN** the popup shows each selected column's value of that feature

#### Scenario: Polygon popup shows the colour value
- **WHEN** a colour column is configured and a polygon is clicked
- **THEN** the popup shows the selected text columns' values followed by
  the value of the colour column

#### Scenario: Fallback parity
- **WHEN** no popup columns are selected
- **THEN** point popups behave as before (`popupContent` ? `NAME` ?
  "Marker") and polygon popups show `name`

### Requirement: Point map configuration round trip
The colour and popup selections SHALL live in the node configuration, be
editable in the node's config popover with value lists taken from the
loaded FeatureCollection's property keys, survive design-document
export/import (0.8 config mechanics), and re-apply when a differently-keyed
collection is loaded (selects rebuild, still-valid selections are kept).

#### Scenario: Round trip
- **WHEN** a configured point map is exported and re-imported
- **THEN** the colour and popup columns are restored and the map renders
  with them

#### Scenario: Schema change
- **WHEN** a new FeatureCollection with different property keys is wired in
- **THEN** the config popover's select lists rebuild from the new keys,
  previously selected columns that still exist stay selected, and the map
  re-renders with the new collection

### Requirement: Point map centres on the rendered features
The point map node SHALL centre its view on the currently rendered
collection by fitting the features' bounding box (which also centres point
clouds) instead of showing a hardcoded default location, and SHALL re-fit
only when the rendered set changes (new source or feature count), keeping
the user's panned/zoomed view across re-renders. Single-point renders SHALL
be zoom-capped so no bulletproof street-level zoom happens.

#### Scenario: Rendered collection drives the view
- **WHEN** a FeatureCollection renders on the map (e.g. POIs far from
  Karlsruhe)
- **THEN** the map view fits the features' bounding box so at least one
  feature is visible without the user panning

#### Scenario: Re-render keeps the user's view
- **WHEN** the same collection re-renders (e.g. after a popup/colour
  column configuration)
- **THEN** the view does NOT re-fit

#### Scenario: New collection re-fits
- **WHEN** a new collection with a different feature count renders
- **THEN** the view re-fits to the new bounding box

### Requirement: LoadGeo refuses non-FeatureCollection inputs
The LoadGeo node SHALL validate its parsed JSON with standard error handling:
a payload that is not a GeoJSON FeatureCollection (missing `type`, a
non-FeatureCollection `type`, or a missing `features` array) SHALL be refused
with a visible alert and a node-level warning, and nothing SHALL be published.
Valid FeatureCollections SHALL load as before (truncation and CRS handling
unchanged).

#### Scenario: Missing type field
- **WHEN** the parsed JSON has no `type` member
- **THEN** the node refuses it visibly (alert + warning) and publishes nothing
  instead of throwing an unhandled TypeError

#### Scenario: Non-FeatureCollection type
- **WHEN** the parsed JSON carries a `type` other than `FeatureCollection`
- **THEN** the node refuses it visibly and publishes nothing

#### Scenario: Valid FeatureCollection unaffected
- **WHEN** a proper FeatureCollection is loaded (URL or upload)
- **THEN** the node publishes it with the existing truncation (1000 features)
  and CRS handling unchanged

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

### Requirement: GeoAppend stacks feature collections

A processing node `geoappend` SHALL combine the FeatureCollections of
its two featureset inputs into one published FeatureCollection on its
output port: A's fields with A's features followed by B's, each
feature keeping its own properties; A's crs metadata rides. The node
publishes only when BOTH inputs carry valid FeatureCollections; guard
rejections answer with honest port-naming diagnostics.

#### Scenario: Two sources stack in order
- **WHEN** two loaders (or any featureset producers) publish into A and
  B and both are valid
- **THEN** the node publishes one FeatureCollection whose features are
  A's followed by B's, each retaining its original properties

#### Scenario: Feature cap truncates with a note
- **WHEN** the combined feature count exceeds the geo feature cap
- **THEN** the published featureset carries the leading capped set and
  the truncation note names the cap

#### Scenario: One-sided input stays stale
- **WHEN** only port A carries a valid FeatureCollection and B has no
  valid data
- **THEN** no output publishes (the DAG tracker keeps the node stale
  until both inputs are valid)

#### Scenario: Wrong port payload answers honestly
- **WHEN** A or B carries a dataframe or another non-FeatureCollection
  payload
- **THEN** the node refuses without publishing and its diagnostic names
  the offending port and the payload kind it found

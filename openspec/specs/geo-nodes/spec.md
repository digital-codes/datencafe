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
The `geoCreate` node SHALL take a DataFrame of properties, a DataFrame of
point coordinates and a CRS configuration, and SHALL produce a
GeoJSON FeatureCollection of point features in input row order: each
feature's `properties` come from the properties row, its geometry from the
coordinate row's columns; coordinates interpreted in the configured CRS are
stored as WGS84. The output is published with
`storagetype: featureset` and SHALL render on a point map node.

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

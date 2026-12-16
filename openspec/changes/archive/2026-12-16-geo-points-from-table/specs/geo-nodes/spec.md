# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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

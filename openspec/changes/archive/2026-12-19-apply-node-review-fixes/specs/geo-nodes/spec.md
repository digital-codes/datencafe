# Spec Delta

## ADDED Requirements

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

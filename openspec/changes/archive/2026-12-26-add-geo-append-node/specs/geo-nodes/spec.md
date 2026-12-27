# Spec Delta

## ADDED Requirements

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

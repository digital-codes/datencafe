# Spec Delta

## ADDED Requirements

### Requirement: Structured-only results in the standalone search

The standalone (toolbar) search SHALL offer only packages that carry at
least one loadable resource: the schema mimetypes of the shared
structured constant (csv, json, geojson, xlsx, shapezip) and WFS
service urls (the `service=wfs` markers of the corpus's GetFeature
export links); packages whose resources would never be loadable on the
data path are not offered, so every listed dataset can flow into
loader nodes or the selection contract.

#### Scenario: Structureless-only packages are dropped
- **WHEN** a matched package's resources carry only non-loadable
  formats (pdf, aspx, empty mimetypes)
- **THEN** that package is not listed, even though the raw search
  result matched the query

#### Scenario: WFS and shapezip packages stay offered
- **WHEN** a matched package's resources include a WFS service url or
  a shapezip-filled csv/json/geojson/xlsx resource
- **THEN** the package is listed and loadable via the geo loader family

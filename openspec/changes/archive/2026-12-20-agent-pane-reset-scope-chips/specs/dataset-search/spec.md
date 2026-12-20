# dataset-search Delta

## ADDED Requirements

### Requirement: Structured-data scope chip

The search filter store SHALL carry a boolean structured-data filter
(default off) whose kind set is one shared constant derived from the
file loaders: csv, json, geojson, xlsx (future loaders like WFS join
it). Plain `.txt` (LoadText) is NOT structured. With the chip active the
next search narrows per scope; toggling back to "alle" removes the
narrowing. The pane reset chip and the design-lifecycle pane reset clear
the state.

#### Scenario: Kind set mirrors the file loaders

- **WHEN** a data loader family ships (today LoadCsv/LoadJson/LoadGeo/
  LoadExcel → csv/json/geojson/xlsx; e.g. WFS later)
- **THEN** the shared constant extends with it; `.txt` (LoadText) stays
  on the "alle" side of the chip

#### Scenario: GovData narrows by loader-backed formats

- **WHEN** the structured chip is active and the scope is GovData (live)
- **THEN** the request's fq carries the OR-union of the csv, json,
  geojson and xlsx authority-URI facets (label → URI mapping as the
  res_format contract today), and everything else (pdf, shp, …) is
  excluded

#### Scenario: DB results narrow by mimetype

- **WHEN** the structured chip is active and the scope is Portal (aus
  Datenbank)
- **THEN** only rows whose mimetype matches one of the kinds
  (case- and spelling-tolerant on the stored format string) are
  returned, and the filter is stated in the answer context the model
  sees

#### Scenario: Genesis stays table-shaped

- **WHEN** the scope is Genesis and the structured chip is active
- **THEN** genesis search results pass unchanged (they are tables) and
  the chip shows its no-effect state rather than narrowing anything

# Spec Delta

## ADDED Requirements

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

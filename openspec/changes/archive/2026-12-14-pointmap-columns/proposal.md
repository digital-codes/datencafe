# Proposal

## Why

The point map node renders every polygon with a colour derived only from the
feature's *position* in the list (chroma red→blue over the feature index) and
its popups show hard-wired fields (`NAME`/`popupContent` for points,
`properties.name` for polygons). Learners cannot colour a map *by an actual
data value* (the whole point of a choropleth-style visualisation), and the
popup content has nothing to do with the dataset's own columns.

## What Changes

- **Configurable colour column** — the point map node gains a configuration:
  a property column of the loaded FeatureCollection selected as the colour
  source. The chroma colour scale stays (the present method) but its domain
  is derived from that column's values (numeric: min→max; non-numeric:
  sorted distinct categories), not the feature index. Features without a
  usable value render neutral. Without a colour selection the current
  index-based colouring stays as default.
- **Configurable popup text** — up to **three** property columns selectable
  as the click-popup text for points AND polygons; the hardcoded lookups
  (`popupContent ?? NAME ?? "Marker"` and the polygon `name`) become the
  fallback when nothing is selected. For polygons the value of the selected
  colour column is appended after the text.
- The configuration appears in the node's config popover (`pop: "mixed"`
  with selects keyed by the FeatureCollection's property keys), persists in
  the design document through the regular config round trip, and the
  rendering re-applies on schema change (property keys of a newly loaded
  collection rebuild the selects while keeping still-valid selections).

Out of scope: a legend/scale widget on the map, per-polygon arbitrary style
rules beyond the single colour column, clustering/heatmap modes, and any
change to the other geo nodes.

## Capabilities

### New Capabilities
- *(none)*

### Modified Capabilities
- `geo-nodes`: the point map view gains the colour-column-driven choropleth
  colouring and the configurable popup text contract.

## Impact

- `src/classes/PointMap.ts`: config (`pop`/options with rebuild-on-key-set
  change + `restoreCurrents`), popup builder, polygon `style()` switching
  between index-domain and value-domain chroma scales. No changes to other
  geo classes; `chroma-js` is already a dependency.
- `WorkFlow.vue` import path already sets `configured` from stored options —
  a point map restored with config renders immediately (no new wiring).
- Tests: popup/colour derivation unit tests against the sample geojson;
  design-doc round trip with the new options.

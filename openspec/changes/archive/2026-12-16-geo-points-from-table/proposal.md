# Proposal

## Why

Live session 2026-12-16 (approved plan: Excel POI table -> geocreate -> pointmap):
the assistant could not build a point map from a table whose coordinate columns
(RegioMovePort POI 2023, columns `X` = Breitengrad, `Y` = Längengrad) live in the
same Excel sheet as the point properties. Failures, in order:

1. `configureNode` was rejected 3x with "invalid option": geocreate's
   `lat`/`lon` selects have an **empty value list** until BOTH input ports carry
   data (they are rebuilt in `updated()` from the coordinate frame's columns,
   `src/classes/GeoCreate.ts:110-127`), so `mapCurrents` (`src/services/designOps.ts:88`)
   rejects even the *correct* column names for a freshly wired node.
2. The assistant wired only port A (`N8 -> geocreate (input A)`) — the node
   catalog text ("Builds point geometries from table columns (lat/lon options)
   plus GeoJSON input", `src/assets/nodes/nodeTypes.json`) hides the two-port
   contract (A = properties frame, B = coordinates frame; lat/lon are resolved
   from B, rows paired positionally).
3. The dataset itself carries a units row (first data row: `X` = "Breitengrad",
   `Y` = "Längengrad"): geocreate's all-or-nothing NaN guard
   (`src/classes/GeoCreate.ts:178-183`) then suppresses the ENTIRE output with
   "non-numeric coordinates at row 0 — no output", and no existing node offers a
   positional "drop first row" (SelRows only has comparison filters).

The geo recipes only cover FeatureCollection files (`loadgeo` -> `pointmap`);
no recipe covers "coordinate columns in a table". Properties (e.g. `NAME`)
work once wired correctly — geocreate copies every properties-frame column
into the feature properties automatically — so no node change is needed there.

## What Changes

- `src/classes/GeoCreate.ts`: replace the all-or-nothing NaN guard — rows with
  non-numeric coordinates are SKIPPED, the FeatureCollection of the valid rows
  is published, and `meta.warning` states the skip count and row indices
  (all-invalid input publishes an empty collection plus the warning, so the
  pipeline terminates observably instead of silently).
- `src/services/designOps.ts`: `configureNode` rejection text names the real
  cause for unfed dynamic selects (value list still empty -> connect the data
  input(s), then getState again), mirroring the existing "no options yet" hint.
- `src/assets/nodes/nodeTypes.json`: geocreate catalog entries (de/en) state
  the two-port contract (A = properties, B = coordinates), that lat/lon choices
  appear only after port B is fed, and that row pairing is positional.
- `src/assets/agent/recipes.de.json` / `recipes.en.json`: new curated recipe
  "points from table" (table coordinate data -> geocreate -> pointmap)
  covering BOTH variants: one table holding properties AND coordinate columns
  (same source node to both ports), and a separate properties file plus
  separate coordinate file (two loader nodes, one per port; positional row
  pairing with truncation warning on mismatch). Steps: preview the source(s)
  first (units-row trap, which columns hold latitude/longitude), wire
  port A (properties) and port B (coordinates), configure
  `lat`/`lon`/`crs` once the selects are populated, then pointmap and verify.
- Catalog-anchor port formats (`src/services/agent.ts` +
  `src/services/designOps.ts` + prompt locale files): the pre-warmed NODE
  CATALOG anchor rendered input ports via `join("/")` on the raw
  `{id,kind}` objects — the model literally read
  `inputs: [object Object]/[object Object]` and the output kind never
  appeared (this is why the port contracts were unknowable in the live
  session). Ports now render as `A:dataframe, B:dataframe -> out:featureset`
  with a dataframe/featureset legend in the anchor text (en/de).
- `src/agent` tool surface (chosen hint level of the owner, 2026-12-16): a
  `connectNode` call that wires a geocreate's FIRST input returns a tip in the
  tool result naming the still-missing coordinates input (port B) and that
  connecting the SAME source to both ports is allowed; geocreate additionally
  publishes the unfed-port state as a node warning (`meta.warning`, readable
  via getState). No popover/canvas changes; on-canvas warning rendering in
  dataPipes stays future work.
- Empty real sheets (`tmp/flow-geo-fail.json` follow-up: 9,351 of the POI
  export's 9,447 rows are fully empty): geocreate treats null/empty
  coordinate cells as skipped (never Null-Island (0,0) points), and LoadExcel
  reports the empty-row share via `meta.warning` plus a `dropEmpty` toggle
  (0/1, default keep) that drops exactly those rows on explicit
  configuration — the assistant reads the warning and ASKS before cleaning.
- Regression tests: geocreate skip behaviour (units rows, null/empty cells),
  unfed-port warning, mapCurrents message contract, connectNode tip,
  LoadExcel empty-row report/drop, recipe availability (de/en).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `dataset-io`: new requirement on the Excel loader — empty rows must be
  reported (node warning) and are dropped only via an explicit drop-empty
  toggle, so the assistant can surface the share and ask before cleaning.
- `geo-nodes`: "geoCreate builds a point FeatureCollection" — non-numeric
  coordinate rows SHALL be skipped with a loud per-node warning instead of
  suppressing the whole output; valid rows are published in row order.
- `agent-assistant`: "Catalog fidelity" — catalog texts SHALL state
  geocreate's two-port contract and the empty-until-fed select behaviour.
  New requirement: curated recipe for point maps from table coordinate columns
  (connect both ports before configuring). New requirement: configureNode
  feedback MUST name unfed selects as the rejection cause.

## Out of Scope

- No change to geocreate's two-port input contract, row pairing, CRS handling,
  or feature-properties extraction (all properties columns ride along as today).
- No new SelRows mode / positional row-drop node; the units-row trap is handled
  by geocreate's skip behaviour plus the recipe's preview-first step.
- No changes to LoadExcel dtype coercion (coordinate strings with dot decimals
  already coerce, confirmed on the POI file), to `mapCurrents` validation
  semantics (still refuses values outside the current value list), or to the
  pointmap node (it has no options by design).
- No model/provider or tool-budget changes; no new agent tools — only message
  texts, catalog entries and a recipe.

## Impact

- Repo only: this datencafe repo (`src/classes/GeoCreate.ts`,
  `src/classes/LoadExcel.ts`, `src/services/designOps.ts`,
  `src/services/agentTools.ts`, `src/assets/nodes/nodeTypes.json`,
  `src/assets/agent/recipes.de.json`, `src/assets/agent/recipes.en.json`,
  `tests/`). Behaviour is visible to learners: cells with broken coordinates no
  longer blank the map; the assistant can build the POI-map pipeline unaided.
- Spec surfaces: `geo-nodes` (geocreate), `agent-assistant` (catalog, recipes,
  configure feedback). No dependency changes; no xlsxReader involvement.

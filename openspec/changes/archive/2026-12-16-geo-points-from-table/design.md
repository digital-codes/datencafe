# Design

## Context

See proposal.md "Why" for the live-session failure chain. Components in play
(all this repo, datencafe):

- `src/classes/GeoCreate.ts` — two-input geocreate; lat/lon value lists are
  rebuilt from the coordinate frame (`updated()`, lines 110-127) and stay
  empty until BOTH ports deliver; `updated()` aborts ALL output on the first
  non-numeric coordinate (lines 178-183).
- `src/services/designOps.ts` — `mapCurrents` (line 88) refuses select
  currents outside the option's current value list (correct, keep);
  `configureNode` (line 196) reports generic "invalid option id(s)" unless
  the node has no options at all.
- `src/assets/nodes/nodeTypes.json` — geocreate info text ("...table columns
  (lat/lon options) plus GeoJSON input") that hides ports A/B and their roles.
- `src/assets/agent/recipes.*.json` — geo coverage stops at
  `loadgeo -> pointmap`; no table-coordinates recipe.
- Verified data facts (RegioMovePort POI 2023): `X` holds latitude (first data
  row: "Breitengrad", then dot-decimal strings that LoadExcel coerces),
  `Y` holds longitude; so `lat=X, lon=Y` IS the right mapping and the tool
  failures were contract/communication failures, not wrong column choices.

## Goals / Non-Goals

**Goals:**
- A correct assistant-executable pipeline exists for "table + coordinate
  columns -> point map": recipe + catalog texts carry the two-port contract
  and the connect-both-then-configure ordering.
- Broken coordinate rows degrade gracefully (skip + warn) instead of blanking
  the whole pipeline — important for teaching files with units/subheader rows.
- Rejection errors point the model at the actual next step (feed the input),
  keeping the existing mapCurrents validation strict.

**Non-Goals:**
- No relaxation of `mapCurrents` ("select choices come from getState" stays).
- No single-input geocreate mode, no row-pairing changes, no CRS changes.
- No new SelRows modes / new nodes; no LoadExcel changes; no pointmap changes;
  no dependency changes (dflib/jszip/etc. untouched).

## Decisions

**D1. Skip-and-warn in geocreate (not row-drop tooling).** Non-numeric
coordinate rows are skipped, count + indices land in `meta.warning` (the
mechanism the app already displays on nodes); valid rows publish. All-invalid
input publishes an empty FeatureCollection + warning so the run terminates.
Alternatives: a new SelRows "first N rows" mode (new node surface, larger
scope) or teaching-only recipe step to filter units rows (impossible today —
SelRows lacks positional filters, and filtering on X > threshold would also
drop genuinely invalid points). Skip-and-warn keeps node semantics small and
matches the honest-failure style of the existing NaN guard.

**D2. Fix the knowledge, not the validator.** The 3x "invalid option" happened
because the model could not know (a) both ports must be fed, (b) selects fill
only from the B frame. Fix = catalog info + recipe + sharper error message;
keep mapCurrents strict so unfed-state mistakes stay loud and correctable.

**D3. Recipe = wire both ports, then one configure; both table shapes
covered.** The recipe documents the node's real contract, which is the same
in both input shapes: port A takes the properties frame, port B the
coordinate frame, rows pair positionally (differing counts truncate with the
existing node warning). Steps: preview the source(s) (spots units rows;
determines which columns are latitude — POI file: X = Breitengrad), then wire
- single-table variant: connectNode source -> geocreate twice (A then B, same node);
- two-file variant: separate loader per file, file_properties -> A,
  file_coordinates -> B;
then `getState` geocreate (selects now list the B frame's real columns),
`configureNode {lat, lon, crs: EPSG:4326}`, `connectNode geocreate ->
pointmap`, verify getPreview/getState. Recipe notes that either X/Y
convention appears in the wild; validate against the preview (or data hints)
which column is latitude.

**D4. Configure feedback wording.** In `configureNode`, when the only failing
currents target options whose value list is `[]`, report: "select
<ids> has no choices yet — connect its data input first, then getState"
(before the generic valid-ids line). Pure message change in
`src/services/designOps.ts`; no validation semantics change.

**D5. Catalog text (de/en symmetric).** geocreate `en.info` /
`de.info` in `src/assets/nodes/nodeTypes.json` keeps the 240-char bound
(`boundCatalogInfo`): names A = properties -> feature properties, B =
coordinates -> lat/lon selects, positional pairing, selects empty until B fed.

## Migration Plan

Single repo, no third-party dependency added or removed; no migration of
stored designs (geocreate output shape unchanged; only warnings and texts).
Order: 1) GeoCreate skip behaviour + tests, 2) designOps error text + tests,
3) nodeTypes.json texts, 4) recipes (de/en) + recipe test, 5) full `npx
vitest run`.

**D6. Hint level: agent tool surface only (owner decision 2026-12-16).**
The same-data-to-both-ports affordance is delivered on the assistant channel:
(1) `connectNode`'s tool result gains a `tip` when the wired target is a
geocreate that still misses its coordinates input — text states port B is the
coordinates input and that connecting the same source to both ports is fine.
Implementation keeps class knowledge in the WorkFlow sink (it already locates
the target instance); the generic connectNode schema gains an optional
`tip` field in its tool result — no input schema change, no interface change
to `designOps.connectNode` beyond its return shape (edge id string stays;
tip rides the agentTools layer via getState lookup after the wire).
(2) geocreate publishes an unfed-port `meta.warning` when fewer than two
inputs carry data (overwritten by later data-flow warnings), so getState
reflects the state for follow-up reads. Rejected alternatives (future work,
not this change): popover hint (generic popover plumbing), on-canvas warning
rendering (node drawing lives in the dataPipes companion repo), interactive
auto-connect confirm dialog (manual path only, heavier).

**D7. Catalog-anchor port formats (found during apply, scope of the owner
request "model doesn't know required formats on ports A and B").** The
pre-warmed NODE CATALOG anchor (agent.ts catalogAnchor) joined the raw
`inputs` objects with "/" — every line rendered
`inputs: [object Object]/[object Object]` and the `out` kind never appeared,
so the model could not know any port contract. Fix: pure helper
`catalogLine` in designOps.ts (testable) renders `inputs: A:dataframe, … ->
out:<kind>`; the catalogAnchor prompt text gains a two-term legend
(dataframe = table, featureset = GeoJSON FeatureCollection). The anchor
rides the system content; per-line growth (~35 chars) keeps the 24-line
digest well inside the system budget.

**D8. Signal bookkeeping per (signal, port) — found via
`tmp/flow-geo-fail.json`.** The owner's exported design had the correct
wiring (one source to geocreate A and B) but still failed: `listenSignal`
 books one signal entry per NAME, so the second `msgOn(signal, port)` left
geocreate at one signal and the node treated port B as unfed forever. Fix:
per-port entries in `listenSignal`; `unlistenSignal(signal, port)` removes
one port's entry while other ports keep the shared handler (edge removal of
A must not silence B); `msgOff(signal)` (node removal) stays a full detach.
All 20 node-class `msgOff` wrappers gained the optional port parameter;
`WorkFlow.onEdgeRemoved` passes `e.toPort`. df-class behaviour elsewhere is
unchanged (normal cases keep one entry per signal).

**D9. No coordinate-column guessing (import path).** The rebuild's
`setOpt` defaulted empty/unknown currents to `colsCoords[0]` — for
same-source frames that maps the first (often id-like) column as
coordinates and publishes a silent garbage map. Now empty/unknown currents
stay empty, nothing publishes, and the guard warns "coordinate columns not
configured". Valid stored currents are still restored unchanged
(`restoreCurrents` contract, `tests/chartOption.test.ts`).

**D10. Point map auto-centre (owner request 2026-12-16).** PointMap
initialised to a hardcoded Karlsruhe view (center [49.0, 8.4], zoom 12) and
never moved; POIs elsewhere sat off-screen. `updated()` now fits the
rendered set's bounding box via the pure `featureBounds` helper
(deep-flattens all GeoJSON geometry coordinates) whenever
`<src>:<featureCount>` changes; re-renders triggered by `configure`
(colour/popup columns) keep the user's panned/zoomed view; single-point
fits are capped at zoom 14. Initial center stays as pre-data placeholder.

**D11. Empty rows: report loudly, drop only on request (owner request
2026-12-16).** Real sheets carry styled-but-empty trailing rows (POI export:
9,351 of 9,447). Three layers: (1) `GeoCreate` skips null/empty coordinate
cells like non-numeric ones — `Number(null) === 0` used to publish (0,0)
markers on Null Island and drag the auto-centre off; (2) `LoadExcel.loadXls`
counts fully-empty rows after coercion, publishes the share as
`meta.warning` (getState-visible), and a `dropEmpty` 0/1 option (appended
LAST so old positional configure arrays keep mapping) drops exactly those
rows before the DataFrame when explicitly set — the assistant's recipe step
reads the warning and ASKS before configuring it; (3) a sheaf of empties
that leaves nothing after cleaning refuses honestly. LoadCsv is out of
scope (its parser does not produce trailing empties).

## Risks / Trade-offs

- [Skip-and-warn can mask systematic mis-mapping (lat/lon swapped -> all
  rows land outside a plausible range but remain numeric)] → out of geocreate
  scope: numerc-but-wrong coordinates are not detectable without a CRS
  judgement; the recipe's preview step covers column-identity checking.
- [Empty FeatureCollection publication changes downstream behaviour] →
  bounded: only when EVERY row is invalid (today: pipeline stalls with no
  output at all); pointmap renders an empty map, getState shows the warning.
- [Warning length in node meta] → bounded single string: indices truncated
  (e.g. first 5) + total count.
- [Catalog info has the 240-char digest bound] → written to fit: priority on
  A/B roles + empty-selects fact.

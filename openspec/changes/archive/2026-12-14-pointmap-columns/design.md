# Design

## Context

`PointMap.updated()` renders the FeatureCollection directly: chroma scale
`["#ff0000", "#0000ff"]` over the **feature index** (`__dcIdx` injected into
each feature's properties), polygon `style()` strokes/fills from that scale,
point markers fixed red/white circleMarkers with popup
`popupContent ?? NAME ?? "Marker"`, polygon popups bound per feature with
`properties.name` only. The node is configless (`cfg = {}`, `pop` undefined)
— `configNode` refuses it ("No config") and the import path only sets
`configured` when stored options exist.

chroma-js is a present dependency and already the colour engine here ("the
present method" the owner refers to). The property keys of a collection are
knowable at render time (first pass over features), which is what the
config select lists need. The design-JSON config round trip (0.8) already
carries `config.options` with `current` values through export/import
(`DcNode.json()`), and WorkFlow's import marks the node configured when
options exist — so a configured point map restores without new wiring.

## Goals / Non-Goals

**Goals:** colour by an actual data column (numeric + categorical), up to
three popup columns (points and polygons) with polygon popups appending the
colour value, config popover + round trip + rebuild-on-key-change, legacy
popup defaults kept.

**Non-Goals:** a map legend widget, non-property-driven styling (rules
engine), point-marker shape changes, other geo nodes, agent-facing config
(exposed automatically through the standard option mechanics).

## Decisions

1. **Config shape** — `pop: "mixed"` with four options:
   `color` (`select`, value list = property keys, default `""` = off),
   `text1`, `text2`, `text3` (same lists, default `""`). The empty selection
   is what keeps legacy behaviour, so the value lists gain a leading
   `"-"` (none) entry rather than relying on empty-string matches.
2. **Options rebuild on key-set change** — PointMap already loops features
   before rendering; the same pass extracts the union of property keys
   (first-seen order). When the key set differs from `__dcKeys` (a memoized
   signature stored on the instance), `config.options` is rebuilt and
   `restoreCurrents` merges still-valid selections (select rule: current
   survives when still in the value list). Rebuild follows the established
   RenameCols pattern, including the one-shot `rerunning` re-run.
3. **Colour scaling** — with `color` selected: scale over that column's
   values, `_domainStrategy`: numeric-dominant (`Number(v)` valid for all
   non-null values) → domain `[min, max]` and lookup by value position;
   otherwise → domain = sorted distinct string/label form and lookup by the
   value itself (chroma supports non-numeric domains directly). Features
   with missing/unconvertible values → neutral `fillColor: "#e8e8e8"`,
   stroke `#999999`. Without `color` → exactly the present index-based
   scale code path (parity).
4. **Popup builder** — one helper `popupText(properties)` used by both
   `pointToLayer` and `onEachFeature`: joins the selected (non-empty)
   columns as `key: value` lines; for polygons when `color` is set, appends
   the colour column's value on its own line. No selection → legacy strings
   (points: `popupContent ?? NAME ?? "Marker"`; polygons: `name`, no popup
   when empty — parity).
5. **`configured` flag** — set `configured = true` when a config is applied
   (import path already does; the live popover path sets it via
   `configNode`'s common behavior) so the pipeline-dag tracker (and export)
   treat a configured point map consistently.

## Risks / Trade-offs

- chroma non-numeric domains rely on the value string form — a column with
  mixed types degrades to the categorical branch; acceptable for the
  educational use case.
- The four-option additions are plain selects — value lists derive from at
  most 1000 features' keys, so rebuild stays cheap.
- Premium styling (gradient strokes per geometry type) stays out — parity
  with the existing red→blue scale keeps the visual language stable.

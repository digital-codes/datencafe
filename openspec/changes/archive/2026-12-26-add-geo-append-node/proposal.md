# Proposal: add-geo-append-node

## Why

Two geo sources feed one map/pipeline only through workarounds today
(loaders serialize, no combining primitive). Tabular stacks have
`addrows`; the geo path has no equivalent. Practical cases: multiple
WFS layers or city/part datasets (e.g. two FeatureServer extracts)
rendered on ONE pointmap/choropleth with a shared color mechanism.

## What Changes

- NEW processing node `geoappend` ("Append Features" / "Features
  zusammenführen"): two featureset inputs (A, B), one featureset output
  — publishes `{...A, features: [...A.features, ...B.features]}`,
  properties stay per-feature (heterogeneous schemas pass through, like
  GeoJSON allows). CRS handling follows the family contract: A's crs
  metadata is kept if present; inputs are pipeline featuresets (the
  loaders already normalized CRS/25832).
- Bound bookkeeping: the combined set is capped at the geo feature cap
  like the loaders, with an explicit truncation note.
- Configless processor (like `gpcopy`/`gpmerge`: pop mixed, no options);
  the DAG validity tracker handles the both-inputs-valid requirement;
  partial input (only A connected) stays stale — no A-pass-through.
- Node catalog entries (expert mode, like the geo processors),
  factory/port-map/registry wiring, function/info texts de+en.
- Out of scope: schema/column merging (that is `gpcopy`/`gpmerge`
  territory), reprojection, dedupe.

## Capabilities

- New Capabilities: none
- Modified Capabilities:
  - `geo-nodes` — ADDED requirement: GeoAppend stacks feature
    collections.

## Impact

- `src/classes/GeoAppend.ts` (NEW; mirrors the GpMerge publish
  skeleton), NodeFactory case, WorkFlow INPUT_PORTS + configless
  handling, nodeTypes.json entry + icon reuse
  (`public/img/widgets/MergeData.png`), catalog digest bounds respected.
- Tests: vitest classPublish/mapping pins; CDP smoke (two loadwfs
  sources -> geoappend -> pointmap renders both).
- Docs: agent-assistant capability rows, README geo section sentence.

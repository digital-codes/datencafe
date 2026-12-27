# Design: add-geo-append-node

## Context

The geo processor family (`geocreate`, `gpcopy`, `gpmerge`) publishes
through DcNode.providers with the signal/subscriber mechanics:
`updated(signal)` resolves each input via
`providers.getDataById(signal.split('-')[1])`, guards structurally, then
`providers.update` with featureset storage. `geoappend` needs two
featureset inputs; `gpcopy` (single featureset in) and `gpmerge`
(featureset A + dataframe B) are the skeletons. The DAG tracker
(pipelineDag) already treats multi-input nodes as valid only when all
inputs are valid — the stale-without-B behavior comes free.

The tabular analog `addrows` stacks dataframes; the geo analog must NOT
merge columns — FeatureCollection semantics allow per-feature property
heterogeneity, so no schema logic at all.

## Goals / Non-Goals

- Goals: append two featuresets in order (A then B), cap-aware, honest
  port diagnostics; zero-config node.
- Non-Goals: column/property merging, reprojection, feature dedupe,
  more than two ports (stack two geoappend nodes for more).

## Decisions

1. **Class shape mirrors GpMerge** — ports A/B, `pop: "mixed"` with no
   options, `updated()` guards both inputs as FeatureCollections
   (`type === 'featurecollection'` + `Array.isArray(features)`),
   publishes `{...dtA, features: [...A, ...B]}` via the providers
   update + signals.emit pattern (NODEANIMATE + UPDPREFIX) used by the
   family. `configured = true` on success (DAG pass semantics).
2. **CRS field passthrough** — output spread comes from dtA, so A's
   `crs` rides; if B arrived with a different declared crs the loader
   layer has already normalized to WGS84/25832-handled featuresets —
   documented in the node function text (family contract).
3. **Cap with note** — the combined features are truncated at
   `DATASET_LOADGEO_FEATURE_MAX` (constant reuse; the loaders' contract)
   with the same explicit alert text pattern ("Only first N features
   are loaded."), plus a console.warn for the agent-visible trail.
4. **Diagnostics** — the family prints + refuses silently via
   DcNode.print; geoappend keeps that pattern but names the port and
   the found payload kind ("port B carries dataframe — needs a
   FeatureCollection"), matching the proposal's honest-diagnostic
   scenario.
5. **Registry treatment** — expert-mode nodeTypes entry (group
   `processing`, out `featureset`, in A+B) with icon
   `MergeData.png` (reuse; no new asset), factory case, INPUT_PORTS
   `geoappend: ["A", "B"]`, catalog fn/info texts en/de within the
   600/300 digest bounds. The agent teaching rides the node catalog —
   no prompt changes needed for v1 (the `immediately` static-options
   rows only list loaders; geoappend behaves like the other
   data-dependent processors).

## Risks / Trade-offs

- [Mixed property schemas produce sparse table joins downstream]
  → that is gpcopy/gpmerge/pointmap's existing behavior with
  heterogeneous featuresets; documented in the info text.
- [Silent CRS mixes when A is 25832-normalized and B is WGS84] → the
  loaders normalize at publish; WFS/shapezip outputs already went
  through the shared geoPublish contract, so pipeline featuresets are
  uniform in practice.
- [Order dependence A-then-B] → documented; stacking more than two
  sources chains geoappend nodes (same as addrows).

## Migration Plan

Additive node; no data migration. Deploy = frontend rebuild only.

## Open Questions

None — semantics mirror addrows; owner naming request recorded
("merge 2 featurecollections … similar to add rows").

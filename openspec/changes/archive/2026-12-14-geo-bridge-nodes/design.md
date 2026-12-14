# Design

## Context

- **Typing is inert today.** `StorageTypes` distinguishes `DATAFRAME` and
  `FEATURESET`; producer classes write `meta.storagetype` into the pub
  store, but the canvas layer never hears about it: `wireEdge` binds
  messaging only, every canvas node declares `{id}`-only input ports, no
  producer sets `outputKind` — the dataPipes `kind-mismatch` check exists
  (`DataPipes.js: return { ok: false, reason: "kind-mismatch" }` when both
  sides declare and differ) but never fires. Consumers branch *structurally*
  (`PointMap.ts`: `type !== "FeatureCollection"`) or via provider meta
  (`WorkFlow.downloadData` switches on `meta.storagetype`).
- **FeatureCollection shape**: stored as the raw FC object
  (`{type:"FeatureCollection", features:[...]}`) — `LoadGeo` is the only
  producer (`meta.storagetype = StorageTypes.FEATURESET`); `PointMap` (the
  leaflet point map, `NodeSpec.MAP`, `_display: true`) is the only consumer.
- **No geojson↔dataframe helpers exist** anywhere (dfConverters is removed;
  dflib has no geo support) — the geometry/property bridging is new code.
- **Two-input template**: `JoinData` (ports A/B, per-port `signals.find`,
  specs built per port, rebuild-vs-run via `specsChanged`) — but every
  existing two-input node unconditionally wraps **both** inputs in
  `new DcNode.dfd.DataFrame(...)`; a mixed FC/DF node is new ground.
- proj4 is already a dependency; `LoadGeo.ts` carries an EPSG:25832 → WGS84
  transform map that `geoCreate` can reuse (extracted into a shared const).
- Canvas inputs are rebuilt at three sites (`createFlowNode`, import
  restore ×2, agent/journal node creation) — all funnel through
  `WorkFlow.vue` helpers, so `inputs`/`outputKind` augmentation has few
  choke points.
- Registry chain for a new class: `src/classes/<Name>.ts`,
  `NodeFactory.ts` case, `nodeTypes.json` entry (labels live in the
  entry's locale blocks, not i18n files), `getCatalog` INPUT_PORTS for the
  agent catalog, thumb from existing `public/img/widgets/`.

## Goals / Non-Goals

**Goals:** three bridge nodes (geoCreate, gpCopy, gpMerge) with the standard
class mechanics; edge typing surfaced to the canvas (`outputKind`/`kind`);
kind-mismatch refusal active; runtime structural guards as defence in
depth; geoCreate output point-map viewable.

**Non-Goals:** non-point geometries, property type coercion, existing-node
port re-typing beyond the default output kind, choropleth/heatmap follow-ups,
persistent type annotations in design documents (types stay derived from the
node catalog).

## Decisions

1. **The edge type is the source node's type.** A node class produces
   exactly one output type (single implicit output — an invariant of the
   design), so nothing needs to be known or persisted about the edge
   itself: `type(edge) = outType(classOf(sourceNode))`. That makes the
   node catalog the single source of truth: `nodeTypes.json` entries gain
   an optional `out` field (`"dataframe"` default, `"featureset"` for
   `loadgeo`/`geoCreate`/`gpMerge`) and optional `in` map
   (`{port: kind}`, e.g. gpMerge `{ A: "featureset", B: "dataframe" }`,
   `pointmap` declares `{ A: "featureset" }` for protection). WorkFlow
   builds `NodeConfig.outputKind` / `inputs[].kind` from these entries at
   its three node-creation choke points; because the output kind is
   class-constant, provider `meta.storagetype` can never disagree with it
   (runtime `storagetype` stays a consequence of the class, never an
   independent fact). A single map = one place to audit.
   *Alternative*: deriving types from provider `meta.storagetype` at wire
   time — rejected: the meta exists only after a compute, so nothing can be
   refused at connect time, which is exactly when the user needs the
   feedback; and it would make the type a mutable property of an edge
   instead of a static property of its source class.
2. **gpMerge ports**: `A` = featureset, `B` = dataframe (JoinData skeleton;
   port B read as raw provider object with a structural
   `type === "FeatureCollection"` guard on A and `Array.isArray(dt)` /
   DataFrame constructibility guard on B). Defence in depth: `updated()`
   verifies the runtime combination and rejects the update with a captured
   warning ("gpMerge needs one feature collection and one dataframe") when
   the wires contradict the declaration (e.g. hand-written design docs).
3. **Row/feature association is positional** (row i ↔ feature i) for all
   three nodes — matching the user's description; `gpCopy`'s `feature`
   index column (numeric, 0-based) makes the position explicit so a
   copy→process→merge round trip is re-associatable. Row-count mismatches:
   geoCreate truncates to the shorter frame with a captured meta warning
   (pattern borrowed from LoadGeo's 1000-feature cap); gpMerge truncates
   likewise.
4. **CRS handling**: `geoCreate` defaults to `EPSG:4326` (coordinates used
   as-is); a select offers `EPSG:25832`/`EPSG:3857`, transformed to WGS84
   with proj4 via the shared map extracted from `LoadGeo` (new
   `src/services/geoCrs.ts` const + `toWGS84(x, y, crs)` helper);
   `meta.crs` records the resolved output CRS (`EPSG:4326`).
5. **Property key order** for `gpCopy`: union of keys in first-seen feature
   order; features missing a key yield `null` cells (dflib ctypes infers
   numbers/strings; nulls keep the column usable).
6. **gpCopy output naming**: the index column is named `feature`; a
   collision with an existing property key is resolved by suffixing
   (`feature_1`).
7. **Node look**: `geoCreate` → `NodeSpec.PROC` group `processing` with
   thumb `GeoTransform.png`; `gpCopy` → `Geocoding.png`; `gpMerge` →
   `MergeData.png` (existing widget images, no new assets). Config pops:
   geoCreate `mixed` (lat/lon selects keyed by port-B columns + CRS select),
   gpMerge `mixed` (mode select `merge`/`overwrite`), gpCopy no options
   (configless, like pointmap).

## Risks / Trade-offs

- The `out`/`in` catalog convention is a new per-entry contract —
  untyped entries default to dataframe, so existing nodes keep working; the
  agent catalog gains the kinds in its digest (agentDocs untouched — recipes
  get a geo section only if the owner wants one).
- Positional association can silently mis-align if a user reshuffles rows
  between copy and merge — mitigated by the `feature` index column and a
  captured meta warning on row-count mismatch.
- `outputKind` on canvas nodes also reaches journal undo re-adds and agent
  connects through the shared node-creation helpers; a missed site would
  silently degrade to the inert legacy behavior (no typing) — the three
  creation sites are covered by tasks.
- geoCreate with non-numeric coordinate cells must fail honestly (captured
  meta warning + no output) rather than emitting NaN geometry.

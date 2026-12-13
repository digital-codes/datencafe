# Proposal: split-06 — drop unused ML/tensorflow, curate info/

> Scope revised 2026-12-13 (owner decision): the drafted ML-lab demos
> (kNN, logistic regression, shape classifier, WebGPU/WASM, model export —
> umbrella task group 8 / the old ml-lab spec delta) are **dropped
> entirely**, not reimplemented. The ml-lab capability is retired: the
> requirement text stays retrievable via git history and the legacy
> document (below). The TensorFlow footprint — the only production
> security debt in the root manifest (critical `tar`, high
> `@mapbox/node-pre-gyp`/`adm-zip` via `@tensorflow/tfjs-node` inside the
> `dfconverters` chain) — leaves the repo together with it. The retained
> teaching ML (k-means, linear regression nodes) already runs on dflib and
> is untouched.

## Why

The only TensorFlow consumers are dead-end demo surfaces: `SketchPop.vue` /
`CamPop.vue` are toolbar popovers whose captured/normalised frames never
reach the pipeline (component-internal state only), and `InfoPage.vue`
carries a commented tf scratch block. The `dfconverters` companion
dependency and its tf/tfjs-node chain exist solely for those two popovers.
The repo-root `info/` directory (17.3 MB, never referenced at runtime) is a
research-notes pile whose largest part is 16.6 MB of OER PDFs saved twice
(PDF + companion .htm/`-Dateien/`), plus chat-era study notes (Ionic-era
dumps, dropped-technology notes like plotly, and the `info/ml` demo
projects incl. `tfImage` with its own npm lockfile multiplying Dependabot
alerts 66 vs 11). Removing all of this shrinks the repo, empties the
production audit list and deletes the Dependabot noise.

## What Changes

- **App: TensorFlow out entirely**
  - Delete `src/components/popovers/CamPop.vue`, `SketchPop.vue`; remove
    their toolbar buttons, popover state/dismissers and template slots from
    `src/components/WorkFlow.vue`.
  - Delete the commented tf block in `src/views/InfoPage.vue`.
  - `package.json`: remove `@tensorflow/tfjs@4.22.0`, remove the
    `@tensorflow/tfjs-node@4.22.0` `allowScripts` entry, remove the
    `dfconverters` github dependency (only consumers were the two
    popovers); drop the deprecated `!vendor/xlsx-0.19.3.tgz` .gitignore
    exception line; lockfile refresh.
  - Remove the unreachable placeholder node types: `sketch`/`webcam`
    entries + `expert` flags from `src/assets/nodes/nodeTypes.json`
    (thumbs stay as repo assets), the placeholder `src/classes/WebCam.ts`,
    and the sketch case in the node factory path.
- **Legacy record (re-use in another project later)**
  - New `docs/ml-tensorflow-legacy.md`: what existed (the two popovers and
    their data flow, the `dfconverters` tensor helpers
    `resizeNormalized`/`tensorToImageData` semantics, the
    `info/ml/tfImage` CNN demo, the convnetjs CIFAR-10 reference, the
    retired ml-lab requirement set), how to rehydrate from git history
    (pre-removal commit), and what a tf-free revival would need.
- **info/ curation**
  - New `docs/info-oer-index.md`: link list for the four OER PDFs (source
    URL + title + extracted text via `pdftotext`), replacing the binaries.
  - Delete from `info/`: `oer/` (PDFs + .htm saves + `-Dateien/` asset
    dirs), `ml/` entirely (incl. `tfImage` + its `package-lock.json`),
    plotly/viz-era notes, `relDb/`, `geoAnon/`, `menu.md`/`dynamicHtml*`
    (Ionic-era), `ml.md`/`ml-brain.md`/`ml-tf.md` (content reflected in
    the legacy doc).
  - Keep: the notes that document what the app actually uses — `data/`
    (CKAN/API), `echarts/`, `jwt/i18n/dnt/axios/advanced/cytoscape/
    styling/testing/dataLiteracy/linkedData/stories/labels/categroysymbols/
    sustain/webChat/ws`.
- **Umbrella reconciliation**: remove the `specs/ml-lab` delta and the
  task group 8 entries from the `datencafe-modernization` change (owner
  decision recorded there).

## Capabilities

### New Capabilities

- (none — spec-level behavior does not change: the removed popovers are
  dead-end demo surfaces and the placeholder node types were unreachable;
  `skip_specs: true` is set for this change)

### Modified Capabilities

<!-- None. -->

## Impact

- `datencafe/src` (popovers, WorkFlow toolbar wiring, InfoPage),
  `datencafe/src/assets/nodes/nodeTypes.json`, `src/classes/WebCam.ts`,
  `package.json` (−2 entries + allowScripts), `.gitignore`, lockfile.
- `datencafe/info/`: tests for the removed surfaces (none existed); the
  offline suite must stay green; bundle shrinks (tfjs chunk currently in
  the main bundle graph via the popover imports — measure before/after).
- `datencafe/docs`: two new documents (legacy record, OER index).
- `openspec/changes/datencafe-modernization`: specs/ml-lab + tasks 8.x
  removal.
- Dependency removal (this change): `@tensorflow/tfjs`,
  `dfconverters` (github), transitively the tfjs-node chain.

## Out of scope

- Rewriting k-means/linregress nodes (already dflib-based — stay).
- Any new ML demo, WebGPU/WASM work, model export format.
- The companion repo `dfConverters` itself (branch work there is the
  companion-repos' own affair; record only notes the legacy doc).
- Dev-tooling audit advisories (vitest browser-mode, cypress chain etc.).
- Umbrella task bookkeeping beyond the ml-lab retirement.

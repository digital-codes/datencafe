# Proposal

> Draft prepared at the end of the split-05 session (2026-12-11) from the
> umbrella plan (`docs/change-breakdown.md` phase 06), the umbrella spec and
> the decided design (`WebGPU→WASM`, commit 2b5e1d8 in this repo). The next
> session should refine this via the normal propose flow (specs/design/tasks)
> before applying.

## Why

Phase 06 of the datencafe modernization (ML lab). Today the only TensorFlow.js
consumers are image-preprocessing detours: `SketchPop.vue` / `CamPop.vue`
convert canvas pixels through `tf.browser.fromPixels` and the
`dfConverters` tensor helpers (`resizeNormalized`, `tensorToImageData`),
and `CamPop` uses `tf.data.webcam` to wrap getUserMedia. Meanwhile the
`dfConverters` vendored build itself still lists `@tensorflow/tfjs` (+ tfjs
node) as dependencies — the last sizable third-party chunk in the bundle
(see the bundle-composition note in `docs/phase-01-notes.md`). The teaching
ML demos (k-means, linear regression as flow nodes) already run on dflib;
the umbrella ML-lab capability asks for more: kNN, logistic regression and a
shape classifier as in-browser demos with **step-wise timing** so learners
see the computational budget, plus WebGPU/WASM backend selection and a
documented in-house model/data export.

> **Status (owner decision, 2026-12-11): deferred until the demo set is
> chosen.** The owner wants to investigate which in-browser training
> examples fit the teaching lab first — candidate reference: Karpathy's
> convnetjs CIFAR-10 demo (https://cs.stanford.edu/people/karpathy/convnetjs/
> demo/cifar10.html), which visualises per-layer training steps live — a
> strong match for the step-wise/timed-training requirement below. This
> change stays drafted (proposal + spec delta); design/tasks/apply resume
> once the example set is fixed.

## What Changes (draft — refine in design)

- **TensorFlow.js out**:
  - `~/repos/dfConverters` (companion repo, branch `split-06-ml-lab`): drop
    the tfjs dependencies; image conversion helpers become plain
    `{data,width,height}`/ImageData based (`resizeNormalized`,
    `tensorToImageData`); version 0.3.0 + suite + tarball + repin.
  - `SketchPop.vue`/`CamPop.vue`: canvas-native preprocessing (drawImage
    resample + pixel loops for grayscale/normalise), raw `getUserMedia` +
    `<video>` capture instead of `tf.data.webcam`.
  - `InfoPage.vue`: remove the commented tf scratch block.
  - `info/ml/tfImage` demo rewritten in-house (its lockfile incl.; today
    the second manifest driving most of GitHub's Dependabot alert count).
- **In-house ML demos without TensorFlow** (capability requirement):
  k-nearest neighbours, linear and logistic regression, k-means, small shape
  classifier — implemented on dflib/in-house TS (no tf, no new heavy deps).
- **Sketch/webcam as selectable source nodes** (currently unreachable — see
  below): flip `implemented` in `nodeTypes.json`, give `sketch` a node class
  (factory case; today the factory throws "Invalid class type" and
  `newNode`'s catch would `clearFlow()` the whole flow), replace the
  placeholder `WebCam` class (it generates random data — a copied
  RandomGen, never touches a camera), and BIND `SketchPop`/`CamPop` to the
  owning node instance (today they are standalone toolbar popovers from
  split-01, component-internal state only): captured/normalised frames go
  through `providers.update(<nodeId>, …)` + `UPD-<nodeId>` so downstream
  nodes consume them. Thumbs exist (`/img/widgets/Sketch.png`,
  `WebCam.png`); both types carry `expert: true` (NodeSel only lists them in
  expert mode once implemented).
- **Step-wise timed training**: each demo exposes pipeline steps (data gen,
  forward pass, weight update, epoch, evaluation) with per-step
  duration/operation counts, live progress (epoch/loss/accuracy) and a
  quick-vs-normal workload cost comparison.
- **Backend selection**: WebGPU where the platform provides it, WASM/typed
  array fallback, equivalence within stated tolerance; demos report which
  backend ran. (Design decides how much of the heaviest ops are genuinely
  WebGPU compute-shader work vs instrumented fallback — explicit spike
  allowance like phase 04.)
- **Model/data export**: in-house documented format (JSON schema for weights
  + training data), export/reload to reproduce predictions.
- Dependencies removed: `@tensorflow/tfjs` (+ deprecated
  `.gitignore` `vendor/xlsx-0.19.3.tgz` exception line cleaned up).

## Security debt absorbed here (noted 2026-12-11, after phases 02–07 went
## to GitHub)

The post-push Dependabot review found the only *production* exposure is the
`@tensorflow/tfjs-node` subtree — critical `tar` plus high `@mapbox/node-
pre-gyp`/`adm-zip`, moderate `glob`/`rimraf` (owner decision: fix here,
not as an interim patch):

- `dfConverters` lists `@tensorflow/tfjs-node` (and `@tensorflow/tfjs`) in
  `dependencies`; this phase removes them entirely (6 of its 37 alerts
  were production while dfLib/xlsxReader/dataPipes ship 0).
- `datencafe` inherits the same chain via the vendored `dfconverters`
  tarball; the repin in 0.3.0 clears it (root-manifest audit 7 → 0).
- `info/ml/tfImage/package-lock.json` is the second manifest multiplying
  GitHub's alert count (66 vs 11 locally); replaced by the in-house
  shape-classifier demo (task 8.3 / What-Changes above).
- Dev-tooling advisories (vitest browser-mode, js-beautify/minimatch,
  webdriverio chain in the libs) are NOT this phase's scope; standard
  `npm audit fix` hygiene in dev trees whenever convenient.

## Capabilities

### New Capabilities
- `ml-lab`: requirements copied from umbrella
  `datencafe-modernization/specs/ml-lab/spec.md`.

### Modified Capabilities
<!-- None. -->

## Impact

- **datencafe**: `SketchPop.vue`, `CamPop.vue`, `InfoPage.vue`, `WebCam.ts`
  + new Sketch node class, `nodeTypes.json`, `NodeFactory.ts`,
  `WorkFlow.vue` (popover↔node binding), new ML-lab demo components/nodes,
  `package.json` (− tfjs), `vendor/dfconverters` repin,
  `docs/phase-01-notes.md` bundle record (expect the next chunk drop).
- **~/repos/dfConverters**: tf-free 0.3.0 (train-side tests + tarball).
- Risk-carrier: the WebGPU/WASM layer (backend equivalence + timing
  instrument). Like phase 04's spike, the breakdown allows stopping without
  blocking later phases — cytoscape's lesson applies: contain the spike in
  the in-house demo layer, keep the app's flow nodes (kmeans/linregress)
  working on dflib regardless.

## Out of scope

- Real backend training/serving (browser only), model zoo hosting,
  agent-assistant ML tooling (08), design exchange (07).
- No change to the existing k-means/linregress flow nodes' behaviour beyond
  reusing the shared in-house algorithm code if convenient.

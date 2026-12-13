# ML / TensorFlow legacy record (removed 2026-12-13)

Everything listed here was removed from the datencafe repo by the
`split-06-ml-lab` change (owner decision: drop the so-far unused ML /
TensorFlow stuff entirely; the teaching ML that was kept — k-means and
linear regression flow nodes — already runs on dflib and is untouched).
This document records what existed so it can be re-used in a **different
project** or revived here deliberately.

## Rehydration

The code is intact in git history up to commit `7dea777` (the last commit
before the removal). To restore any file:

```bash
git checkout 7dea777 -- <path>
```

| what | path (as of `7dea777`) | last ordinary commit |
|---|---|---|
| webcam popover (tf.browser.fromPixels, tf.data.webcam → Tensor3D → component-internal state) | `src/components/popovers/CamPop.vue` | `41072f3` (split-02) |
| sketch popover (canvas → fromPixels → Tensor3D → component-internal state) | `src/components/popovers/SketchPop.vue` | `41072f3` (split-02) |
| placeholder webcam source node (random-data generator, never touched a camera) | `src/classes/WebCam.ts` | `41072f3` (split-02) |
| tf scratch demo (16x16 conv net: conv2d/maxPooling2d/flatten/dense-softmax, sequential-compile-toJSON) | `src/views/InfoPage.vue` (commented block) | `7dea777` |
| CNN CIFAR-style demo project + its own lockfile | `info/ml/tfImage/` | `818cc7a` |
| more research notes: `info/ml/tf+brain/`, `info/ml/machine-learning-with-js/` (knn, linear-regression), `info/ml/unsupervised/`, `info/ml/ideas.md`, `info/ml.md`, `info/ml-brain.md`, `info/ml-tf.md` | `info/ml*` | see `git log -- info/ml` |

## What the removed pipeline looked like

`SketchPop` drew into a `<canvas>`; `CamPop` wrapped `getUserMedia` via
`tf.data.webcam`. Both pushed frames through
`tf.browser.fromPixels(canvas) → Tensor3D` and the `dfconverters` tensor
helpers (`resizeNormalized` to a normalised float tensor,
`tensorToImageData` back to ImageData). The result stayed in
component-local state — **nothing ever entered the app's data pipeline**
(`providers` store), which is why the surfaces were removed rather than
maintained.

## What a revival would need (in this app or another project)

1. **Wire the capture to a real target**: bind the popover (or a future
   `sketch`/`webcam` source node) to a node id and emit
   `providers.update(<nodeId>, …)` + the `UPD-<nodeId>` signal so
   downstream nodes consume frames.
2. **Keep it tf-free** (the decision taken here): canvas-native pixel
   loops replace `tf.browser.fromPixels`/tensor plumbing —
   `drawImage` resample + `getImageData` directly into an
   `{data,width,height}` object (the `dfconverters` 0.2.3 helpers did the
   same shapes, just via tensors).
3. **Node plumbing**: re-register `sketch`/`webcam` in
   `src/assets/nodes/nodeTypes.json` (`implemented: true`, thumbs still
   exist at `/img/widgets/Sketch.png` / `WebCam.png`), add factory cases,
   and give `sketch` a node class (the old factory threw
   "Invalid class type").
4. **Reference demo for a teaching ML lab**: Karpathy's convnetjs
   CIFAR-10 visualisation — <https://cs.stanford.edu/people/karpathy/convnetjs/demo/cifar10.html>
   — the per-layer live-training visualisation was the owner's candidate
   pattern for step-wise timed training. Related retirement record: the
   ml-lab requirement set (kNN, logistic regression, shape classifier,
   step-wise timing, WebGPU/WASM backend selection, model/data export)
   was retired with split-06; its full text is in the umbrella change's
   pre-retirement history (commit `c0ce33d` and earlier:
   `openspec/changes/datencafe-modernization/specs/ml-lab/`) and in the
   split-06 draft.

## Dependency removal record

- Removed 2026-12-13: `@tensorflow/tfjs@4.22.0` (root),
  `dfconverters@~0.2.3` (github dep; the only consumers were the two
  popovers), transitively `@tensorflow/tfjs-node` (+ `tar`,
  `@mapbox/node-pre-gyp`, `adm-zip`).
- Production npm audit: **7 vulnerabilities (1 critical, 4 high,
  2 moderate) → 0**.
- Bundle: `WorkFlow` chunk 1481.57 kB → 600.21 kB (tfjs was inlined
  there), `dist/` 24.7 MB → 23.8 MB.
- `allowScripts` tfjs-node entry and the deprecated
  `!vendor/xlsx-0.19.3.tgz` .gitignore exception were cleaned with it.

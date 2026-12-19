# Tasks

## 1. Touch-drag fix (datencafe repo, `src/components/PipelineCanvas.vue`)

- [x] 1.1 Add `touch-action: none`, `user-select: none` and
  `-webkit-touch-callout: none` to the `.pipeline-canvas` host style so the
  browser stops claiming touch drags for page scrolling; verify the built
  page contains the rule (`npm run build` in `/mnt_ai/agent/datencafe` and
  inspect the emitted CSS for `.pipeline-canvas`).
- [x] 1.2 Add a small vitest assertion pinning the CSS contract (e.g.
  `tests/pipelineCanvas.test.ts` reads the component style block and
  requires `touch-action: none`) — protects against accidental removal;
  run `npx vitest run` green.
- [x] 1.3 Verify with chromium-CDP touch emulation (320/375 px, same
  harness as the mobile-layout rounds): synthesize a touch-drag on a node
  longer than the old ~10 px abort point and confirm the node follows and
  stays put; confirm background pan + two-finger pinch still work and the
  long-press menu still opens. Screenshot evidence in `/tmp/opencode/`.

## 2. Parallel-edge fan-out (dataPipes repo, upstream)

- [x] 2.1 In the dataPipes repo, extract a shared edge-geometry helper
  (endpoint pair + per-edge control point + sampled points) and refactor
  `drawEdgeLine`, label placement and arrowhead to consume it; straight
  single edges must render pixel-identical to before — verify with the
  dataPipes test suite and a simpleDraw screenshot comparison.
- [x] 2.2 Implement same-pair grouping in `drawScene`: group edges by
  `` `${from}->${to}` ``, order members by edge id (natural sort), and draw
  groups with n > 1 as separated quadratic curves (perpendicular offset
  `(i - (n-1)/2) * spacing`, spacing ≈ 16 model px, tuned via screenshots);
  add dataPipes unit tests for determinism across re-renders, group
  ordering stability and unchanged single-edge output.
- [x] 2.3 Route `hitTestEdge` through the same sampled geometry (min
  distance to curve points) and add a unit test that each parallel edge of
  a two-edge group is individually hittable at its own curve midpoint and
  not at the other's.
- [x] 2.4 Release dataPipes `0.3.0` (visible behaviour change, no API
  change; d.ts untouched) — verify by installing `datapipes@0.3.0` in a
  scratch checkout and running its suite.

## 3. Integration (datencafe repo)

- [x] 3.1 Bump the dataPipes pin in `package.json` from `~0.2.2` to
  `~0.3.0`, `npm install`, and confirm the resolved version in
  `package-lock.json` (no other dependency added or removed).
- [x] 3.2 Verify end-to-end in this repo: build a design where one source
  node feeds two input ports of one destination node (canvas drag and
  agent tool path), confirm the two wires render separated, each label and
  arrow visible on its own curve, each edge individually selectable
  (edge popover opens for both); export/import the design and confirm the
  graph round-trips unchanged (`npx vitest run` + manual check in the
  dev server).
- [x] 3.3 Run the full gate: `npm run build` (vue-tsc) and `npx vitest
  run` green on the bumped pin; re-run the CDP touch check against the
  bumped library to confirm no regression of task 1.3.

## Workflow follow-up

- Update `docs/todo.md` per the AGENTS.md discipline before reporting the
  change ready (strike/adjust items touched by this change).
- Archive the change after the project's review requirements are satisfied;
  on-device touch-drag confirmation on the iPhone SE folds into todo
  item 10's device walk.

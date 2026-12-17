# Project todo — unfinished items

> Working list of open, project-level items that are real but not urgent
> (hand-off leftovers, pending verifications, follow-up changes). Checked
> by the agent on every session start (see root `AGENTS.md`): if this
> list is non-empty, ask the user whether to handle items. Every
> completed change must sync this list before archiving (strike items or
> update their state). Newest evidence/commands per item; keep entries
> thorough enough to resume cold. Never report "done" with a stale list.

## 1. Unused-declaration sweep, then land `noUnusedLocals/noUnusedParameters`

- **What**: `npx vue-tsc --noEmit` with
  `"noUnusedLocals": true, "noUnusedParameters": true` in
  `tsconfig.base.json` surfaces 175 pre-existing errors (174× TS6133,
  1× TS6198: unused imports, unused component imports in views, dead
  functions such as `WorkFlow.vue` `closeTooltips`/`dataDownLoad`,
  popovers' unused `UserInfo` imports). Verified 2026-12-17; flags
  reverted because this count is a cleanup change, not a drive-by.
- **How to resume**: add the two flags to `tsconfig.base.json`, run
  `npx vue-tsc --noEmit`, fix per item — imports/plain aliases are safe
  deletes, `let/const` declarations need a glance at their initializers
  (side effects must keep running, e.g. call explicitly). Biggest
  clusters: `src/views/WorkPage.vue` (~10), `src/components/WorkFlow.vue`
  (~7), `src/components/popovers/*`, `src/services/*`, 6 test files.
- **Acceptance**: both flags land in `tsconfig.base.json`; `npm run
  build` (vue-tsc gate) and `npx vitest run` green on a clean tree.

## 2. LoadExcel.upload awaits a void call

- **What**: `src/classes/LoadExcel.ts` (~line 237)
  `await fileReader.readAsArrayBuffer(file[0])` — `readAsArrayBuffer`
  returns `undefined`; the `onload` promise two lines below is what
  actually waits. The stray `await` is misleading (found 2026-12-17 in
  the lint-flags triage; `@typescript-eslint/await-thenable` would flag
  this class).
- **Scope**: drop the stray `await` (or drop and rely on the existing
  onload promise); same check for other `FileReader` uploaders
  (`LoadCsv`/`LoadJson`) if they copied the pattern.
- **Acceptance**: `npx vue-tsc --noEmit` + full vitest run green; manual
  xlsx upload still loads (upload path has no automated test).

## 3. Cross-port deployments: configurable client proxy base

- **What** (phase-08 handover item 2): deployments serving the app and
  php on different ports/hosts (app `:80`, php `:9000`) need a
  configurable client-side proxy base URL instead of the implicit
  same-origin/`DEVPROXY:9000` fallback. Small follow-up change, never
  specced.
- **Pointers**: `testFetch`/corsProxy wiring in `src/services`,
  deployment notes in `docs/phase-08-handover.md` ("Deployed test env").
- **Acceptance**: a config knob (local storage or settings) that lets a
  cross-port deployment talk to the proxy; default behaviour for
  same-origin unchanged; dataset-io spec updated if observable.

## 4. Isolate the intermittent parallel-suite timing flake

- **What** (phase-08 handover item 4): one timing flake in the full
  parallel `npx vitest run` (green on rerun) predates phase 08 — worth
  isolating before it blocks a build gate. Session 2026-12-17 ran the
  suite three times (367 passed / 6 skipped) without a hit.
- **How to resume**: run the suite repeatedly
  (`npx vitest run --sequence.concurrent=true` variants / CI loop),
  keep the first failing run's log, bisect the file pair that races.
- **Acceptance**: either a deterministic test (fake timers/await) or a
  documented reproduce command and a skipped-tracked issue.

## 5. Small-model quality is the agent bottleneck (ops, ongoing)

- **What** (phase-08 handover item 1, updated): CPU-tier models
  (nemotron-mini/granite-4b) are not good enough for the tool loop; the
  client repair/extraction layers are finished but cannot compensate.
  Practical paths: tool-capable local models (Mistral Small, bigger
  granite/qwen with tool templates) or the hosted IONOS endpoint.
- **Scope**: model selection is operator/ops; code work only when a
  candidate fails on a specific protocol gap (that gap becomes a new
  todo item with evidence).

## 6. Live-test plan-card UX + expert review mode with a tool-capable model

- **What** (phase-08 handover item 3): plan cards and the two
  review-mode refinements (`UserStore.expert` per-step review) are
  implemented but never exercised live. First thing to test once a
  tool-capable model is configured (see item 5).
- **Acceptance**: one live session documented in phase notes; follow-up
  issues registered here.

## 7. Agent recipes knowledge layer — grow only when verified live

- **What** (phase-08 handover item 7, partly started 2026-12-12): the
  curated de/en recipe JSON behind `list_recipes`/`get_recipe` is a
  knowledge layer on the tool loop — add more recipes only when the
  previous ones are verified live. Recipe `points-from-table` now
  documents the xlsxreader strip semantics (2026-12-17,
  `align-loadexcel-empty-strip`).
- **Acceptance** per new recipe: live session evidence + equal en/de
  step counts (`tests/agentRecipes.test.ts`).

## 8. Security debt parked in split-06 (tfjs-node chain)

- **What** (phase-08 handover item 5): intentionally parked; revisit
  when ML nodes move onto the companion-stack equivalents
  (dfConverters/tf.js browser build) or the tfjs-node dependency chain
  gets audited.

## DONE records

- **2026-12-17 — lint tooling decision**: stay without eslint. The dead
  Vue-CLI-era `.eslintrc.js` is deleted (nothing referenced it);
  `noUnusedLocals/noUnusedParameters` triage found 175 errors → see
  item 1. Verification gate remains `vue-tsc --noEmit` + vitest.
- **2026-12-17 — xlsxreader 0.2.0 alignment**: shipped as OpenSpec
  change `align-loadexcel-empty-strip` (loader dropEmpty/report removed,
  tests pin strip semantics, recipes/docs synced).

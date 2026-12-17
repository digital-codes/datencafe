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

- **REMAINING after the 2026-12-17 audit: nothing actionable — item
  resolved.** The audit condition of the parked item is satisfied:
  @tensorflow/tfjs (+ the dfconverters github dep whose tf/-node chain
  carried critical `tar`, high `@mapbox/node-pre-gyp`, `adm-zip`)
  was already dropped in split-06 (see the archived change's task 1.5);
  re-verified 2026-12-17: zero tensorflow/tfjs artifacts in package.json,
  package-lock.json, node_modules and rg tfjs-src (Kmeans/LinRegress ML
  nodes compute with own implementations over dflib/echarts imports);
  `npm audit` on the current tree reports **0 vulnerabilities**.
- **What stays parked deliberately** (not tfjs-related, tracking only):
  `jose@^4` (v4 line, JWT lib), `marked@^4` (v4 line, now print-path
  parsing of model output), and the vendored tarballs (xlsxreader in-house,
  SheetJS only as transitive leftover). If a future audit pass wants a
  hardening item, upgrading those two majors is the natural candidate —
  register as a new item at that point.

## 9. dataPipes upstream: proper theme API (follow-up of
   fix-pdf-pagination-and-dark-mode)

- **What**: dark-mode flow-canvas theming currently buys into the pinned
  dataPipes@0.2.2 internals: `src/services/flowTheme.ts` writes the
  instance's runtime colour fields (`textColor`, `selectColor` — created
  with `defineProperty(..., writable: true)` in the dist) behind a shape
  guard that degrades to the light look if the internals change. A proper
  upstream API would replace the guarded writes.
- **How to resume**: in the dataPipes repo add a public
  `setTheme(palette)` / constructor options (at least
  `textColor`/`selectColor`, ideally `bgColor`/`borderColor` too), publish
  a patch/minor release, bump the datencafe pin
  (`semver:~0.2.2`), then simplify `flowTheme.ts` + the
  `PipelineCanvas.applyTheme` passthrough to the plain call (keep the
  light-export toggle in `WorkFlow.exportPngLight`).
- **Acceptance**: canvas dark mode + light exports behave as before;
  `flowTheme.test.ts` guard tests become the upstream API tests or are
  dropped with the shim.

## 10. Mobile toolbar spot-check at 320/360 px (light + dark, residual)

- **What**: the only unverified manual check of the archived change
  `fix-pdf-pagination-and-dark-mode` (tasks 4.3): on a ~320–360 px viewport
  all canvas-toolbar icons must be visible and tappable in light AND dark
  mode (`.toolbar-sm` shrink CSS, new token styling). 1.2/6.2/6.3 were
  owner-verified 2026-12-17 (dark mode iterated over three review rounds:
  canvas pane, filter-chip tokens, dark border tier; print pass confirmed).
- **How to resume**: open the workspace on a narrow viewport (devtools
  320 px), toggle the theme, glance at the toolbar icons; headless smoke of
  the print mechanism lives in `/tmp/opencode/print-replica/`.
- **Acceptance**: icons unclipped, targets usable; fix under
  `.toolbar-sm` in `WorkFlow.vue` if not.

## 11. Mobile layout: popover placement clipped on small screens

- **What** (owner report 2026-12-17): popovers are partially clipped on
  mobile, depending on panel/viewport size — panels anchored from the
  toolbar/ctx menus run past the viewport edge or get squeezed. Root
  suspects: fixed panel widths — `min-width: 300px` (StoryPopover:176,
  SettingsPopover:107, NodesPopover:31 base) and
  `max-width: calc(100vw - 200px)` (CfgPopover:88) — which at ≤360px
  viewports leave too little room; Vuestic `placement` (e.g.
  `bottom-start` on the toolbar dropdowns, WorkFlow.vue ~2460+) does not
  flip/shrink the panel into view. NodesPopover already carries the right
  fix pattern (media ≤768px: `max-width: calc(100vw - 1rem)!important`,
  NodesPopover.vue:36-40) — apply the same idiom to the other popovers and
  audit every `va-dropdown` panel width on narrow screens.
- **Scope**: all popovers incl. toolbar dropdowns (settings, story, node
  add), cfg popovers, peek dialog; decide between viewport-relative
  max-widths (NodesPopover idiom) vs Vuestic anchor flip. Note popovers
  may stay light-themed (owner decision, dark-mode change) — this item is
  placement/width only.
- **Acceptance**: at 320/360px no popover panel clips the viewport edge;
  anchors near the right edge flip or shrink; desktop layout unchanged
  (min-widths still give usable panels); verified on the mobile pass that
  closes todo item 10.

## DONE records

- **2026-12-17 — LoadExcel stray-await cleanup (former item 2)**: dropped
  `await fileReader.readAsArrayBuffer(file[0])` in `LoadExcel.upload` and
  `await reader.readAsText(files[0])` in the WorkFlow design-import handler
  (both FileReader methods return void; the onload promise/callback is what
  waits). LoadCsv/LoadJson verified clean (`await file.text()` is a real
  Promise), LoadGeo already used the correct promise-wrapper pattern.
  Manual xlsx upload has no automated test — owner sanity check on next
  live session. Suite 389 passed / 6 skipped, vue-tsc clean.
- **2026-12-17 — tfjs-node chain audit (former item 8)**: audit condition
  met — the tfjs-node chain (critical `tar`, high `node-pre-gyp`/`adm-zip`)
  was extinguished in split-06; current tree audits 0 vulnerabilities, zero
  tf artifacts in manifest/lockfile/node_modules/src. Remaining parked
  lines (jose@4, marked@4 majors) noted in the rewritten item.

- **2026-12-17 — story-PDF pagination + dark mode**: shipped as OpenSpec
  change `fix-pdf-pagination-and-dark-mode` (archived
  `2026-12-17-fix-pdf-pagination-and-dark-mode`). Print resets the
  shell-chain for multi-page A4 output, scalar story metadata (VaSelect
  option-object leak fixed), markdown protocol via `marked` (d.ts shim),
  light-palette exports; dark mode: tokenised workspace surfaces, flow
  canvas paletted via `flowTheme` (guarded dataPipes fields + CSS pane
  override — dataPipes repaints its wrapper inline per render), mobile
  toolbar fit, agent-pane chip strips via new `--dc-surface-light`
  /`--dc-accent` tokens, dark `--dc-border` lifted to `#44474d`. Tests:
  new flowTheme/storyPrint suites + updated designOps protocol test;
  suite 389 passed / 6 skipped, vue-tsc clean, headless chromium
  pagination smoke in `/tmp/opencode/print-replica/`. Owner verified dark
  mode (3 rounds) + print pass; residual: item 10.
- **2026-12-17 — lint tooling decision**: stay without eslint. The dead
  Vue-CLI-era `.eslintrc.js` is deleted (nothing referenced it);
  `noUnusedLocals/noUnusedParameters` triage found 175 errors → see
  item 1. Verification gate remains `vue-tsc --noEmit` + vitest.
- **2026-12-17 — xlsxreader 0.2.0 alignment**: shipped as OpenSpec
  change `align-loadexcel-empty-strip` (loader dropEmpty/report removed,
  tests pin strip semantics, recipes/docs synced).

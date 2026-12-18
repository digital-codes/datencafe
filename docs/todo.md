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

## 10a. Mobile pane polish (owner device feedback 2026-12-18)

- **Pane height**: the 75vh/75% dual cap fit neither device (iOS slightly
  large, Android starved) — the ≤996 `.columns` now FLEX-FILLS the real
  space between the tab row and the page end (min-height 300px floor,
  margin-bottom .5rem); both devices self-correct, no vh/% guessing.
  Pending owner confirmation on both devices.
- **Agent pane header simplification**: the robot symbol toggles the drawer
  (dedicated button), the ▾/▴ arrow, the `direkt`/`Einzel-Prüfung` mode chip
  and the `Schritt zurück` undo chip are REMOVED — undo runs through the
  model (`revertDesign` tool; the change journal/undo history stays intact
  for that). `UserStore.expert` itself remains (expert option filtering).
- **Pinned preview + peek dialog below the tabs**: BOTH floating panels
  overlapped the switch-tab row on mobile — and their z-indexes are trapped
  in the flow/chart pane stacking contexts (mobile panes get z-index 2/3,
  the tab row sits at plane 5), so they can never paint above the tabs.
  On ≤996px both now start at 165px (below title bar + tab row = top of
  the work pane): chart `.focus1` (DanfoPlot) and the peek dialog
  (PeekDialog, verified via CDP — panelTop 165 vs tabBottom 143,
  elementFromPoint no longer returns the tab).

## 10b. iOS max-width media queries dead on the old iPhone (mystery)

- **Evidence (tmp/signal-2026-12-18-19-11-19-657_002.jpg, iPhone SE,
  offline Safari)**: on the SAME page `min-width` media matched
  (secondary header row visible) while BOTH `max-width` blocks failed
  (WorkPage ≤996 pane overlay not applied → panes side-by-side 58/42;
  Title row hide-sm-down ≤576 not applied → title text visible). Both
  switch buttons visible imply width <992, which forces the ≤996 block to
  match — contradiction on-device.
- **Mitigation shipped** (not a root-cause fix): JS-driven
  `body[data-mobile-panes]` attribute (runtime resize check, attribute
  selectors are universal) forces the identical pane-overlay layout; also
  `html.dark` background + safe-area body padding for translucent iOS bars,
  and a ≤400px titlebar row fix.
- **Revisit**: capture the iOS version (`settings → general → about`), try
  disabling "Request Desktop Website" per site, and dump
  `navigator.userAgent`; if the attribute fallback also misbehaves, suspect
  the SW-served shell mix (cache version pinning) rather than CSS parsing.

## 10. Revisit in-browser LLM assist (when device debugging exists)

- **What** (owner decision 2026-12-18): the local-LLM assist option was
  implemented (add-local-engine-assist) and REMOVED after device findings —
  do not reimplement before on-device debugging exists (e.g. vconsole-style
  log capture on the phone).
- **Tested (device rounds, evidence in docs/agent-assistant.md)**:
  builtin Prompt API absent on available Chromiums; WebGPU (web-llm) dies
  repeatedly on Android even at 0.5B (GPU device loss, mapAsync fingerprints,
  reload+window-size hardening all tried) and on an Intel notebook in Edge
  it keeps the GPU busy for a while then silently resets (no error message
  reaches the app); wllama WASM loads reliably (bartowski Qwen2.5-0.5B
  Q4_K_M 379 MB, OPFS resume, n_ctx 1024 with an explain-only prompt that
  fit) — answers in complete German sentences, but mostly hallucinated.
- **Revisit candidates**: bigger local model (1.5B+) on desktop via wllama;
  hosted IONOS endpoint behind a READ-ONLY no-login explain page; capture
  device logs first.

## 10. Installed-app device pass: popovers + toolbar + dark glance

- **What remains (2026-12-18, after `fix-mobile-vertical-layout`)**: the
  on-device confirmation on iPhone SE (iOS 14, 375x667) that the fixed
  layout behaves as in the emulation — walk every popover type (incl. one
  large processing element with many options and its inner select lists),
  ten toolbar icons tappable light + dark, tab switch pair, prerelease
  banner gone. Implementation was verified via chromium-CDP emulation at
  320/375/700 px (evidence `/tmp/opencode/mobile-final-*` and
  `mobile-after-*`; suite 406 passed / 6 skipped, vue-tsc clean) — only the
  real-device walk and the dark-mode glance are owner work.
- **How to resume**: deploy the fresh `datencafe-web-dist.zip`, open once
  online (SW updates to `datencafe-shell-v2`, start icon alias to /info),
  then walk the checklist; strike the item with a note.

- **2026-12-18 — mobile portrait layout (former items 10/11)**: shipped as
  OpenSpec change `fix-mobile-vertical-layout` (archived
  `2026-12-18-fix-mobile-vertical-layout`). Popover containment
  (`stick-to-edges` on 11 dropdowns incl. toolbar/node-add; NodesPopover
  max-width idiom on 8 popovers; overflow clip -> scroll + mobile height
  cap; inner selects rely on Vuestic flip/size defaults), toolbar-sm fit
  root cause = Vuestic button min-width (now 0 + content padding, margins
  replace flex-gap), owner <=996px shell (columns 75vh/94vw + margins,
  flowArea/chartArea 100%), full-width active-tab switch pair, prerelease
  banner off (`provide('prerelease', false)`), PWA start `/index.html`
  router alias + logo precached (SW v2). Mobile-shell spec gained the two
  usability requirements. Residual: item 10 (device walk + dark glance).

## DONE records

- **2026-12-18 — local-LLM assist removed**: implemented as an experiment in
  `add-local-engine-assist`, removed end-to-end after device findings; what
  was tested + revisit candidates live in docs/agent-assistant.md
  ("No-login in-browser engine: tested and removed") and in the revisit
  item above (item 10).
- **2026-12-18 — LoadExcel sheet select**: shipped as
  `fix-loadexcel-sheet-options` — the loaded workbook's worksheet names are
  offered as a select in the config dialog (blank = first-sheet fallback,
  stale value → first sheet, text fallback without a workbook); verified on
  the two-sheet fixture; the Bruchsal 6-sheet workbook (tmp/example) follows
  the same path.

- **2026-12-18 — installed-app start "?" icon** (owner Android report):
  root-caused during `fix-mobile-vertical-layout` — start_url `/index.html`
  had no router entry → `routeInfo` question fallback; fixed by router alias
  `/index.html -> /info` + title-bar logo precached (SW cache v2). No doc
  updates needed (README PWA section unaffected).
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

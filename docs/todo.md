# Project todo — unfinished items

> Working list of open, project-level items that are real but not urgent
> (hand-off leftovers, pending verifications, follow-up changes). Checked
> by the agent on every session start (see root `AGENTS.md`): if this
> list is non-empty, ask the user whether to handle items. Every
> completed change must sync this list before archiving (strike items or
> update their state). Newest evidence/commands per item; keep entries
> thorough enough to resume cold. Never report "done" with a stale list.

## 15. Follow-up fixes from the node-function review (owner solutions,
   2026-12-19)

Source: the **Solution** lines in `docs/node-function-review.md` ("Code
observations" 1-10). Nothing of this is implemented yet. Candidate packaging:
one OpenSpec change for the catalog-info texts, one for the loader/error
fixes; natural next session.

- **1-3 — catalog info text corrections (en + de, nodeTypes.json)**:
  randomgen drop the "(seed option)" claim; kmeanscluster drop the "adds a
  cluster label column" claim; histoplot replace the "column ... bins
  option" wording with the real `xaxis` select + automatic Freedman-Diaconis
  binning (cap 50). Sync `docs/agent-assistant.md` if it repeats any claim;
  recipes unaffected.
- **4 — LoadGeo.ts:130 validity check**: inverted check
  (`!(includes("type")) && data.type == "FeatureCollection"`) → standard
  error handling (refuse non-FeatureCollection JSON with the alert + node
  warning, matching LoadJson's URL-path refusal shape).
- **5 — manual bridge fix (owner: "currently does not work at all")**: remove
  the loader-side duplicate `URLOADPREFIX` emits (LoadCsv.ts:114,
  LoadJson.ts:90, LoadText.ts:111, LoadGeo.ts:100) — `DcNode.fetchFile`
  step 3 already emits `{id, url}` (DcNode.ts:382); verify the handler path
  (`WorkFlow.vue openIframe`, `url == ""` guard misses `undefined`), ensure
  the download link is actually clicked and show a hint to use the upload
  feature on the node with the suggested bridge filename
  (`bridgeName(nodeId, url)`).
- **6 — LoadExcel upload `onerror`** (LoadExcel.ts:264-278): add the error
  handler so a read error resolves visibly instead of a pending promise.
- **7 — RealTime** (DECIDED no-op): leave as is — depends on the server
  implementation.
- **8 — DataInfo fill option** (DataInfo.ts:31-44, 79-82): store the
  configured value in `.current` like every other class, and fill NAs with
  the GIVEN value, not zero — owner clarified 2026-12-19: the value is the
  fill value (4 → empty cells become 4), so compute must be
  `df.fillNA(<configured number>)`. Keep `0` as the off/default state (the
  current test is `value != "0"`, and stored designs rely on 0 = no fill);
  widen/remove the current `min:"0" max:"1"` bounds for larger fill values;
  "fix target column" per owner is otherwise uninterpreted — confirm during
  apply (candidate meanings: the `.value`→`.current` target, or which
  columns the stats target). NOTE: recipe `dataset-stats-table` (en/de) and
  the `function` text of `datainfo` currently instruct `{fillna: 1}` → NA
  becomes 0 — both must be updated to the fill-with-given-value semantics
  in the same change.
- **9 — LoadJson upload refusal**: `.geojson` uploads reject immediately with
  the use-loadgeo hint (currently only the URL path refuses; upload path
  LoadJson.ts:126-150).
- **10 — delete unused class stubs**: `src/classes/ScalarMath.ts`,
  `SelCell.ts`, `SelCols.ts`, `SetValue.ts` (SetValue has no catalog entry at
  all) — check `SelCellByFeature.ts`/`SelCellByIndex.ts` (same 29-line stub
  shape) for reachability before deleting; `mkClassList.py`/
  `generateClassList.mjs` may reference them.
- **Acceptance**: per-fix tests where seams exist (bridge emit shape,
  LoadJson upload refusal, DataInfo current); `npx vue-tsc --noEmit` +
  `npx vitest run` green; catalog info language synced de/en.

## 16. Story rebuild story-tpKa1 with the live agent — DONE 2026-12-19

- **Result**: `public/assets/stories/story-tpKa1-v2.json` saved and
  round-trip verified (fresh page, design import: 22 nodes rebuild, every
  node carries data; corrected 2026-12-19 evening: the first export was
  incomplete — dangling N9 tableplot, missing aggregate-view charts and the
  three legacy table views; completed and re-verified: all 405 aggregate
  (Stadtteil,Jahr) sums match the arithmetic sum over the four CSVs exactly,
  derived Fläche/Person checks (11015/605=18.21), selrows branch holds only
  Innenstadt-Ost, the Stadtteily column is dropped, no dangling nodes). Functionally equivalent to the legacy story with
  up-to-date nodes: 4 loaders -> addrows chain -> aggvalues (Stadtteil+Jahr
  Group, Sum Personen/m/w, 405 key rows) -> tableplot/barplot/lineplot;
  joindata (Stadtteil First, Jahr Second, inner) + dfmath derived
  "Fläche/Person" (replaces the legacy addcols arithmetic, removed
  meanwhile); grpitems -> selrows (Innenstadt-Ost) -> renamecols (Stadtteil
  dropped) -> barplot/lineplot. Shared agent/operator build: agents built
  the stack+agg+charts+join+branch shape; the correction round (join key
  role, dfmath operands) was agent-applied; the 4th loader chain, the
  Stadtteil drop and chart x-axes were applied operator-side via the sink
  after the model stalled at its budget.
- **Harness fixes shipped in this session**: loop guard
  `add-agent-loop-guard` applied BEFORE the run (6/6; live run 0 false
  positives) and the catalog anchor 24-entry slice replaced by an
  18000-char budget-over-all-classes (`agent.ts catalogAnchor`) after the
  model planned `selrows`/`dfmath` as "non-existent" (they were sliced
  out). Full suite 474/6, vue-tsc clean.
- **NEW harness gap (follow-up candidates, not yet specced)**:
  (a) SALVO-CAP RECOVERY — multi-call salvos are silently capped ("skipped:
  send ONE tool call per turn"); a small model never re-issues the dropped
  configure steps, so builds silently starve downstream ("no options yet").
  Candidate: actionable skip text + repeat-encouragement trace or a
  build-stage enforcement; (b) mid-run topic drift (the model invented
  portal datasets/URLs — the provenance gate + tool-error stop CONTAINED
  it, but user-message fences "no portal search, no invented urls" were
  needed; a stronger build-stage fence could go into the prompts);
  (c) plan-card dependency on history trimming: the plan steps must be
  re-quoted in the approval message once the plan text left the trimmed
  history — candidates: keep the pending plan text pinned to the wire until
  consumed.
- **Environment left running for inspection**: vite dev :4601, php -S :9000
  (deployment config.ini REMOTE deepinfra Qwen4-35B); login remote (user
  role). Harness scripts in /tmp/opencode/storyagent*.mjs; state dumps +
  report in /tmp/opencode/story3*.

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

- **What remains (2026-12-19, after `fix-mobile-vertical-layout`,
  `fix-touch-drag-and-edge-routing` and
  `fix-mobile-select-and-port-choice`)**: the on-device confirmation sets
  for the fixed layout. **Android: CONFIRMED by the owner 2026-12-19**
  ("todo 10 topics work on android") — drag, fan-out wires, picker
  labels and the port widget behave as verified in emulation — the
  Android part of the walk is settled; strike the per-topic checks
  against an Android note when closing the item. **iPhone SE / Safari
  (iOS 14, 375x667): PENDING owner walk** — same checklist, incl. the
  dark-mode glance: every popover type (incl. one large processing
  element with many options and its inner select lists), ten toolbar
  icons tappable light + dark, tab switch pair, prerelease banner gone,
  plus (a) a node touch-drag completes; (b) parallel same-pair wires
  render as separated curves with individually tappable edge menus;
  (c) node picker rows show the short class names at phone width;
  (d) the port-choice widget on a two-port drop appears after the drop,
  stays open, and both Port A/B and Abbrechen work end-to-end.
  Implementation verified via chromium-CDP emulation (evidence
  `/tmp/opencode/touch-*.png`, `/tmp/opencode/port-*.png`; suite 411
  passed / 6 skipped, vue-tsc clean) — remaining owner work: the iPhone
  walk + dark-mode glance.
- **How to resume**: deploy the fresh `datencafe-web-dist.zip`, open once
  online (SW updates to `datencafe-shell-v2`, start icon alias to /info),
  then walk the checklist; strike the item with a note. iOS-only
  weirdness gets cross-checked against item 10b (max-width media-query
  mystery) before debugging layout code.

## 12. dataPipes upstream: icon smoothing for the workpane (owner report)

- **What (2026-12-19)**: widget icons on the flow canvas render poor/
  pixelated on the workpane while PNG/PDF exports look fine. Root cause:
  all widget PNGs are 288x288 (no hi-res thumbnails; sources are the SVG
  symbols in src/assets/widgets), and dataPipes `drawNode` draws them with
  a single `ctx.drawImage` without setting `imageSmoothingQuality`
  (browsers default to 'low' — a ~12x one-step bilinear downscale to the
  ~35 device-px icon size jaggies). Exports sample close to source scale,
  so they look fine.
- **Owner hypothesis (2026-12-19)**: the poor workpane resolution may
  relate to canvas scaling and node initialisation in the dataPipes
  library (icon draw path vs viewport/device-pixel scaling), not only to
  smoothing quality — check both angles: (a) `imageSmoothingQuality`
  before `drawImage`, (b) per-node icon decode/cache during node init
  drawing with the viewport transform applied early.
- **How to resume**: in the dataPipes repo try
  `ctx.imageSmoothingQuality = "high"` before the icon `drawImage` (or a
  pre-scale pass through an offscreen canvas for large ratios), and
  audit the node-init render path for icon size/viewport handling;
  release with the next version, bump the datencafe pin; verify by
  screenshot comparison at 375px and desktop zoom levels.
- **Acceptance**: canvas node icons visibly crisp at DPR 2/zoomed view;
  exports unchanged; flowTheme/light-export paths unaffected.

## 13. Chromium print-replica cosmetics: scroll arrows + trailing blank page (from improve-pdf-table-and-datainfo-stats)

- **What (2026-12-19, found during the specimen PDF run,
  `/tmp/opencode/pdf-proposal/after-*.png`)**: headless-chromium print of the
  story shows two small scroll-arrow triangles top-right on every page and
  ◀▶ arrows flanking the printed table (some shell/scrollbar chrome from the
  workspace leaks into print), plus one trailing blank page (last
  `article { page-break-after: always }`). Both are pre-existing print
  cosmetics, unrelated to the table styling; the owner's browser is Firefox.
- **How to resume**: get the owner's next Firefox print of a table story;
  if the artifacts appear there too, small follow-up — hide the offending
  fixed/scroll chrome under the print media block and drop the trailing
  blank (e.g. `article:last-of-type { page-break-after: auto }`). Evidence:
  `after-1/6/7.png`.
- **Acceptance**: print replica without arrows/blank page; tables and
  pagination unchanged; suite green.

## 11. Gesture-context wire freeze (pre-existing, investigate)
- **What (2026-12-18, during `fix-mobile-select-and-port-choice`
  verification)**: when an edge wire (`wireEdge`, journal + port listeners
  + `applyEdgeStyles`) executes INSIDE the canvas pointerup gesture that
  delivers the drop — i.e. the pointer is still captured from a canvas
  press — the second such wire to the same node pair wedges the page main
  thread irrecoverably (every `Runtime.evaluate('1+1')` times out; reload
  is the only way out). Points established:
  - Reproduces headless (CDP, chromium 158) with mouse at 1280px and
    touch at 375px; deterministic on the second same-pair connect.
  - First same-pair wire via the port widget's Pick button (not a gesture
    context): healthy. Single-port auto-wire from a gesture context
    (gpcopy): healthy. Split gestures (release before re-press): healthy.
  - LOWER-LEVEL triggers unproven; suspects: journal/connect +
    `applyEdgeStyles` re-render + the 0.3.0 fan-out curve rendering
    interplay (freeze needs an existing same-pair edge).
  - **Not caused by this session's changes**: reproduced with
    `WorkFlow.vue` reverted via `git stash` (only touch CSS + dataPipes
    0.3.0 present).
  - Real-user reachability on devices is OPEN: the freeze needs a canvas
    press → menu action → release-on-target in ONE gesture; users go
    through the ctx-menu button (separate gestures), yet a real tap on
    the target ALSO wires inside its pointerup — needs the device walk.
- **How to resume**: harness `/tmp/opencode/freeze.mjs` (mouse variant,
  bisected stages) and `/tmp/opencode/portchoice.mjs` (touch variant,
  first connect healthy); freeze reproduction = second continuous connect
  in `freeze.mjs`. Bisect `wireEdge` (`src/components/WorkFlow.vue`) →
  `journal.recordConnect` / `applyEdgeStyles` / dataPipes render path.
- **Acceptance**: deterministic reproducer inside vitest or a minimal
  CDP script; root cause fixed or library interaction isolated; suite
  green.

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

- **2026-12-19 — node `function` descriptions + loop guard + story-tpKa1-v2
  (three delivers, archived)**:

  1. OpenSpec `add-node-function-descriptions` (archived
     `2026-12-19-add-node-function-descriptions`): 30 implemented classes in
     nodeTypes.json carry English `function` texts (pandas/SQL/NumPy
     operational style, verified against class implementations + popovers);
     digest bound `boundCatalogFunction` (280) + `fn:` in getCatalog/anchor;
     prompts en/de + recipes en/de aligned; docs/agent-assistant.md +
     README + docs/node-function-review.md (owner Solutions recorded →
     follow-ups = item 15). agent-assistant spec synced (Catalog fidelity
     modified + 3 added requirements).
  2. OpenSpec `add-agent-loop-guard` (archived
     `2026-12-19-add-agent-loop-guard`): designFingerprint + writeGate/
     progressStep in the agent loop; no-progress refusal (>3 unchanged-
     design writes) + A→B→A oscillation stop; config
     maxNoProgressWrites/maxStateCycles (prompts en/de = 3/1); agent-assistant
     spec synced (Small-model run discipline modified + 1 added requirement).
     Live verification run: 0 false positives.
  3. Story rebuild of legacy story-tpKa1 with current nodes: committed as
     `public/assets/stories/story-tpKa1.json` (owner replaced the broken
     original with the corrected build, byte-identical to the session's
     story-tpKa1-v2; 22 nodes/edges, no danglers; 405 aggregate sums ==
     arithmetic sum over the 4 CSVs; dfmath Fläche/Person; selrows branch
     w/ drop; details in item 16).
  Harness fixes during the verification: catalog anchor budget (all classes,
  18000 chars) replacing the stale 24-entry slice (model planned selrows/
  dfmath as non-existent). Gates: vue-tsc clean, suite 474 passed / 6 skipped.


- **2026-12-19 — node `function` descriptions for the agent catalog**:
  implemented as OpenSpec change `add-node-function-descriptions` (apply
  complete, owner review of `docs/node-function-review.md` pending before
  archive — item 14). 30 implemented classes carry an English `function`
  text in `src/assets/nodes/nodeTypes.json` (per-class verification against
  class implementation + popover option descriptors); `boundCatalogFunction`
  (280-char digest bound) + `catalogLine` carry `fn:` into the getCatalog
  digest and NODE CATALOG anchor (anchor-size test cap 22000, actual ~13.7k);
  prompts en/de direct the model to the fn: text; recipes en/de claims
  corrected (pointmap options, randomgen tick-replacement/no seed, datainfo
  stats-frame output, addrows no schema check, addcols defer-not-abort);
  new tests/nodeTypesFunction.test.ts (schema + digest bounds);
  tests/agentRecipes.test.ts "NO options" assertion updated to the corrected
  wording. Docs: agent-assistant.md + README agent section + review doc.
  Suite 465 passed / 6 skipped, vue-tsc clean.

- **2026-12-19 — text NLP nodes (loadtext → bagofwords → wordcloud)**:
  shipped as OpenSpec change `add-text-nlp-nodes` (archived
  `openspec/changes/archive/2026-12-19-add-text-nlp-nodes`). `LoadText`
  (TextFile.png, URL bytes via new TestFetch `text` type + upload .txt):
  one `line` column, non-empty lines only, umlaut-safe decode (strict
  UTF-8 → windows-1252 fallback, `src/services/textDecode.ts`); `BagOfWords`
  (one corpus join, unicode-letter tokenizer, word+count desc, **optional
  port B stopwords** one-per-row, same normalization, recomputes on either
  republish); `WordCloud` display (vendored MIT wordcloud2.js @ commit
  bce0709, ES-module wrap only, `src/vendor/wordcloud2.ts`; polar-rectangle
  shape callback; gridSize 9 + per-word theme palette for owner
  gap/contrast round; dark-mode + keep-alive-print-trip re-draws via body
  MutationObserver, pane ResizeObserver, WorkPage `onActivated`
  `dc-work-activated`; PNG export from canvas). Specs synced: data-engine
  +4 requirements (text loader, encoding fallback, bag of words, stopword
  input), visualization +2 (word cloud display, image export). Docs synced:
  README (Text Pipeline node list, wordcloud2 attribution, Viz section),
  agent-assistant (capability table + text-pipeline reminders). Tests:
  tests/loadText / bagOfWords / wordCloud (26 new); suite 460 passed /
  6 skipped, vue-tsc clean, npm audit 0. Live CDP evidence: 11/11 smoke
  PASS incl. URL loads of sampleText.txt (UTF-8) + sampleText-1252.txt
  (umlauts, no mojibake), stopword live filter
  (/tmp/opencode/textnlp-*.png, textnlp-results.json,
  textnlp-stopword-results.json, textnlp-pdfround.mjs dark/keep-alive
  checks). Fixtures: public/data/sampleText-1252.txt on purpose (README
  documents it); stopword lists are the owner's staged
  stopwords_en.txt/stopwords_de.txt. Residual: none on this change; node
  icons not re-painted hi-res (pre-existing item 12 unaffected).
- **2026-12-19 — story-PDF table styling + DataInfo median/deciles + dev-HMR
  workspace reset**: shipped as OpenSpec change `improve-pdf-table-and-datainfo-stats`
  (archived `openspec/changes/archive/2026-12-19-improve-pdf-table-and-datainfo-stats`).
  Print stylesheet styles the copied `.dcDataTable` markup on PrintPage
  (borders/shaded header/bold label column, fixed light palette — owner
  specimen tmp/Daten.Cafe.pdf N3 text dump fixed); DataInfo describe rows
  reordered to owner spec `count, mean, std, median, min, max, 10%, 25%,
  75%, 90%` (unit-verified interpolation values, NaN rows for string cols);
  dev-only HMR boundary on WorkFlow.vue + WorkPage.vue reloads the page so
  netlist singletons and both panes reset (live CDP: navType "reload").
  Spec sync: app-shell +2 requirements (styled table display sections, dev
  HMR reset), data-engine +1 (describe statistics include median and
  deciles); docs synced (nodeTypes datainfo info de/en, agent-recipe
  dataset-stats-table summaries de/en). Tests: tests/dataInfo.test.ts,
  tests/hmrReset.test.ts, storyPrint extensions; suite 434 passed / 6
  skipped, vue-tsc clean, npm audit 0 vulnerabilities. Real-app specimen
  PDF: /tmp/opencode/pdf-proposal/ (styled table verified). Residual: item 13
  (chromium print scroll arrows + trailing blank page, pre-existing);
  owner Firefox print pass pending as usual.
- **2026-12-19 — DfOps compact widget revision (owner UI review)**: the
  21-control mode-gated form replaced by a resolved-state model (primary
  column + OPTIONAL second column with "(none)"; second chosen -> 2-col
  operator, else conversion (to-number/to-string/round/floor/ceil) or
  scalar math; 18 controls), top Close button on CfgMixedPopover (tall
  popovers stay closable — verified `Schliessen` at y=88 at 375px), and
  the owner's pass-through rule: conversions land in their own column
  (`COL1_round` etc., sources unmodified — the original in-place `round`
  proposal silently integer-ified COL1, fixed), lines 2/3 park via the
  empty primary (1..3 operations). Verified in-app: peek shows COL1 +
  COL2 unmodified + COL1_div_COL2 + COL1_mul_2 + COL1_round
  (/tmp/opencode/dfops-peek-375.png); suite 426 passed / 6 skipped,
  vue-tsc clean.
- **2026-12-19 — DfOps node + AddCols merge-only (archived)**:
  OpenSpec change `add-dfops-pandas-style` implemented end to end:
  `src/classes/DfMath.ts` = `DfOps` (catalog entry `dfmath`, thumb
  `FeatureConstructor.png`, expert mode — owner packaging), three guided
  operation lines with proposal prefills and dirty-flag target names
  (verified: `COL1_div_COL2`/`COL1_mul_2` derived in the app path, peek
  evidence `/tmp/opencode/dfops-peek-375.png`), cold-start rebuild via
  the `prepareOptions` hook discovered in e2e (popover never opens
  empty — N2STATE len-0 race documented in design decision 7),
  `AddCols` reduced to Ignore/Only-A/Only-B/Append with the verified
  `restoreCurrents` legacy fallback. Tests: tests/dfOps.test.ts 11
  passed incl. cold start; suite 422 passed / 6 skipped, vue-tsc clean;
  popover fit at 375px (18 controls in-viewport, `/tmp/opencode/dfops-popover-375.png`).
Archived as `openspec/changes/archive/2026-12-19-add-dfops-pandas-style` with
the data-engine spec synced (derived-column lines + merge-only AddCols);
final suite 426 passed / 6 skipped, vue-tsc clean.

- **2026-12-19 — touch drag + parallel edges**: shipped as OpenSpec change
  `fix-touch-drag-and-edge-routing` (assets: app-side `touch-action: none`
  + callout suppression on `.pipeline-canvas`, dataPipes 0.3.0 upstream
  — shared `edgeGeometry.ts`, same-pair edge fan-out as separated curves,
  hit-test + label/arrow on the curve, straight single edges pixel-
  identical to 0.2.2 —, pin `~0.2.2` → `~0.3.0`). Evidence: CDP touch
  A/B (`pointercancel` with auto vs full drag with none owner decision on
  scope: third-node crossings stay a manual "move the node" situation),
  parity renders `/tmp/opencode/parity-*.png`, touch evidence
  `/tmp/opencode/touch-*.png`; suite 411/6 clean. Residual: device-walk
  confirmations folded into item 10 (a, b).
- **2026-12-19 — mobile node picker labels + port choice widget**: shipped
  as OpenSpec change `fix-mobile-select-and-port-choice` (`hide-sm-down`
  off the NodeSel short-name labels; port-choice widget = distinct step:
  `close-on-click-outside: false`, Cancel button (`flow.select.cancel`),
  `openInputSel` deferred ~350ms past the drop tap's synthesized click).
  CDP evidence: labels visible at 375px (`/tmp/opencode/nodelabels.mjs`),
  widget opens late → stays ≥1.6s, survives background tap, pick wires
  e1-A, Cancel wires nothing (`/tmp/opencode/portchoice.mjs`,
  `canceltest.mjs`, `/tmp/opencode/port-*.png`); suite 411/6 clean.
  Residual: device-walk confirmations folded into item 10 (c, d); the
  freeze found during verification is item 11 (pre-existing, see there).

- **2026-12-18 — mobile pane polish round (former item 10a)**: owner-
  confirmed fixed on device ("pane display ok on ios", "preview position
  fixed", Android height balance accepted). Shipped: ≤996 pane flex-fill
  height (real-space, min 300px), robot-toggle agent pane header (arrow/
  mode-chip/undo-chip removed, model-driven undo via revertDesign),
  pinned chart preview + peek dialog moved below the tab row (stacking-
  context trap measured via CDP), iOS safe-area + html.dark background +
  ≤400px titlebar row, JS data-mobile-panes fallback for the dead
  max-width media queries. Residual: item 10b (media mystery) parked.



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

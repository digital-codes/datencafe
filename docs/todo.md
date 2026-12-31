# Project todo — unfinished items

> Working list of open, project-level items that are real but not urgent
> (hand-off leftovers, pending verifications, follow-up changes). Checked
> by the agent on every session start (see root `AGENTS.md`): if this
> list is non-empty, ask the user whether to handle items. Every
> completed change must sync this list before archiving (strike items or
> update their state). Newest evidence/commands per item; keep entries
> thorough enough to resume cold. Never report "done" with a stale list.

## 18b. improve-agent-mistral-loop-english-prompts — APPLIED + ARCHIVED 2026-12-21

- **What (proposed + applied 2026-12-21, owner decisions in the change Q&A)**:
  after the mistral wire fix the tool loop still degraded the 12:07
  AlterPyramide session (salvo waste, `get_state` unknown-tool, mid-URL
  char-cut of the 25-resource get_dataset answer, >180 s reasoning hangs,
  "no tools" degeneration after the tools-flip fallback). The change
  hardens the loop and fixes the model language: English-only model-facing
  prompts (system/stages/tools/cards/recipes/model catalog; de file keeps
  only user-facing texts), answer language fixed by the app setting
  (`Write your final answers in German/English.` suffix), read-tool salvo
  (default 3/turn) with writes one-per-turn, actionable skip note,
  unknown-tool notice naming the registry, text-only fallback note,
  compact GENERIC dataset envelope with numeric `from`/`count` pagination
  (count bounds only, no char truncation anywhere on tool results),
  harness messages from templates with no verbatim counts, and the relay
  `reasoning_effort` knob (mistral urls only, enum-validated).
- **Applied**: all code+test tasks of tasks.md; gates: vue-tsc clean,
  vitest 570 passed / 7 skipped; new tests tests/agentLoopHardened.test.ts
  (6) + tests/datasetEnvelope.test.ts (4); relay knob verified in the
  /tmp/opencode/mistral-relay wire-capture sandbox (4 scenarios: mistral
  low, invalid value omitted, no key omitted, deepinfra url never sees the
  field) + one LIVE mistral call with reasoning_effort=low (4xx-free,
  0.7 s).
- **Cap-debug scope decision (owner: "previewing 5 rows is not
  clipping")**: the by-design bounded preview (spec ≤10 items / ≤5 rows,
  geo features 5) no longer alerts — cap alerts mark clipping/events that
  CUT content (wire trim, digest bounds, page caps, truncate, budget
  stop, relay size caps), not the read-context contract.

- **reduce-agent-read-redundancy — ARCHIVED 2026-12-22** (applied +
  spec synced + docs crosschecked; deployment of the frontend rebuild
  to production still pending at deploy time): read-only loop closure for the 11:41 nano session evidence. Applied: per-run unchanged-design read budget (maxUnchangedReads
  4, writes reset), cached once-per-class getCatalog contracts with the
  contractReady refusal, slim journal-free getState (labels/types/sigs/
  specs/journal out of the model answer), context 45000/8 with active
  eviction, revertDesign retired from the model surface (15 tools;
  chat reverts ride precise removeNode/removeEdge by id/name; the
  toolbar journal/undo untouched), harness-refreshed slim state
  snapshot on design deltas (fingerprint-extended statusDirty, one
  hidden message per delta, read-budget reset). New
  tests/readRedundancy.test.ts (5); gates: vue-tsc clean, vitest
  593/7, story smoke 22/22. Deployment: frontend rebuild only (relay
  untouched). Dev-server LIVE observation of the hardened loop done
  2026-12-22 (school-pyramid supervision, docs/agent-assistant.md
  run-discipline section + todo item 28) — the production frontend
  rebuild/redeploy + the post-deploy evidence note (task 3.4) remain.
  Spec synced 2026-12-22 (agent-assistant Operation history and revert /
  Small-model run discipline / Bounded context and budget MODIFIED;
  validate 14 passed / 0 failed). Docs crosscheck DONE 2026-12-22:
  agent-assistant.md stale revertDesign step + chat-loop paragraph fixed,
  tool registry 16 -> 15, debugStatus "journal tail" removed (code sends
  nodes+edges only), 60000-note gains the 45000 pointer; agent-tools.md
  already current (RETIRED marker, CACHED getCatalog, SLIM getState);
  phase-08/09 handovers left as dated history. Archive-time: the archive
  move + the live post-deploy evidence note (task 3.4's AFTER numbers).

- **npm upgrade blanket crash (npm 10.9.7 arborist bug, owner report
  2026-12-22)**: `Cannot read properties of null (reading 'edgesOut')`
  fires for `npm upgrade` / `npm update` (tree-wide) because `proj4`
  declares the OPTIONAL peer `geotiff: "*"` and no geotiff is installed —
  arborist's loadPeerSet hits a null node. NOT a project-tree error: the
  tree is consistent (npm ls clean, installs/resolves fine). Policy for
  this repo: versions are PINNED deliberately, do not blanket-upgrade —
  use targeted `npm install <pkg>@<ver>` (verified working) and
  `npm ci` to rebuild from the lockfile. A global npm 11 upgrade would
  also fix it but needs root (global prefix is root-owned).

- **POI-ignored diagnosis (deployment session 2026-12-22 17:23, "schulen"
  on karlsruhe)**: three stacked findings from the relay log + Postgres —
  (1) ROOT CAUSE of "points of interests ignored": the user's persisted
  STRUCTURED chip narrowed the DB-scope search
  (`agentTools.ts:534 raw.filter(isStructuredMime(row.mimetype))`) and
  the ka-tp "Points of Interest - Schulen" rows have EMPTY mimetype
  (dcaf.datasets: mimetype IS NULL for many ka-tp rows) -> isStructured
  Mime("") = false -> the 10 found POI rows were silently dropped to []
  — the model never saw them and drifted into live-portal searches
  (govdata UUIDs, Regensburg noise). (2) the explorative overview is
  broken: search with `facets=1` + empty query answers results=0 with NO
  facet counts (the search stage expects an overview). (3) the pending
  design-snapshot (1.7) fires per-turn deltas and even pushes an
  EMPTY-state snapshot on a fresh session — needs: skip empty-state
  snapshot, replace older snapshots in history, set the fingerprint
  baseline at run start. Follow-ups: (a) DB-scope structured narrowing
  must answer honestly when it drops EVERYTHING (echo the narrowing +
  count 0 + suggest removing the chip), (b) pgImport/__or agentTools
  fallback classification for empty-mimetype rows via the resource URL
  suffix (.geojson/.csv/...), (c) facets-overview must answer with facet
  counts on empty queries, (d) snapshot fixes above — candidates to fold
  into reduce-agent-read-redundancy (pending).

- **vite CVE-2026-140097 (critical, dev-server RCE) — PATCHED
  2026-12-22**: vite 8.4.2 -> 8.4.5 (pinned exact; @vitejs/plugin-vue and
  vitest dedupe the new version; gates green: vue-tsc, vitest 593/7,
  production build). Companion repos checked for the upgrade pass:
  dataPipes v0.4.0 (already the latest tag — carries the item-12 fix),
  dfLib v0.2.0 (latest), xlsxReader v0.2.0 (latest; the "0.2.3" tag seen
  in the first listing belonged to dfConverters). Dependency specifiers
  switched from `github:` to explicit `git+https://...git` (npm resolved
  github: via ssh, which has no key in this workspace); a global
  git-insteadOf https rewrite covers the ssh:// URLs npm still emits from
  the lockfile.

- **REGRESSION round (live fatal Shared::S_AGENT_ATTEMPT_MIN_BUDGET,
  owner 2026-12-22)**: the final pure-key regeneration had dropped group
  prefixes from the PHP bindings while call sites kept S_AGENT_* — php -l
  passes, the fatal only fires at runtime. Fixed: group prefixes RESTORED
  with a uniqueness guard (the generator now throws on duplicate names);
  ALL consumers re-mapped once via the generator-rule rename (old pure
  name -> SNAKE(group_key)); dataset-page and related/facet semantics
  verified. RUNTIME evidence now required for php changes: php -r
  constant asserts + the /tmp/opencode/mistral-relay php -S sandbox
  (200 through agentChat incl. the temperature-3051 retry; two mock
  captures: req1 temperature 0.5 -> req2 dropped).

- **Named-constants rule (owner, global) — APPLIED 2026-12-22**: no
  literal constants anywhere (any language); every value named in a
  project constants module; cross-language (PHP+TS) values derive from
  ONE source via codegen. Doing: global skill `named-constants` +
  AGENTS.md directive; this repo now has
  tools/constants/sharedConstants.json -> `npm run constants:gen` ->
  src/services/generatedConstants.ts (+ public/php/generatedConstants.php,
  dist synced) — 85 named constants. APPLIED in: agent.ts, designOps,
  agentTools, WorkFlow (incl. preview + pan + screen scalars), UserStore,
  TestFetch, urlProvenance, LoadGeo, PointMap, WordCloud, RandomGen,
  RealTime, DfMath, agentChat.php (limits/timeouts/cuts), genesisData.php
  (memory floor, refusals, pause), HTTP status codes in ALL php endpoints
  via S_HTTP_*. UI-STYLE decision (owner 2026-12-22): style-rendered
  literals belong in the project GLOBAL stylesheet, not TS constants —
  theme.css gained the --dc-space-* / --dc-control-box /
  --dc-popover-inset tokens and the repeating 48/20/10px shell/popover
  values migrated to them (TitleBar(2)/NodeSel/DataPage/AdvancedPage/
  InstructionsPage/DfPlot/StoryPopover/SettingsPopover/ImportPopover/
  LoginPage/WorkPage/InfoPage/StoryPage). plain CSS stays (SCSS would
  add a build dependency; media-query breakpoints cannot be var()).
  JS-runtime values (timings, canvas pitches, pan steps) are behaviour,
  not style — they stay in generatedConstants. Remaining literals:
  vendored wordcloud2 (untouched by design), one-off style-block px
  values (normal CSS), and canvas-layout constants already NAMED in
  flowLayout.ts.

- **DONE 2026-12-21 — items 12 + 21 + agent-tools reference**: item 12
  struck (dataPipes fixed upstream; pin ~0.4.0 already carries it);
  item 21 struck (config.yaml context rewritten: dataPipes canvas,
  TestFetch chain incl. routed bridge, danfo/tf paths removed, companion
  list = the real stack, agent-stack line); the functional reference
  docs/agent-tools.md added (16 tools, run-protocol guards, 8 recipes,
  plan execution, test map — references instead of verbatim copies).

- **Cap-triage round 2 (owner live report)**: pyramidplot fn 430 (>420)
  re-trimmed (388, assert kept this time); boundCatalogBrief (110) is a
  by-design clip — no alert (the detail contract rides the classid
  fetch); fn sweep clean. Detail-tier boundCatalogFunction alerts stay
  as the genuine tripwire.

- **Story smoke 22/22 (owner: "did you test with the stories?")**: the
  CDP harness storysmoke.mjs drove the REAL app: brief catalog anchor
  (<6000, no fn lines), getCatalog classid detail, label pair (stem
  default published), pyramidplot end-to-end through the real seams
  (mirrored echarts option verified + screenshot), plan-card
  removals (edge+node) on the live design, and the committed stories
  a4 / story-tpKa1 / story1 importing clean with zero page exceptions.
  Fix on the way: the loadcsv fn/info texts had lost the labelvalue
  wording (re-applied, bounds-checked; pins aligned). Visual: the
  rendered Pyramide screenshot (mirrored bars + per-bar labels,
  0-3 on top).
- **Two-tier model catalog (owner: anchor factor 3-5 smaller)**: brief
  digest lines only in the anchor + no-arg getCatalog (110-char info,
  no fn) — anchor cap 6000, measured ~4.6k; the full fn: contract per
  class rides getCatalog(classid) (prompts teach fetching the contract
  BEFORE configuring). Spec synced; suite green.

- **PyramidPlot display class (owner side add-on)**: mirrored horizontal
  bars per the tmp pyramid demo — pyramidplot registered end-to-end
  (factory/nodeTypes/port map/locales/tile), defaults = two last numeric
  columns (story: male/female) + category axis first-row-on-top; unit
  tests on the echarts option payload (3), node catalog floor 30.
- **Loader label pair (owner side-fix)**: label option = column NAME,
  labelvalue = optional explicit VALUE (empty = automatic file stem;
  visible + editable in the popover). Shared module loaderLabel.ts;
  wired into loadcsv + loadjson + loadtext + loadexcel (both publish
  paths; loadgeo = featureset, skip), catalog texts updated, data-engine
  spec synced, 5 new tests, excel pins updated.

- **Plan-card edge removals + intent-gated coverage (owner)**:
  removeEdge is a validated plan step (id or from/to, pre-write
  refusal on unknown references, symbol-aware endpoints); the coverage
  pin enforcement now checks the per-run "alle/intent" flag so leftover
  pins can never block unrelated plans (the "Coverage incomplete" stop
  on the summing run). Executor tests 14/14; spec synced.

- **Label-misuse guard (owner report: all 10 label values "the
  same")**: the loaders' label option text had received the per-file
  STEMS (option = column name; stems-as-names -> one constant column
  per file after the addrows stack). LoadCsv now refuses label == file
  stem with a captured warning (getState-visible, self-correct loop)
  and clear stale warnings on relabel; the loadcsv catalog texts spell
  out the contract (same short label on all loaders, value = automatic
  stem).

- **Plan-card removals (owner report "cannot remove nodes")**: the plan
  executor accepted only addNode/configureNode/connectNode, so a removal
  card got refused ("no usable tool call"). removeNode steps are now
  validated + executable plan steps (target = plan symbol or real
  design id; pre-write refusal naming the step), prompts teach card
  removals, spec synced; 4 executor tests green (576 -> 579).

- **Cap-debug second round (owner report: 2 remaining cap notes)**: the
  dedupe pane showed only the per-site FIRST offenders; behind them 12 fn
  texts (427-578) and 2 info texts (349/360) still exceeded the raised
  bounds. All 14 texts now compressed WITHIN their bounds with options,
  defaults, limits and warnings intact (aggvalues/bagofwords/dfmath/
  geocreate/joindata/kmeanscluster/linregress/loadexcel/pointmap/
  randomgen/realtime/selrows fn; joindata/selrows en info) — the sweep
  now runs cap-free: boundCatalogFunction/Info have nothing left to cut
  (tool digest ~15.9k). The cap alerts therefore stay quiet by default
  and would only fire on genuinely NEW over-long catalog texts.
- **Cap-debug optimization (same day, owner: "alert works: we have to
  optimize!")**: cap notes are now display-only (capNote flag, excluded
  from the model wire — the original notes-as-assistant-messages fed the
  model's injection-style confusion stream), pane dedupe per site with
  one run-end summary (`[cap] run summary: N repeat alert(s) at M
  site(s) suppressed — console.warn carries every occurrence`), and the
  real cuts got relief: boundCatalogFunction 280 -> 420, info 240 -> 300
  (the fn: texts are the planning contract; ~25/29 classes were cut at
  the old bound), catalogAnchor 18000 -> 24000 within the 60000 budget
  (tool digest ~17.3k, anchor ~17.6k).
- **Cap-debug alerting (owner request 2026-12-21)**: with config.ini
  `[DEBUG] debug=true` the relay echoes the flag and every capped/truncated
  surface alerts in the pane as `[cap] <code site> — <clip settings>`
  (wire trim, trimmedHistory replacement, stateAnchor slice, catalog
  anchor cap, budget stop, relay 4xx size caps, catalog digest bounds,
  getPreview rows, dataset page cap, truncate()). Implemented in
  src/services/capDebug.ts + agentChat.php echo; tests
  tests/agentCapDebug.test.ts (4); sandbox-verified echo (debug true and
  false).
- **Temperature-3051 first-call gate (2026-12-24, owner report "retry on
  each request")**: sandbox evidence — every relay request burned one
  guaranteed 3051 round-trip before the bounded retry (agent.log 222
  retry lines; each `request -> 3051 retry -> response`). Fix: the relay
  omits `temperature` upfront for known mistral-5* model ids (reasoning
  models refuse the field); non-reasoning mistral + deepinfra keep it.
  The 3051 retry stays as safety net for unknown reasoning ids reached
  by a config model chain. Synced: public/php/agentChat.php, dist copy,
  config.ini.example (both) + docs/agent-assistant.md "Temperature
  handling"; sandbox re-verified (/tmp/opencode/mistral-relay, port 4703
  upstream mock: A mistral-5-0-nano + temp -> 1 wire req WITHOUT
  temperature, no retry; B non-mistral-5 id on mistral url -> req1 temp,
  3051, req2 without temp, retry line; C deepinfra temp 0.5 stays on
  wire). The deployment app/deploy still runs the OLD agentChat.php —
  covered by the deploy follow-up (a) below.
- **Deployment follow-ups**: (a) pass the updated
  `public/php/agentChat.php` (+ `dist/php/config.ini.example`) to the
  server at next deploy; (b) owner may set `[REMOTE] reasoning_effort =
  low` in the deployment config.ini to cut the reasoning hangs (default
  unset); (c) dist/php/agentChat.php already synced; (d) the FRONT-END
  changes (English model surface, 60000 maxChars, loadcsv label texts,
  dataset envelope) need a REBUILD + redeploy of the static app before
  they are live (src/assets is vite-bundled — the deployed bundle still
  runs the pre-change client).
- **Live-session fixes folded in (2026-12-21 14:3x mistral run)**: wire
  budget 30000 -> 60000 (the 19k system block stripped the run to a few
  messages -> model restart loop, user's label instruction lost) and
  loadcsv catalog-text fidelity (label option id invisible through the
  digest bounds -> "cannot set label for loadcsv"); verified by new pins
  in tests/datasetEnvelope.test.ts. The label mechanism itself was already
  correct in code (tests/loaderLabel).
- **Owner feedback watch**: mistral-5 build discipline with English
  prompts + read salvo + low effort is the next live observation target
  (same dimensions as the 2026-12-19 eval record).

## 18. [REMOTE-TEST] mistral-5 evaluation (DONE 2026-12-19; relay shipped 2026-12-21)

- **Result**: both mistral candidates (mistral-5-0-nano, mistral-5-flash)
  tested against the REMOTE baseline `Qwen/Qwen4-35B-A3B` along the owner's
  three dimensions (recipes / node explanations de+en / story-shaped
  builds). Full record: `docs/model-eval-remote-test-2026-12-19.md`; all
  logs, transcripts and design captures in `/tmp/opencode/modeltest/`.
  Headline: explanations (nano: all 34 classes, zero hallucinated names)
  and plan/recipe phases are strong; BUILD-stage discipline is the weak
  side on the live wire (stalls/narration, flash wrong filter value in the
  harness); baseline Qwen harness 3/3 again.
- **RESOLVED 2026-12-21 (owner: "[REMOTE] -> mistral5-nano")**: the
  deployment `config.ini` `[REMOTE]` now serves
  `https://api.mistral.ai` (`mistral-5-0-nano`, alt `mistral-5-flash`), and
  the production relay `public/php/agentChat.php` (+ synced
  `dist/php/agentChat.php`) carries the four-part mistral-5 adaptation,
  gated on "mistral" in the url — message-order sanitizer (orphaned tool
  results dropped, salvo call ids flushed as synthetic `[skipped]` after
  the answered run, trailing plain assistant = `prefix: true`), tool-schema
  guard (php empty-map round-trip `properties: []` rebuilt to `{}`, empty
  `required` lists dropped), temperature-3051 bounded retry (chain then
  stays temperature-free), typed-block content normalization (text blocks
  joined, thinking dropped). Documented in `docs/agent-assistant.md`
  "Mistral REMOTE tier support (owner decision, 2026-12-21)". deepinfra
  `[REMOTE]` keeps the byte-for-byte historic wire.
- **Verification 2026-12-21**: php -l clean; wire-capture upstream sandbox
  (`/tmp/opencode/mistral-relay/`, harness `mkSandboxLiveConfig.php`) asserts
  sanitizer ordering (tool A1 then `[skipped]` A2 before the next user
  turn), orphan drop, `prefix: true`, `"properties":{}` + kept
  `"required":["url"]` + dropped empty `required` + preserved `items`,
  temperature retained for mistral but 3051 -> retry without (mock returns
  400/3051 first), and deepinfra regression (`properties: []`, orphan kept,
  no prefix, seed/random_seed). LIVE mistral (deployment url/key exchanged,
  15 real client tools): getCatalog tool-call round 200 through the fixed
  relay with the 3051 retry logged, plain-text answer content normalized
  from typed blocks to a plain string. NOTE: the deployed server php dir
  still needs this file on next deploy (repo + dist updated).
- **Reference-copy state corrected 2026-12-21**: the former "durable copy"
  `tools/agentChatRemoteTest.php` never contained the adaptation body (only
  the header + a stray `REMOTE-TEST` section read — the /tmp backups were
  reverted baselines too, the diff was lost at revert time and was
  reimplemented from the documented findings); its header now marks it
  OBSOLETE/SUPERSEDED by the production implementation.
- **Config note**: `users.csv`/config `config.ini` `[REMOTE-TEST]` section
  remains in the deployment (harmless unused; the relay branch for role
  `test` was never shipped). The minted role-`test` JWT maps into the
  REMOTE branch (Navigates the same adapted wire).

## 19. add-loader-utf8-normalization — DONE 2026-12-19 (applied + archived)

- **What**: all file loaders assert umlaut-safe UTF-8 on column names and
  cell values — bytes path via the existing `decodeText` (strict UTF-8 ->
  windows-1252 fallback), TestFetch byte contract for `csv`/`json`, upload
  paths switched to arrayBuffer; LoadExcel asserted unchanged.
- **Applied + archived**: all 14 tasks; archived as
  `openspec/changes/archive/2026-12-19-add-loader-utf8-normalization`;
  main spec synced (data-engine gained "Loader text acquisition is
  umlaut-safe UTF-8 normalization" with 4 scenarios; validate --specs
  14 passed / 0 failed). Docs crosscheck clean: nodeTypes
  function/info texts (de/en), agent-assistant encoding note, README
  loader section name the new behavior; no stale decode claims left.
- **Fixed on the way** (inside the change): the loadjson URL-refusal
  captured warning never persisted (provider not registered before the
  capture) — now mirrors the LoadGeo refusal pattern, spec-consistent.
- **Gates**: vue-tsc clean; full vitest 499 passed / 7 skipped (log
  /tmp/opencode/modeltest/vitest-utf8-gate.log); npm audit 0. Live-app
  smoke: peek_dataset on `public/data/sampleLatin1.csv` (raw cp1252)
  returns umlaut-correct columns/cells.
- **New fixtures**: `public/data/sampleLatin1{.csv,.json,-geo.json}` (raw
  windows-1252 bytes, mirror of sampleText-1252.txt). New tests:
  tests/loaderUtf8.test.ts (9), tests/testFetchBytes.test.ts (3),
  BOM case in tests/loadText.test.ts.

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
  build-stage enforcement; NEW EVIDENCE 2026-12-19: mistral-5 sends recalls
  correctly AFTER seeing `[skipped]` tool results (item 18 relay sanitizer),
  and nano peeked all four CSVs unprompted once the skip text existed —
  the skip text itself is the recovery mechanism the candidate proposes. (b) mid-run topic drift (the model invented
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

## 17. Revisit the DataInfo fillna settings (owner, follow-up of
   apply-node-review-fixes)

- **What**: the fill option now holds the FILL VALUE (configured 4 -> NA
  cells become 4; 0 = off/default; popover `.value` + agent-seam `.current`
  kept in sync by the dual-field write in `DataInfo.configure`). The owner
  wants to revisit these settings later — candidate angles: min/max or
  sanity guidance for large/negative fill values, whether the popover
  prefill should echo the `.current` on re-open, NA handling for text
  columns (currently untouched NaN rows), and whether the NA-blocks-describe
  catch-path alert should become a captured node warning like the loaders.
- **Pointers**: `src/classes/DataInfo.ts` (cfg block, configure dual write,
  fill gate in `updated`), spec requirement "DataInfo fill value semantics"
  in `openspec/specs/data-engine/spec.md`, tests `tests/nodeReviewFixes.test.ts`
  (fill-value block), recipe `dataset-stats-table` en/de.
- **Acceptance**: an owner decision recorded; follow-up change only if a
  specific behaviour changes.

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

## 4. Isolate the intermittent parallel-suite timing flake — DONE 2026-12-31

- **What** (phase-08 handover item 4): one timing flake in the full
  parallel `npx vitest run` (green on rerun) predates phase 08 — worth
  isolating before it blocks a build gate. Session 2026-12-17 ran the
  suite three times (367 passed / 6 skipped) without a hit.
- **Evidence (CI job 163901618713, 2026-12-31)**: all 639 runnable tests
  passed, but Vitest exited 1 because `datasetSearchSheet.test.ts` left
  `syncSelectionLock()` importing the agent prompts after jsdom teardown.
- **Fix**: `standaloneSearch.toggleSelected()` now returns its lock-sync
  promise; UI/store test callers await it, and the component test explicitly
  drains the promise after checkbox selection.
- **Verify**: `npm run typecheck && npm test -- tests/datasetSearchSheet.test.ts
  tests/standaloneSearch.test.ts` (repeat targeted CI loops first), then the
  normal full `npm test` command.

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

## 12. dataPipes icon smoothing — DONE (fixed upstream, owner 2026-12-21)

- **Resolution**: fixed in dataPipes (owner); the datencafe pin already
  rides `semver:~0.4.0` (installed 0.4.0). No datencafe-side change
  needed; canvas icons verified crisp in the live smokes of this batch.
- (Historical analysis kept below for reference.)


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

## 20. danfo-era prose in `public/data/sampleText.txt` (owner call)

- **What (found 2026-12-20 during the danfo-reference sweep)**: the
  LoadText demo fixture ships verbatim prose describing the OLD
  Ionic/cytoscape/danfojs stack (~line 18: "data handling is done by
  Danfojs ... Plotly ... Tensorflow"). Word-count fixture, so
  functionally irrelevant — but users loading the sample read an
  outdated app description.
- **Why open**: left verbatim per the docs rule (specimen text stays
  verbatim); rewriting fixture prose is an owner content decision.
- **Acceptance**: fixture stays as-is (close item) or the owner supplies
  replacement prose; if it changes, keep the README text-pipeline
  description in sync.

## 21. openspec/config.yaml context block — DONE 2026-12-21

- The stale pre-modernization lines are corrected against reality:
  dataPipes canvas (cytoscape line gone), TestFetch chain incl. the routed
  upload bridge (no stub), danfo/dfConverters/tf paths removed, the
  companion-repo list matches the actual stack (dflib/xlsxReader/
  dataPipes/simpleDraw), and the agent stack got a context line. The
  "meant to replace" wording is now "they ARE the stack".
## 22. Proposal `switch-genesis-json-to-ffcsv` — APPLIED + ARCHIVED 2026-12-20

- **What (proposed 2026-12-20 after live probes)**: the GENESIS loader
  bridge `?service=json` switches from `datencsv` (wide head heuristics,
  silent category-label loss — 63911-0005 renders Geschlecht as
  "(1)/(2)/(3)" instance suffixes) to `ffcsv` (long format, verbatim
  labels, stable token columns, always zipped). Large tables (the
  ~40,000-value limit, confirmed live: 61111-0006 10-Steller 2020..2025
  refused with Status-98 JSON "zu gross ... job=true") get split along
  the time axis (`startyear`/`endyear` windows) and concatenated; the
  async job/resultfile queue is explicitly out of scope (single-year
  overflow fails with an explicit German error).
- **Applied + archived 2026-12-20**: all 19 tasks (+ task 6.3 owner
  round); archived as
  `openspec/changes/archive/2026-12-20-switch-genesis-json-to-ffcsv`;
  main spec dataset-search synced before the move (verify: 13 delta
  scenarios present, no delta-style headers left); docs crosscheck clean
  (agent-assistant/README/prompts name ffcsv + splitting; datencsv
  mentions only as the retired format). Evidence in the DONE record
  below.

## 23. Proposal `/agent-pane-reset-scope-chips` — APPLIED + ARCHIVED 2026-12-20

- **What (proposed 2026-12-20)**: two agent-pane fixes. (a) Pane session
  follows the design lifecycle: `clearFlow` (wastebin tool, failed-import
  fallback, story start) and the JSON design import (`initFlow`) reset
  the agent store (in-flight run aborted with stop semantics, messages/
  plan/trace cleared, `searchFilters.clear()`, fresh greeting); agent
  writes + undo do NOT reset. (b) The oversized chip area (4 stacked
  rows) compacts into ONE scope row: kategorie chips "Portal (aus
  Datenbank)" / "GovData (live)" / "Genesis" (single-select, maps onto
  the existing merge contract — genesis = `portal: "genesis"` dispatch,
  govdata = live toggle) + a structured-data chip (csv/json/geojson/xlsx
  = loader-backed constant `STRUCTURED_FORMATS`, .txt stays unstructured
  per owner; govdata = fq OR-union of EU-authority URIs, DB = result
  mimetype narrowing, genesis = no-effect tables). Live format + org
  chips and the DB portal facet row disappear; locations/groups chips
  stay (owner decisions recorded in the proposal Q&A).
- **Artifacts**: `openspec/changes/agent-pane-reset-scope-chips/`
  (proposal/design/tasks + agent-assistant delta [MODIFIED "Filter
  chips in the agent pane", ADDED "Pane session follows the design
  lifecycle"] + dataset-search delta [ADDED "Structured-data scope
  chip"]); validate 0 warnings, 4/4 artifacts.
- **Applied + archived 2026-12-20**: all 17 tasks; archived as
  `openspec/changes/archive/2026-12-20-agent-pane-reset-scope-chips`;
  main specs verified synced before the move (all delta requirements +
  scenarios present, no delta-style headers); docs crosscheck clean
  (no references to the removed pane rows/locale keys; the remaining
  dataset-search facet queries are server-endpoint contracts, still
  accurate). Details in the applied 2026-12-20 paragraph below. Filter store: `scope`
  (db/govdata/genesis) + `structured` + `STRUCTURED_FORMATS` constant in
  `searchFilters.ts`; merge/dispatch routing in `agentTools.ts` (scope
  genesis -> `portal: "destatis"` — the datasets.template.json entry id,
  NOT "genesis"; govdata structured fq OR-unions the formatUri URIs; DB
  rows narrow client-side by `isStructuredMime`); agent.ts `reset()`
  extended (abort controller + greeted flip); AgentPane compact scope row
  (5 chips, single-select; noEffect dimming for genesis structured);
  WorkFlow `resetAgentPane()` in clearFlow + initFlow. Tests: +
  tests/searchFilters / agentReset (store + WorkFlow source pins) /
  scopeStructured (govdata union, db narrowing, genesis routing);
  govdata echo pin updated ({scope, live}); suite 533 passed / 7
  skipped, vue-tsc clean. Live CDP smoke 8/8 PASS (chip row shape,
  genesis single-select, noEffect class, reset restores db default, no
  legacy facet rows, fresh conversation) — harness
  /tmp/opencode/scopechips.mjs. Main specs synced (agent-assistant chip
  requirement MODIFIED + session lifecycle ADDED; dataset-search
  structured chip ADDED) — validate --specs 14/14, 0 warnings. Docs:
  agent-assistant 3a section + README agent section. Owner review
  welcome before archiving.

## 24. Proposal `add-try-plan-and-loader-label` — APPLIED + ARCHIVED 2026-12-20

- **What (proposed 2026-12-20, from the failed pyramid-run analysis)**:
  two small capabilities. (a) Try chip on the plan card — "Ausprobieren
  (auf der Leinwand pruefen)" beside "Plan freigeben"; mechanically the
  SAME write gate (chips approve, chat text never does — anti-
  hallucination rule intact), prompts teach the reviewer mode (await
  canvas corrections instead of re-presenting cards). (b) LoadCsv label
  column — static text option; non-empty = every published row gets a
  constant string column (name = the typed text, value = file-name stem
  of the URL/upload), empty = off; enables the stacked multi-file
  pattern (9 labeled loaders -> addrows -> aggvalues Group by label)
  that the pyramid run could not express (no node creates literals).
- **Artifacts**: openspec/changes/add-try-plan-and-loader-label/
  (proposal, agent-assistant delta [Write policy MODIFIED, all original
  scenario names carried], data-engine delta [LoadCsv label column
  ADDED], design, tasks); validate 0 warnings.
- **Applied 2026-12-20**: all 15 tasks. Try chip: agent store
  `tryApproved` + `tryApprove()` (same write gate; reset clears both),
  second plan-card chip +`.tryNote` status in AgentPane, prompts
  .stages.build two-flavour sentence (en+de); chip labels are INLINE
  de/en ternaries in the pane (consistent with the neighbor chip —
  task 1.3 delivered via inline text, no locale-file keys needed).
  LoadCsv `label` option (empty=off) + `applyLabel`/`stemFromName`
  injection on BOTH publish paths, loaded-columns-win conflicts, 3-arg
  configure compat; nodeTypes function text 586 chars (within the 600
  digest bound), totals-recipe note gains the label -> addrows ->
  aggvalues line (de/en). Tests: loaderLabel (5) + planTryChip (3);
  suite 548 passed / 7 skipped, vue-tsc clean. Live CDP smoke 5/5
  (generated 2x labeled loadcsv -> addrows -> tableplot design imported
  through the REAL path: no alerts/exceptions, viz pane mounts the
  stacked tableplot; screenshot /tmp/opencode/label-smoke.png, harness
  /tmp/opencode/labelsmoke.mjs; try-chip live render needs a presented
  plan = live model session — gate + prompts pinned by unit tests).
  Main specs synced + verified (14/14 validate). Archived as
  `openspec/changes/archive/2026-12-20-add-try-plan-and-loader-label`
  (2026-12-20 evening session, with the other pending changes).
  DISCOVERY (new open item below): TablePlot single-shot redraw race.

## 25. TablePlot one-shot redraw race (pre-existing, found by the label smoke)

- **What**: `TablePlot.updated` (src/classes/TablePlot.ts ~50) looks up
  the plot div `#PLOTPREFIX+id` and SKIPS ("DOM element not found ...
  skipping table") when the viz pane has not mounted the chart div yet.
  One-shot sources (loadcsv publishes once at configure) leave the
  table empty forever after that race; period sources (randomgen)
  re-publish and self-heal (this is why old demo stories work).
- **How to resume**: re-emit the node update after the DfPlot mount
  (mount -> eventBus re-request, or listen for a mounted signal and
  re-run updated), smallest fix in DfPlot's item-mount path.
- **Acceptance**: a fresh 1-shot loader -> tableplot pipeline (import
  the label-smoke design) shows .dcDataTable content without manual
  reconfiguration; suite green.

## 26. Proposal `enforce-build-stage-plan` — SUPERSEDED 2026-12-20 (do not apply)

- Superseded by `add-deterministic-plan-execution` (item 26a): the
  deterministic plan executor removes the model build loop entirely, so
  "no new search after approval" holds structurally — there is no model
  turn to search during execution. The change folder stayed in the tree
  for reference and was DELETED 2026-12-20 evening when
  `add-deterministic-plan-execution` archived (todo item 26a). The
  approval consumption part (both chips consumed by their own run)
  lives in the executor semantics.

## 26a. Proposal `add-deterministic-plan-execution` — APPLIED + ARCHIVED 2026-12-20

- **What (proposed 2026-12-20, owner architecture call)**: the model's
  build loop is the repeated failure source; the plan card becomes
  MACHINE-ACTIONABLE — steps = validated write-tool calls
  ({n, tool, arguments: {...}}, tool in addNode/configureNode/
  connectNode) instead of prose details. Chip press -> PLAIN TYPESCRIPT
  executor: pre-write validation of the whole plan (classnames, ports,
  dangling targets; prose-only steps invalid), then executePlan() over
  the SAME executeTool paths (journal/undo/trace per step), stop at the
  first failing step; ONE harness summary message (no model call, no
  discovery call during execution). Corrections flow as user messages
  into the next model run (with the flow state) -> correction card
  (same execution) or single direct write. `.stages.build` retires;
  `stages.plan` teaches the new schema (en/de).
- **Artifacts**: openspec/changes/add-deterministic-plan-execution/
  (proposal + agent-assistant deltas [ADDED "Deterministic plan
  execution", MODIFIED "Interactive build flow" with all original
  scenario names carried] + design + tasks); validate 0 warnings.
- **Applied 2026-12-20**: all 12 tasks. Plan schema: steps = validated
  write-tool calls {n, tool: addNode|configureNode|connectNode,
  arguments} (prose-only refused; legacy cards carry action/detail and
  are refused at the pre-write validation); PlanStep interface
  reconciled (one declaration; legacy fields optional). Executor:
  parsePlanSteps + validatePlanSteps (classnames via getCatalog
  entries, dangling configure/connect targets vs plan symbols AND real
  design ids) + executePlanCard (chips; symbol -> real id map from the
  addNode result {...id}; stop at the first failure; ONE harness
  summary; zero model/relay calls — unit-pinned + live-pinned).
  Plan stages re-taught en/de (worked addNode/configureNode/
  connectNode pair + chip flavours incl. Ausprobieren); `.stages.build`
  retired (key gone, loop stage injection removed, loop harness tests
  rewritten: planning run ends at the card; recaps hidden + end the
  run; approval-consumption pins stay). Live CDP smoke 7/7 (in-page
  store drive via the shared module registry: prose refusal before any
  write, one-step addNode build with ZERO relay calls during
  execution, prompts schema served; screenshot
  /tmp/opencode/planex-smoke.png, harness
  /tmp/opencode/planex.mjs). Gates: vite-tsc clean, suite 555 passed /
  7 skipped. Main specs synced (ADDED Deterministic plan execution +
  MODIFIED Interactive build flow; stray delta header cleaned;
  validate 14/14). Correction runs stay normal-policy (single direct
  write or correction card) — later searches unaffected. Archived as
  `openspec/changes/archive/2026-12-20-add-deterministic-plan-execution`
  (2026-12-20 evening session).

- **What (proposed 2026-12-20, from the SECOND failed pyramid run)**:
  the try-approved build run re-searched (search_datasets x7, get_dataset
  x2, peek x4, recipe lookups) instead of executing the (correct!) plan;
  zero writes; the user stopped the run. Root cause: no tool-level
  consequence for the build stage — narration/read-only turns survive
  every guard (the no-progress guard counts writes). Proposal: run-level
  build stage (both chips) refuses the discovery tools before any request
  (search_datasets, get_dataset, list_recipes, get_recipe, peek_dataset),
  teaching tool result points at the approved plan as the contract;
  getState/getPreview/getCatalog + all writes stay allowed; BOTH chips'
  approvals are consumed by their own run (follow-up searches in later
  runs unaffected); .stages.build gains the no-discovery teaching.
- **Artifacts**: openspec/changes/enforce-build-stage-plan/ (proposal,
  agent-assistant delta [ADDED "Build-stage plan adherence"], design,
  tasks); validate 0 warnings.
- **Superseded**: apply `add-deterministic-plan-execution` instead
  (tasks 1 plan parser/validator/executor, 2 chip wiring, 3 prompts,
  4 tests, 5 docs/spec sync, 6 gates + CDP smoke).

## 27. `fix-dataset-coverage-gaps` — DONE 2026-12-20 (applied + archived)

- **What (created 2026-12-20)**: the "ALL of one dataset" semantics —
  get_dataset bound 8 -> 25 (the Karlsruhe altersstruktur dataset: 25
  resources, the old cap hid 17 files -> the model's gapped plans), the
  ALL-rule + structured envelope in the prompts (en/de), the coverage
  HARNESS in agent.ts (capture at all four tool paths, plan-presentation
  gate: gapped cards hide + re-plan within a 2-nudge budget, enumeration
  enforcement, honest exhaustion), tests/datasetCoverage.test.ts.
- **REAL-MODEL verification PASS 3/3 (2026-12-20, task 3.1)**: rebuilt
  CDP harness `/tmp/opencode/allfiles-real3.mjs` (single "alterspyramide
  für karlsruhe — lade alle dateien des datensatzes altersstruktur der
  bevölkerung (alle altersgruppen, nichts auslassen)" instruction, real
  REMOTE relay :9000 Qwen4-35B-A3B, role user, scope db + location
  karlsruhe): the model called get_dataset itself (coverage captured,
  25 urls, nudges 0); the gate hid two gapped cards (nudges 1 -> 2:
  first plan missing 24, second missing 25) and the third plan carried
  all 25 addNode loadcsv + 25 configureNode steps (50 steps, zero gaps
  vs `/tmp/opencode/expected-urls.json`); `executePlanCard(plan, true)`
  applied 50/50 steps -> design 25 nodes, all `loadcsv`, 0 edges. Logs:
  `/tmp/opencode/allfiles-real3-plan.json`, `*-transcript.json`, `.png`.
- **BUG FOUND + FIXED during the verification** (live bug from
  `agent-pane-reset-scope-chips`): after `reset()` the pane had no
  greeting and `buildWire` blindly did `.slice(1)` to drop the greeting,
  silently dropping the USER's own message from the wire (model saw only
  the system prompt -> generic replies / invented URLs; this explained
  the earlier harness stage-1/2 confusion and the handover's "off-topic"
  runs). Fix: `buildWire` strips the leading message only when it is the
  greeting (`prompt.texts.greeting`), never a user turn; AgentPane
  re-greets on the empty-conversation transition (messages.length 0).
  Tests: 2 new pins in tests/agentReset.test.ts (reset+immediate send
  keeps the user turn on the wire; greeting still stripped). Prose-only
  coverage gate + honest exhaustion verified too in the failed earlier
  run (`allfiles-real3` run 1: coverage null -> honest end message).
- **Applied + archived**: all 6 tasks checked; archived as
  `openspec/changes/archive/2026-12-20-fix-dataset-coverage-gaps`; main
  specs synced (dataset-search ADDED "Dataset detail lists every
  resource"; agent-assistant "Interactive build flow" already carried
  the All-of-one-dataset scenario); `openspec validate --specs` 14/14;
  docs 4.1: docs/agent-assistant.md dataset coverage paragraph + stale
  stage list corrected (search -> scope -> plan -> review; build stage
  retired). Gates: vue-tsc clean, suite 559 passed / 7 skipped.

## 31. Corpus-tool config contract: basedir.txt-only + dual php layout — DONE 2026-12-23

- **What (owner directive)**: the corpus CLIs read the deployment
  `config.ini` ONLY via `basedir.txt` (which names the DIRECTORY that
  holds config.ini / users.csv) — no bare config.ini fallback, the
  `--agent-config` flag became `--basedir-txt <path>` across
  `pgImport.php`, `ckanCrawl.php`, `pgMimetypesFromUrl.php`,
  `agentIndex.py`. PHP-path resolution is DUAL everywhere (spec note in
  dataset-search "Offline index import tooling", scenario "Tooling
  resolves both php endpoint layouts"): the SERVER deploys the bundle
  as `<root>/php` (sibling of `tools/`; basedir.txt + accessLib travel
  with it), the repo keeps `public/php` (vite DEVPROXY docroot) —
  `pgCorpusLib phpEndpointDir()` (searchRowLib require), `jw.php`
  (vendor autoload), `proxyGuardTest.php` (proxyGuard), `agentIndex.py`
  defaults resolve `php/` first, `public/php` second. The owner's
  server run (`php tools/pgMimetypesFromUrl.php --basedir-txt
  ./php/basedir.txt`) hit the hardcoded `../public/php/searchRowLib`
  require — fixed by the dual layout.
- **Migration script**: `tools/pgMimetypesFromUrl.php` (committed
  5e70437, standalone one-off backfill of empty Dataset mimetypes from
  URL file ext -> url-declared format; dry mode, idempotent; the
  deployment DB run updated 453 rows: geojson 268, geopackage 80,
  shapezip 69, csv 34, json 2). Servers with unfilled mimetypes rerun
  it there with their `--basedir-txt`; rows whose URLs declare nothing
  stay empty (2069 in the local DB, reported honestly).
- **Docs**: phase-08-notes "Config resolution for the corpus CLIs"
  (resolution order, both layouts, deliberate absence of bare-config
  fallbacks); spec scenario in dataset-search. Verified: php -l 4
  tools, py_compile, simulated server tree (tools/ + php/ siblings)
  boots to the DB-connect stage only, zero live `../public/php`
  requires left.

## 32. bw CKAN API found (2026-12-25) — DONE (closed 2026-12-25 evening)

- **Found**: the bw portal's CKAN API is live again under the /ckan path
  prefix: `https://www.daten-bw.de/ckan/api/3/action/...` (production,
  package_search count=2131, metadata fresh to 2026-12-24; facet.field
  groups+organizations + package_show verified; help fields leak the
  backends odpbw-ckan[.bwl.de]:5000) — the test front serves 2464 datasets
  under `https://www-test.daten-bw.de/ckan/api/3/action/...`. Root
  `/api/3/action/*` still 404s behind the Next.js front: the /ckan prefix
  was the one path variant the 2026-12-16 hunt closure never tried.
- **WAF accommodation**: daten-bw 403s non-browser user agents (default
  curl UA AND the crawler's polite `datencafe-crawler/1.0`) with an HTML
  error page — `tools/ckanCrawl.php fetchPage()` retries a 403 once with
  the browser UA constant; both UAs live in
  `tools/constants/sharedConstants.json` (crawl group, `npm run
  constants:gen`). readi/ka-tp keep the crawler UA on the first attempt.
- **Applied 2026-12-25**: `public/php/config.ini.example` + the LOCAL
  deployment config.ini (`/var/www/files/datencafe/config.ini`, via
  basedir.txt dist/php) updated to
  `portals[bw] = https://www.daten-bw.de/ckan`; `php -l` clean; dry-run
  crawl verified end-to-end (`php tools/ckanCrawl.php --portal bw
  --dry-run --limit 20 --basedir-txt dist/php/basedir.txt`): 403-
  escalation line fires, paging/mapping/sync classification all green,
  no writes. Note: the drift dry-run at limit-20 already reports
  changed=29 / new / gone≈10k against the March corpus — expect a large
  diff on the real crawl (no `--prune` per policy).
- **OOM fix (owner report, full crawl 2026-12-25)**: the first real bw
  crawl reached "crawled 2131 datasets / mapped 9970 resources /
  geojson-probe 81->77" then died
  (`Allowed memory size of 134217728 bytes exhausted` at the pgCorpusLib
  stored-corpus fetchAll — the crawler held every raw CKAN page array +
  the sync phase held all ~10k stored rows with full notes). Requests did
  NOT need splitting — memory did: (1) ckanCrawl.php maps each page's
  datasets immediately and frees the raw page before the next request;
  (2) pgCorpusLib syncCorpus streams the stored corpus in keyset windows
  (`LIMIT CAST(:n AS integer)`, n = S_CRAWL_STREAM_BATCH) and holds only
  fingerprint hashes + legacy match keys (both name variants precomputed;
  semantics byte-identical — limit-20 regression reproduced changed=29 /
  new=2 / gone=9953 with the same ids). New named constants
  S_CRAWL_ROWS_PER_PAGE=1000 + S_CRAWL_STREAM_BATCH=2000
  (sharedConstants.json crawl group; also the fetched raw UA literals
  unified there). Full bw dry-run: 17 s inside an 80M limit (48M headroom
  at the 128M default), report changed=8892 new=1078 gone=1090.
  **CAUTION for the REAL crawl**: ~8.9k changed rows re-embed through the
  tier endpoint (schedule the run); gone rows stay (no --prune);
  the 77 geojson url rewrites re-key those identities by design.
- **FIRST REAL FILL DONE 2026-12-25 (owner run, completed in 300 s incl.
  the ~8.9k re-embeds through the LOCAL tier)**: db evidence — bw=11,060
  rows = exactly 9,970 crawled 2026-12-25 + 1,090 gone rows kept
  (no --prune); all 11,060 rows carry embeddings; ZERO legacy positional
  ids left (whole corpus re-keyed to stable content-derived ids);
  mimetype geojson=292; dup groups 577 with 1,325 bw members. The daily
  cron needs no change (bw ride was already configured).
- **Deployment-host WAF tier (owner report 2026-12-25, spitaler) —
  RESOLVED**: the spitaler 403-on-both-attempts was a stale/not-fully-
  updated deployment (owner: "works now"); the escalation ladder + final
  block-page snippet stay as the general guard. Noise round removed:
  `ua[bw] = browser` in [CRAWL] starts the fetch ladder at the browser
  tier on known portals (constants S_CRAWL_UA_PROFILE_CRAWLER/BROWSER,
  default 'crawler' for readi/ka-tp) — a bw crawl now runs 403-free
  ("WAF profile browser" in the header line; verified, readi unaffected,
  limit-20 dry classification unchanged). The ua[bw] line is in the
  committed config.ini.example + the LOCAL deployment config.ini.
- **WAF agent-token rule DECODED (owner pointer 2026-12-25, "python for
  karlsruhe uses ckanapi/3.0 — does that help")**: YES — daten-bw's F5
  403s unknown-bot tokens ('*crawler*', bare curl) but PASSES harvester
  tokens (ckanapi/3.0, ckan-harvest, govdata-ckanharvester,
  myharvester — all probed live 200). The crawler identity is renamed to
  `datencafe-ckanharvester/1.0 (+https://daten.cafe)` (owner: daten.cafe
  is the proper contact host here; S_CRAWL_CRAWLER_USER_AGENT + the WFS
  probe UA in pgCorpusLib, one constant both). bw crawls run 403-free with the honest agent, no
  browser handling; the `ua[bw] = browser` line was REMOVED again from
  the example + local config (the profile mechanism + escalation ladder
  stay dormant as documented fallbacks). No client-id scheme exists or
  is needed — the token-conform harvester agent IS the machine access
  (owner idea "direct request with client id" investigated: no credential
  scheme documented anywhere, key headers ignored by the edge, backend
  odpbw-ckan.bwl.de unreachable; operator contact = the only would-be
  fix, unnecessary now).
- **Remaining (production deploy only)**: the next production config
  deploy should carry `portals[bw] = https://www.daten-bw.de/ckan` in
  [CRAWL] (the portal url is already live there via the owner's manual
  run; NO ua[] line needed since the harvester UA passes). Cron unchanged.
  Docs: agent-assistant.md crawl NOTE closure + OOM + WAF-rule decoded
  paragraphs; ka-tp warning's "file syncs remain for bw" retired.

## 30. add-dataset-discovery-lock — APPLIED + ARCHIVED 2026-12-22

- **What**: the owner's live report ("one search delivered the correct
  7 CSVs; the model re-searched and re-tired one iteration too big")
  turned into a harness contract: the discovery stage ends with a
  SELECTION CARD (dataset + resource lines), the lock chip stores the
  resource set as the run contract, `search_datasets` is refused
  harness-side while locked (no upstream query, `discoveryLocked` note,
  user-phrases unlock at run start), the locked dataset's
  `get_dataset` answers from the cached envelope (`fromCache`,
  eviction-proof), the plan-coverage gate binds to the locked urls on
  "alle" intent, the pane shows the locked dataset with a Release
  control. STAGING ENFORCEMENT added during apply: teaching alone did
  not stop nano from planning right after the detail — the harness
  hides the premature plan and re-asks once with
  `texts.selectionRequired`. Owner decisions in the proposal Q&A
  (selection card; hard refusal + card re-lock).
- **Applied**: all 17 tasks (+ apply-discovery task 3.4); new tests
  tests/discoveryLock.test.ts (9). Gates: vue-tsc clean, vitest 604
  passed / 7 skipped. LIVE REPLAY (dev server + live mistral,
  21:24-21:2x): enforced selection card (7 resources) -> operator
  lock -> ZERO further agentSearch queries through pick + executor
  runs (relay log) -> locked-urls build executing (7 labeled loaders).
  Plan-config quality inside the card stayed weak (wrong agg roles,
  no year/mirror nodes — nano quality, item 28).
- **Archive-time**: main spec ALREADY synced (agent-assistant
  "Dataset discovery lock" ADDED; validate --specs 14/0); docs
  crosscheck clean (agent-assistant run-discipline bullet + agent-tools
  search/get_dataset entries updated). Deployment: frontend rebuild
  only. Related open items stay in item 28 (a-d findings).

## 28. School-pyramid supervision run findings (2026-12-22, live mistral, dev server)

- **Session**: goal "schulen / karlsruhe -> Pyramide mit Schularten als
  Kategorien, Karlsruhe total, Jahr waehlbar" driven by supervised agent
  rounds (goal msg, chip-path plan execution, corrections after honest
  stops). GOAL ACHIEVED by the model end-to-end (6 labeled loaders ->
  addrows -> dfmath to-number -> aggvalues Jahr+Schulart+Sum ->
  selvalues/selrows(2014) -> renamecols -> dfmath mirror -> pyramidplot;
  rendered option verified mirrored, values match the aggregated frames).
  Evidence /tmp/opencode/schultest-*.{json,png}; doc record in
  docs/agent-assistant.md run-discipline section (AFTER wire numbers:
  78 requests, 10.3-42.2k chars each, ceiling kept).
- **Follow-up (a) prompt bug**: prompts.en.json `texts.planReminder`
  teaches the RETIRED legacy card schema `{"n","action","detail"}`
  (src/assets/agent/prompts.en.json texts.planReminder) — but the
  executor since add-deterministic-plan-execution only accepts
  tool-shaped steps; the teaching note must present the CURRENT
  envelope ({"reply","plan":[{"n","tool","arguments"}]}), else the
  model's write-gate recovery path teaches a card the executor refuses.
  Spec-sync check: agent-assistant plan-card scenarios unaffected.
- **Follow-up (b) configure typ coercion + error fidelity**:
  (b1) `mapCurrents`
  (src/services/designOps.ts:128) rejects numeric-string currents
  against NUMBER-typed choice lists — live case: selrows filter "2014"
  vs choices [2012..2021] (the model's natural string form; the number
  form only worked after operator diagnosis). Coerce numeric strings
  against numeric choices (or String-compare) instead of failing.
  (b2) When only SOME keys of a configure fail, designOps falls to the
  generic branch and prints the SAME id list twice ("invalid option
  id(s): columns, mode, filter; valid ids: mode, columns, filter",
  designOps.ts:398) — the mixed unfed/mismatch case must name the
  OFFENDING key + the kind (unfed select vs value-not-in-choices), the
  unfed branch currently fires only when ALL keys are unfed.
- **Follow-up (c) contract cache vs history window**: the per-run
  contract cache (agentTools servedContracts, reset only on reset())
  outlives the 8-turn history window — reduce-agent-read-redundancy
  design flagged this risk; measured live: after several correction
  rounds the window had evicted the contract answers but the cache kept
  refusing re-fetches ("already in the history") — nano could not
  recover and gave up the run. Fix options: serve the cached copy
  (short) instead of refusing when the original answer left the
  trimmed window, or clear a cache entry once its original message id
  falls out of the window (the loop knows nextId/keep math).
- **Follow-up (d) degeneration recovery**: after direct-write gate
  refusals (plan consumed at run end + one-direct-write rule), mistral
  nano twice degraded to a repeated hallucinated line ("Assistenz
  braucht den datencafe-Server (Proxy), keiner erreichbar") and stonewalled
  further corrections WITHIN the conversation; a reset() (fresh
  conversation, design kept) recovered instantly (correct 9-step card
  in 21 s). Candidate: on the Nth planReminder in one conversation, add
  the honest suggestion to open a new conversation (or auto-suggest the
  pane reset) instead of letting the model crash into repetition.
- **Minor observations**: two empty peek_dataset answers mid-planning
  (phase-1; cause unresolved — count-bounded envelope returned []);
  executor stop message already cites the actionable rule ("connect its
  data input first") and the model self-corrected configuration ORDER
  after it; the plan approval is consumed at run end by design, so
  multi-run builds legitimately re-gate on each run (visible as the
  planReminder refusals) — worth one phrasing pass in prompts if (a) is
  fixed.

## DONE records

- **2026-12-20 evening — agent-loop hardening batch archived**:
  `add-try-plan-and-loader-label` (15/15), `add-deterministic-plan-execution`
  (12/12), `fix-dataset-coverage-gaps` (6/6) archived as
  `openspec/changes/archive/2026-12-20-{add-try-plan-and-loader-label,
  add-deterministic-plan-execution,fix-dataset-coverage-gaps}`;
  superseded `enforce-build-stage-plan` folder deleted. Main specs synced
  (dataset-search ADDED "Dataset detail lists every resource"; agent-assistant
  Deterministic plan execution ADDED + Interactive build flow / Write policy
  MODIFIED with All-of-one-dataset scenario; data-engine LoadCsv label column
  ADDED); `openspec validate --specs` 14/14 (0 failed, only the long-requirement
  warnings). Live verification of coverage gaps: zero-gap 25-loader plan +
  executor 25/25 from the real-model run (`/tmp/opencode/allfiles-real3-*`).
  Live bug fixed: `buildWire` no longer drops a user turn after pane reset
  + AgentPane re-greets on reset; tests 2 new pins in tests/agentReset.
  Gates: vue-tsc clean, suite 559 passed / 7 skipped. Docs crosscheck:
  agent-assistant coverage paragraph + stage list corrected; handover doc
  superseded by this record.
- **2026-12-20 — fold-addcols-into-joindata APPLIED + ARCHIVED (own
  branch `fold-addcols-join`, 14/14 tasks)**: archived as
  `openspec/changes/archive/2026-12-20-fold-addcols-into-joindata`;
  main specs synced before the move (data-engine AddCols requirement
  REMOVED + JoinData implicit-index combine ADDED; agent-assistant
  Catalog fidelity + Multi-file totals recipe MODIFIED — all original
  scenario names carried or intentionally superseded); docs crosscheck
  clean (stories carry no old-node mentions; remaining addcols mentions
  live only in change/records and the untouched historical review). the two-input
  combine folded into ONE node — `joindata` methods `keys` (default,
  unchanged keyed merge) + `index` (the former positional combine:
  row-aligned, identical row counts AND key order, mismatch defers,
  only-A/only-B/append picker with the global dedupe-counter suffixes).
  The helper-key primary from design decision 2 was dropped for the
  sanctioned fallback (dflib join deforms non-key shared columns to `_r`
  — parity by construction wins); AddCols.ts deleted (factory case,
  WorkFlow port map row, nodeTypes entry removed; grep clean of live
  references). Tests: dfOps index-mode block (parity + role picker +
  mismatch defers + keys default), geoCatalog class list, port-map
  replicas, round-trip legacy-layout pins (method-first), nodeTypes
  floor 29 + joindata text within the 600-char digest bound. Stories
  migrated: a4/a5 (joindata index, Append picker on COL1-COL3),
  story1 (Ignore per proposal, COL3_A/TCOL1_B Append), alter-4x chain
  -> addrows stacking (schema-identical totals; recorded in the story
  notes: totals = addrows+aggvalues, arithmetic successor = dfmath);
  story-tpKa1 verified joindata-only (no addcols — proposal nomenclature
  only); the first pass appended addcols-naming migration notes to the
  story texts, REMOVED again at owner instruction (no old-node mentions
  in learner-facing stories; the decision records live in the change
  artifacts + this list). Recipes notes rewritten (addrows+aggvalues totals; index vs
  keys modes of the combine; dfmath arithmetic) — agentRecipes pins
  updated; docs cleaned (agent-assistant capability row/reminder,
  pipeline-dag chain wording, design-json class list; historical
  review docs untouched). Gates: vue-tsc + tsc clean, suite 540 passed /
  7 skipped. Live smoke 4/4 (migrated story a4 imported via the real
  design-import path: no alerts, no page exceptions, 4 chartItems —
  screenshot /tmp/opencode/fold-smoke.png, harness
  /tmp/opencode/foldsmoke.mjs). NOTE: applied on the
  `fold-addcols-join` topic branch (a parallel session switched the
  tree before this apply; commits stack on its proposal commit).

- **2026-12-20 — switch-genesis-json-to-ffcsv APPLIED (all 19 tasks; await
  archive)**: the GENESIS loader bridge (`public/php/genesisData.php`
  `?service=json`) now requests `data/tablefile` as `ffcsv` (long format,
  verbatim category labels, one row per value) with the FULL-SPAN year
  window 1991..current (an unbounded call only serves the dialog-default
  slice), answers the bare record array keyed by the ffcsv tokens, and
  SPLITS Status-98 refusals (~40k-value dialog limit) along the time axis
  (recursive startyear/endyear bisection; 104 windows = empty; single-year
  overflow + 250,000-record cap answer explicit German errors) with
  deterministic (time + classifier-code) sort. Client texts synced:
  agentTools comment, prompts en/de (long-format + grouping advice),
  docs/agent-assistant.md (json bullet rewritten), README GENESIS
  sentence; recipes verified zero GENESIS teachings (tasks 4.1/4.2 =
  no-ops, evidence: grep 0 hits in recipes.en/de.json +
  agentRecipes.test.ts). Main spec synced: dataset-search "Server-gated
  data path" MODIFIED (7 scenarios incl. verbatim labels + long format)
  + "Large-table time-window splitting" ADDED (record-cap scenario
  added during apply); `openspec validate` change 0 warnings; --specs
  strict stack identical to pre-sync (no new warnings; all >500-char
  requirement lengths byte-compared old-vs-new, get_genesis_data shrank
  1565 -> 1436). Live smokes (bridge, php -S :9000): 63911-0005 = 3,591
  records with `weiblich`/`männlich`/`Insgesamt` verbatim (the old
  "(2)/(3)" label loss gone); 82111-0010 = 560 records, one row per
  (Jahr, Land), 16 Länder verbatim incl. Thüringen; 45212-0002 = 53,856
  records via the SPLIT (seed 98 -> bisect), time-sorted, byte-identical
  re-request; 61241-0001 + 61111-0001 = 70 records full-span 1991..2025;
  invalid code = 400, static-mode simulation (sandbox php -S :9011 with
  cleaned basedir): no config.ini -> 500 "Agent nicht konfiguriert",
  config.ini without [GENESIS] -> 503 "Konto nicht konfiguriert", gated
  without JWT unchanged. Apply discoveries (recorded in design decision 5 +
  spec): (a) unbounded tablefile calls serve only the dialog-default
  window (the OLD bridge silently served subsets, e.g. 399 of 3,591
  values for 63911-0005) — the seed span is thus a completeness fix too;
  (b) 45212-0002 exhausted PHP 128M mid-bisection before any single-year
  leaf refused -> memory_limit 512M raise + record cap added mid-apply,
  delta spec gained the record-cap scenario. Gates: vue-tsc clean, vitest
  520 passed / 7 skipped. Probe scripts + PDF in
  /tmp/opencode/genesis-ffcsv/ (transient). Owner review pass (prompts de
  wording, record-cap size) welcome before archiving. Post-apply owner
  round (verbose failures): invalid-zip answers name table/window/
  byte-size/ctype/head + open reason, a pre-parse line guard fails loud
  over the record cap, Code-104 on the primary request keeps the mapped
  reason (only split windows treat it as empty), the shutdown handler
  turns fatal aborts (memory limit, memory_limit raised 512M -> 1024M)
  into the explicit failure JSON (pattern live-verified under
  memory_limit=4M); spec scenario "Broken or oversized downloads answer
  verbosely" added to delta + main spec, task 6.3 recorded done; smokes:
  99999-9999 -> 502 mapped "keine Objekte" reason, 63911-0005 regression
  3,591 records verbatim. Apply discoveries
  (recorded in design decision 5 +
- **2026-12-20 — danfo reference sweep (owner task, no OpenSpec change)**:
  all live danfo mentions removed/reworded to dflib semantics: prompts
  en/de `get_genesis_data` now describe the service=json payload as a
  bare record array / nacktes Record-Array (the actual emitted shape,
  cf. genesisData.php json-service comment); agentTools.ts + genesisData.php
  comments aligned; dead `danfojs/dist` vite aliases deleted
  (vite.config.ts); DcNode.ts/csvParse.ts comments cleaned;
  openspec/config.yaml data-engine bullet corrected (dflib + dfConverters,
  SheetJS trace gone); data-engine main spec reworded out of migration
  tense ("Loader IO on in-house parsers", "In-house dataframe types",
  facade/removal scenarios) — the absence-guard scenarios keep the
  danfojs/SheetJS names ON PURPOSE (they assert what must stay absent);
  component `DanfoPlot.vue` renamed to `DfPlot.vue` (owner choice, matches
  the dfd facade vocabulary): WorkPage import + template + dead commented
  async block, PrintPage.vue style comment, storyPrint test path/title;
  tests/data-engine.test.ts wording; info/echarts/ec2.html demo decoupled
  from the danfojs CDN (plain arrays, no dfd usage). Left on purpose:
  README/phase-notes/archive records (accurate migration history);
  public/data/sampleText.txt -> item 20; config.yaml residuals -> item 21.
  Gates: vue-tsc clean; vitest 520 passed / 7 skipped; openspec validate
  --specs identical to pre-edit (8 passed / 6 failed, only the
  pre-existing >500-char requirement warnings).
- **2026-12-19 — node-review follow-up fixes (todo item 15) implemented**:
  OpenSpec change `apply-node-review-fixes` applied; per-observation status
  marks live in `docs/node-function-review.md` ([FIXED] 1-6/8-10, [NO-OP] 7).
  Archived as `openspec/changes/archive/2026-12-19-apply-node-review-fixes`
(main specs synced: data-engine DataInfo-fill + loader-failure contracts,
dataset-io single-bridge-signal contract, geo-nodes LoadGeo refusal; follow-up
revisit registered as item 17). Details: catalog info texts corrected (randomgen/kmeanscluster/histoplot/
  datainfo en+de + the datainfo fn text); LoadGeo standard validity check
  (refuses non-FeatureCollections visibly with a captured warning, both URL
  and upload paths); loader duplicate IFRAME emits removed (fetchFile owns
  the signal; LoadExcel's own path now emits the correct {id, url} object);
  bridge handler payload guard `bridgePayloadOk` + upload hint naming the
  node and the `datencafe-<nodeId>-<name>` suggestion; LoadExcel upload
  FileReader onerror surfaces read errors; LoadJson refuses .geojson uploads
  with the loadgeo hint + captured warning; DataInfo fill option = the FILL
  VALUE (configured 4 fills NA cells with 4; 0 = off; popover + agent-seam
  fields kept in sync); dead stubs deleted (ScalarMath/SelCell/SelCols/
  SetValue/SelCellByFeature/SelCellByIndex + NodeFactory cases). Recipe
  dataset-stats-table en/de re-teaches {fillna: 4}; specs delta covers
  data-engine (DataInfo fill semantics + loader failures visible),
  dataset-io (single bridge signal, payload guard, upload hint) and geo-nodes
  (LoadGeo refusal). Tests: tests/nodeReviewFixes.test.ts (13). Gates:
  vue-tsc clean, full suite green. Live bridge smoke pending: next
  serverless session (download hint shown + upload routes back).


- **2026-12-19 — todos 5/6/8/9 closed (owner call)**:

  5. Small-model bottleneck: RESOLVED via the hosted REMOTE tier — the
     story-tpKa1 rebuild ran end-to-end on the deployment config's
     deepinfra Qwen4-35B-A3B (multi-round plan/build with recipes + fn:
     descriptions + loop guard). Remaining protocol learnings live in item
     16a-c (salvo-cap recovery, drift fence, plan pin); local CPU models
     stay insufficient — ops choice, revisit only with a protocol-gap
     evidence item.
  6. Plan-card UX: verified live in the story run (plan cards presented →
     chip-gated approval → multi-round build executed; typed-ok inertness
     holds in unit tests). NOT exercised: the UserStore.expert per-step
     review chip — unit-tested only; fold its first live pass into the
     next agent session.
  8. Security debt (tfjs-node chain): resolved by the 2026-12-17 audit
     (zero tf artifacts, npm audit 0); nothing actionable.
  9. dataPipes theme API: owner decision — keep the guarded flowTheme
     field-writes; the pin moved to datapipes ~0.4.0 (canvas resolution,
     4a67695) and dark-mode + light exports re-verified there
     (flowTheme.test.ts guard tests green in the 474/6 run). No upstream
     setTheme API needed.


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

## 33. decouple-agent-and-search — DONE (APPLIED + ARCHIVED 2026-12-26; deploy follow-up b remains)

- Item-33 addendum RESOLVED 2026-12-26: the archive order held (decouple first), the standalone-search "Structured-only results" delta merged clean.

- **What (owner task + 2 late additions)**: agent/search decoupled — a
  login-free standalone dataset search surface (toolbar magnifier,
  desktop + mobile), public search path in agentSearch.php (missing/
  invalid JWT = anonymous search, rows cap 25 + note), multi-select tray
  = the agent's discovery lock (lock bridge v2: per-dataset cached
  envelopes, flattened url union), per-dataset resource picker -> typed
  loader nodes (createFlowNode seam, url prefilled, unknown mimetypes
  uncheckable), owner add-ons: hourly embedding budget for ANONYMOUS
  searches ([SEARCH] embHourlyCap default 100/h, flock-guarded counter;
  429 over budget; valid JWTs unlimited) and a per-result info button
  (full title/name/portal/notes/url via .dsinfo expansion).
- **Artifacts**: openspec/changes/decouple-agent-and-search/
  (proposal + specs standalone-search NEW / dataset-search +2 ADDED
  requirements + agent-assistant MODIFIED-discovery-lock + ADDED
  selection-source, design D1-D8, tasks 24/24 done);
  `openspec validate` 0 issues. Verified: php -l; anonymous/malformed/
  authorized curl matrix (200 / 200-fallback / byte-identical; 429 at
  cap; JWT bypass after cap 200 with a fresh token); vitest 622 passed /
  7 skipped (new: standaloneSearch 6, standaloneLock 5, search-sheet 8
  incl. info-button + toolbar pins); vue-tsc clean; CDP DS-SMOKE ALL
  PASS 12/12 (logged-out /work: toolbar -> real public-path results
  (bw/ka-tp rows), tray -> agent pane lock display -> release clears
  both surfaces, picker rows with cap note, loadcsv node created on the
  canvas via the real seam, mobile 375px sheet contained — screenshot
  /tmp/opencode/ds-mobile.png, harness /tmp/opencode/dssmoke.mjs).
- **Archived 2026-12-26** as
  `openspec/changes/archive/2026-12-26-decouple-agent-and-search`
  (specs synced: agent-assistant lock MODIFIED + ADDED selection-source,
  dataset-search +3 anonymous/budget requirements, standalone-search NEW
  main spec incl. the late "Resource info preview per dataset"
  requirement — the info expansion now fetches the package set and lists
  every resource title/type/url distinguishable, capped at 8 with a
  remainder note; owner request from the deploy round);
  `openspec validate --specs` 15/0. **Remaining: (b) deploy follow-up:**
  `public/php/agentSearch.php` (search public path + embed budget),
  regenerated `generatedConstants.php` (TS/PHP/dist already synced),
  locales + frontend REBUILD (src bundle) travel with the next deploy;
  the production config.ini can optionally set `[SEARCH] anonRowsCap`
  (default 25) / `embHourlyCap` (default 100) — no change required;
  (c) the picker's loader publish can open the standard manual-download
  bridge on CORS-failing urls (existing app behavior; headless smokes
  need window.alert/confirm stubbed — noted in the harness).

## 34. add-geo-advanced-loaders — DONE (APPLIED + ARCHIVED 2026-12-26 as 2026-12-26-add-geo-advanced-loaders; specs synced)

- **Picker/info label follow-up (owner tmp/search.png round, 2026-12-26
  evening)**: corpus resource rows repeat the DATASET title, so the
  picker/info entries were indistinguishable (the karlsruhe
  FeatureServer round: ~8 urls differing only in layer index + where
  param). `resourceDisplayLabel()` (standaloneSearch.ts) derives the row
  label from the url when title == package title: path tail + up to 2
  meaningful query params (f/outFields/returnGeometry/... noise
  dropped); numbered rows (1 · …); url lines restyled readable
  (inherit+opacity+monospace, no more near-invisible light gray); type
  badges uppercase, "?" for unknown. NEW mapping:
  AGS FeatureServer/MapServer ".../N/query" urls -> loadgeo (empty
  mimetype ka-tp rows stay loadable under the structured-only search).
  Evidence: geoLoaders.test.ts 10 + datasetSearchSheet.test.ts picker
  pins; live /tmp/opencode/pickerlabels{.mjs,-kinos.png} (typeNames +
  download-filename labels render distinguishable).

- **What (owner task)**: two advanced (expert-mode) geo source loaders —
  `loadshapezip` (zipped ESRI shapefile archives, in-house binary
  readers in `src/services/shapefile.ts`: .shp/.shx geometry index,
  .dbf dBASE attributes, .prj CRS passthrough; point/line/polygon
  kinds; honest missing-member/unknown-code failures) and `loadwfs`
  (capabilities probe 2.0.0->1.1.0->1.0.0 in `src/services/wfs.ts`,
  layer select, GetFeature with the ADVERTISED json outputFormat —
  strict services reject the plain "json" shorthand: freiburg geoportal
  verified) — both publish FeatureCollections through the shared
  `src/services/geoPublish.ts` contract (LoadGeo's validation + cap +
  EPSG:25832 transform extracted; LoadGeo delegates). Owner add-ons:
  the structured vocabulary gains `shapezip` (STRUCTURED_FORMATS;
  structured chip, DB narrowing, picker typing follow) and the
  standalone search shows STRUCTURED-ONLY packages (services wfs urls
  type to loadwfs; pdf/aspx-only packages drop).
- **Artifacts**: openspec/changes/add-geo-advanced-loaders/
  (geo-nodes delta 2 ADDED requirements + standalone-search delta
  "Structured-only results", design, tasks 15/15); validate 0 issues.
  NOTE the archive-order dependency: decouple-agent-and-search MUST
  archive first (standalone-search main spec).
- **Verified**: vitest 631 passed / 7 skipped (new tests/geoLoaders.test.ts
  9: binary shp/dbf fixtures point+polygon+multipart, honest failures,
  WFS version fallback + localName XML parse, vocabulary/mapping/
  structured-only grouping pins); vue-tsc clean; npm audit 0; LIVE
  corpus evidence: the real LUBW Naturschutzgebiete.zip parses
  (>1000 features, CRS ETRS_89_UTM_Zone_32) and freiburg WFS
  capabilities lists layers (ms:pls et al.); CDP GEO-LOADERS SMOKE
  ALL PASS 4/4 (design import centers both advanced nodes on the real
  canvas, shapezip -> 1000-feature FeatureCollection in the pubstore,
  WFS -> ms:pls -> 20 Point features published with the 25832
  transform, zero failure warnings — screenshot
  /tmp/opencode/geoloaders.png, harness /tmp/opencode/geosmoke.mjs;
  the LUBW zip rides SAME-ORIGIN in the smoke — /data/tmp-nsg.zip —
  because rips-datenlink sends no CORS headers: logged-in deployments
  use the php proxy as usual).
- **Remaining (archive-time)**: archive the change AFTER
  decouple-agent-and-search (geo-nodes delta syncs onto the main
  geo-nodes spec; standalone-search delta merges the structured-only
  requirement); deploy = frontend rebuild only; the LoadWfs popover's
  layer select fills after the url configure (staged like LoadExcel
  sheets — the agent teaching names the two-step).

## 35. add-geo-append-node — DONE (APPLIED + ARCHIVED 2026-12-26 as 2026-12-26-add-geo-append-node; geo-nodes spec synced, validate --specs 15/0; no active changes remain)

- **What (owner request)**: the addrows-analog for the geo path —
  `geoappend` (expert mode, two featureset inputs A+B, one featureset
  out): stacks A's features followed by B's (`{...A,
  features:[...A,...B]}`), per-feature properties pass through
  (heterogeneous schemas), A's crs rides; combined set truncated at
  DATASET_LOADGEO_FEATURE_MAX with the explicit note; publishes only
  when BOTH inputs carry valid FeatureCollections (one-sided stays
  stale; wrong payloads answer port-naming diagnostics — "port B
  carries dataframe — needs a FeatureCollection"). Configless
  processor (gpcopy/gpmerge family: pop mixed, no options); msgOn/
  msgOff implemented (design-import sig booking; LoadGeo lacks them —
  loader nodes carry NO sigs in designs, roots listen to nothing).
- **Verified**: tests/geoAppend.test.ts (5: stacking order + properties
  + crs, cap truncation with note, port-naming refusals, nodeTypes/
  factory/INPUT_PORTS wiring pins; PubStore stubbed via vi.mock +
  hoisted stub — class-side split means the stub receives PRE-SPLIT
  keys); gates vue-tsc clean, vitest 639 passed / 7 skipped; CDP
  GEOAPPEND SMOKE ALL PASS (design import WFS+geojson+geoappend,
  explicit loader configures, geoappend published 22 = 20 WFS + 2
  geojson features; pointmap joined via the store seams — screenshot
  /tmp/opencode/geoappend-smoke.png, harness
  /tmp/opencode/geoappend-final2.mjs).
- **Remaining (archive-time)**: archive the change (geo-nodes delta
  syncs onto the main spec; order-independent of the other pending
  change); deploy = frontend rebuild only.

## 36. structured-only-search — DONE (APPLIED + ARCHIVED 2026-12-26 as 2026-12-26-structured-only-search; specs synced: dataset-search chip REMOVED + structured-only/migration/crawler ADDED, agent-assistant chips MODIFIED; validate --specs 15/0)

- **What (owner request)**: searching surfaces only loadable files.
  (a) ONE-TIME MIGRATION `tools/pgGeoTypesMigration.php` (dry-first CLI,
  pgMimetypesFromUrl pattern): 723 rows stamped `wfs` (service-only WFS
  urls), geojson 0 (the AGS query rows were already typed by the
  url-declared-format backfill), rerun zero = idempotent, non-loadable
  rows now 8,314 (hidden by the filter). (b) CRAWLER INFERENCE in
  pgCorpusLib urlDeclaredMime: service-wfs -> wfs, FeatureServer/
  MapServer N/query -> geojson (before the f=/format=/outputFormat
  fallback; verified wfs/geojson/shapezip live). (c) SERVER FILTER in
  agentSearch.php: structuredOnlyFrag() (pool subquery + outer rerank +
  both facet counts) over dataset.structuredSearchKinds
  (csv,json,geojson,xlsx,shapezip,wfs — shared constant) + wfs/ArcGIS
  url markers; a missing-pool-WHERE bug caught live by the curl
  matrix ("search query failed: Syntax error ... AND" — fixed:
  frag-only still emits WHERE). (d) CLIENT: the structured chip + the
  store's structured field + setStructured + the inject merge + the
  context-anchor token + the structuredDropped/structuredEcho paths
  REMOVED; loaderClassFor maps the stored 'wfs' mimetype -> loadwfs;
  STRUCTURED_FORMATS + wfs; locale keys searchFilters.structured*
  removed; searchFilters/scopeStructured/readRedundancy/agentReset test
  pins rewritten (chip removed, rows pass through, echo gone).
- **Verified**: php -l; curl matrix (schulplan n=5 all-loadable
  geojson/wfs, parken n=8 all geojson, 502->fixed); CDP chips ["Portal
  (Datenbank)","GovData (live)","Genesis","Filter zurück"] — structured
  chip GONE; suite 639 passed / 7 skipped; vue-tsc clean.
- **Archived 2026-12-26**. Former remaining: dataset-search REMOVED-chip +
  ADDED structured-only/migration/crawler + agent-assistant chip
  MODIFIED sync onto the main specs); deploy = php (agentSearch.php +
  pgCorpusLib.php) + frontend rebuild together; the migration is DONE
  on the local corpus — the production DB runs it once at deploy
  (order-free: the filter is forward-only).
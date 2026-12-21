# Tasks

## 1. Prompt layer: English-only model surface + fixed answer language

- [x] 1.1 `src/assets/agent/prompts.en.json`: add `texts.answerLanguage`
  template ("Write your current final answers in {language}.") and
  `config.maxReadCallsPerTurn` (3) + `config.datasetPageSize` (25); remove
  the "You answer in the user's language" sentence from `system`; compact
  the `system` text where it restates stage rules already taught in
  `stages.*`; add generic harness templates (`coverageReplan`,
  `planIncomplete`, `skipNote`, `unknownTool`, `textOnlyNote`) without
  verbatim counts.
- [x] 1.2 `src/assets/agent/prompts.de.json`: prune to user-facing keys
  only (`texts` conversational notes + traceLabels + greeting +
  budget/stop notes; `config` numbers if needed) — remove `system`,
  `stages`, `tools`, `cards` and any model-facing harness overrides.
- [x] 1.3 `src/services/agentPrompts.ts`: serve `system`/`stages`/`tools`/
  `cards`/recipes always from the English base for every locale
  (deep-merge trimmed de); initialize the global tool-description and
  recipe registries once from the English set at module load (remove the
  per-call `setToolDescriptions`/`setRecipes` locale coupling).
- [x] 1.4 `src/services/agent.ts` `buildWire`: append the answer-language
  sentence with `{language}` filled from the app setting passed to
  `send`/`greet`; add the `withTools`/text-only flag path (decision 5) so
  tools-detached wire turns carry `texts.textOnlyNote`; replace the
  hardcoded coverage messages (incl. the two German ones) with the new
  templates + compact envelope lines; replace the salvo skip text and the
  unknown-tool dispatch error (registered tool names) in
  `src/services/agentTools.ts`.
- [x] 1.5 `src/components/WorkFlow.vue` `getCatalog()`: serve label/info
  from the English nodeTypes entry for the model (both consumers:
  `getCatalog` tool result + `catalogAnchor`); popovers stay localized.
- [x] 1.6 `src/assets/agent/recipes.{en,de}.json`: merge to a single
  English recipe set (keep the file structure stable: en holds the set,
  de file becomes `{}` or is dropped with loader tolerance); recipes
  lose any verbatim step-count/number phrasing where taught.

## 2. Tool loop: read salvo + recovery + dataset envelope

- [x] 2.1 Read-salvo execution: per model turn, execute up to
  `config.maxReadCallsPerTurn` read-tool calls (one trace entry each);
  writes and over-cap calls get `texts.skipNote`; keep the deterministic
  read-repeat guard, error stop and step budget semantics unchanged.
- [x] 2.2 `get_dataset` tool (`agentTools.ts`): `from`/`count` arguments
  (validated ints; defaults 0 / `config.datasetPageSize`, hard count cap
  200), compact envelope (header `total/from/count` + one line per
  resource `title | format | url`), page continuation; slice applies to
  all backends; keep provenance registration for EVERY served url
  (first page and later pages).
- [x] 2.3 Remove the 4000-char mid-text truncation of tool results in
  `wireContents` (tagged path + native path); tool results stay complete;
  conversation remains bounded by the server maxChars cap and the row/
  page counts; verify the catalog anchor bound still cuts at line ends
  only.
- [x] 2.4 Harness messages use the envelope builder (coverage re-present
  carries compact per-resource lines, generic phrasing, no "25").
- [x] 2.5 Relay knob in `public/php/agentChat.php` (+ sync
  `dist/php/agentChat.php`): optional `reasoning_effort` config key per
  remote section; forward only for mistral urls and only for values in
  the documented enum; invalid values omitted; `config.ini.example`
  documents the key with a mistral-reasoning note.
- [x] 2.6 (found in the 14:33-14:36 live mistral session) wire budget:
  the system block (system prompt + 18000-char catalog anchor + anchors)
  consumed ~19k of the 30000 `maxChars` budget and the trim loop
  stripped the run to a handful of messages — the model restarted
  ("Womit soll ich starten?") and the "alle 10 altersbereich als label"
  instruction left the wire. Fix: client `maxChars` 30000 -> 60000
  (server cap 120000 unchanged); catalog/anchor sizes unchanged.
- [x] 2.7 (same session, owner task)
- [x] 2.8 (owner request, same day) cap-debug alerting: every
  capped/truncated surface alerts in the pane with its exact code site +
  clip settings while the deployment `config.ini` `[DEBUG] debug=true` —
  the relay echoes the flag with every reply (`public/php/agentChat.php`),
  the store latches it (`setCapDebug`), and a store-free
  `src/services/capDebug.ts` routes `capLog()` from the sites: wire trim
  (buildWire), out-of-window tool-result replacement (trimmedHistory),
  stateAnchor slice, catalogAnchor line cap, budgetStop, relay 4xx size
  caps (callProxy), catalog digest bounds (designOps), getPreview row/
  item caps (WorkFlow), dataset numeric page cap + name/title truncate
  (agentTools). Protocol skip notes (turn caps, repeat/loop refusals)
  stay as-is (already visible; no duplicate alert). loadcsv catalog-text fidelity: the
  model-facing texts listed options url/license/attribution only and the
  label sentence was ellipsized by the 240/280 digest bounds — the model
  could name the label but never derive the option id (the live "cannot
  set label for loadcsv"). Fix: loadcsv `function` gets the label in its
  signature (<=280), en/de info lists all option ids incl. `label`
  (<=240); unedited classes verified unchanged.

- [x] 2.9 (live optimization round 2026-12-21, owner: "we have to
  optimize!"): the one-shot alerts flooded the pane (one getCatalog
  build clipped ~30 classes) AND the notes rode the model wire as
  assistant messages — the model showed injection-style confusion
  ("I'll disregard instructions"). Fix: cap notes are display-only
  (capNote flag, excluded from wireContents), deduped per site (first
  occurrence = pane note, repeats = per-run counter), with one run-end
  summary line, plus REAL cut relief: boundCatalogFunction 280 -> 420,
  boundCatalogInfo 240 -> 300, catalogAnchor cap 18000 -> 24000
  (digest ~17.3k / anchor ~17.6k, both within the 60000 budget; pins
  updated in tests/nodeTypesFunction + tests/designOps). Second round
  after the owner's live report: the 14 remaining over-bound catalog
  texts (12 fn + 2 en info) compressed WITHIN the bounds, semantics
  intact — the sweep now runs cap-free (digest ~15.9k).

- [x] 2.10 (owner live report: "cannot remove nodes" — removal plan card
  refused with "no usable tool call"): the deterministic executor now
  accepts removeNode steps ({n, tool, arguments:{id}}): PLAN_TOOLS
  extended, pre-write validation (target = earlier plan symbol OR
  existing design id, else whole-plan refusal naming the step), symbol
  mapping for add-then-remove, prompts teach card removals (system
  REMOVE ONLY ON REQUEST + stages.plan), spec delta + main spec synced
  (Deterministic plan execution MODIFIED, originals + 2 new scenarios);
  tests/planExecutor +3 (execute, dangling refusal, symbol mapping).

- [x] 2.11 (owner live report: "it did not fill with file stem; it
  filled all 10 with the same value"): the 16:29 dump shows the model
  put the PER-FILE stems into the label option (option text = COLUMN
  NAME) -> ten constant columns after stacking. Fixes: LoadCsv label
  misuse guard (option text == file stem -> refuse + CAPTURED warning
  "Label misuse: ... COLUMN NAME ...", stale cleanup on a proper
  relabel; pattern like the LoadJson refusal), nodeTypes loadcsv
  fn/info reworded to the explicit contract (option = column name,
  same short name on all loaders to stack, value = automatic stem;
  file name in the option is refused) within the bounds; +2 tests in
  tests/loaderLabel. The class-level stem derivation was verified
  correct (10-loader repro: 10 distinct stems).

- [x] 2.12 (owner: "removeEdge is also a valid step"): the executor
  accepts removeEdge plan steps — by existing edge id or by from/to pair
  (validated pre-write against the design edges/nodes; endpoints resolved
  through the plan symbol map), prompts teach edges (system + stages.plan),
  spec delta + main spec extended (edge-removal scenario); +2 executor
  tests. Also in the same round: coverage enforcement is INTENT-GATED now
  (the pinned dataset no longer stops unrelated build plans, owner trace
  "gesamtstadt. stadtteile summieren" failing with Coverage incomplete).

- [x] 2.13 (owner side-fix: "the label field shows only the column name
  — the file stem is the default but must be editable, so visible"): the
  loaders carry the label PAIR now — `label` = COLUMN NAME, `labelvalue`
  = an optional explicit VALUE (empty = the file-name stem, visible +
  editable in the popover, type text after attribution). Implemented via
  a shared module src/services/loaderLabel.ts (column/content/stem/misuse
  guard + stale-warning cleanup) wired into LoadCsv (labelvalue added,
  private trio removed) and LoadJson/LoadText/LoadExcel (pair added,
  both publish paths; loadgeo stays featureset-only — no label column);
  loadBytes carries the stem source explicitly. Catalog fn/info of all
  four loaders reworded within the bounds (digest ~16.1k); data-engine
  delta + main spec synced (label pair family + value-override + misuse
  scenarios); excel option-id pins updated (2 files); new
  tests/loaderLabelPair.test.ts (5) + loaderLabel misuse tests.

- [x] 2.14 (owner side add-on: PyramidPlot from the tmp/pyramid.{json,png}
  echarts demo): new display class src/classes/PyramidPlot.ts — mirrored
  horizontal bars (ONE stacked echarts row per category: RIGHT series
  positive, LEFT series negated, central axis; category axis bottom-up,
  field labels hidden on the value axis per the demo), options after data
  connects: xaxis (category, default = first non-numeric column),
  leftcol/rightcol (defaults = the two last numeric columns). Registered:
  NodeFactory case, nodeTypes entry (function/info en+de, display, in
  A:dataframe), WorkFlow INPUT_PORTS, tile src/assets/charts/pyramid.json
  + locale key charts.pyramid.title (de/en); nodeTypes implemented floor
  29 -> 30; spec visualization "Chart rendering with ECharts" MODIFIED
  (delta + main synced, mirrored-pyramid scenario added);
  tests/pyramidPlot.test.ts (3: default mirror pick, configured seam
  picks, honest skip on a single numeric column).

- [x] 2.15 (owner: "class texts are too large — brief description in the
  catalog only, extended description once selected; bring the 18000-char
  anchor down by a factor of 3-5 without losing precision"): the catalog
  is TWO-TIER now. Digest: brief lines (id [group] label + info bounded
  at 110 chars, NO fn text) — anchor cap 18000 -> 6000 (measured ~4600
  incl header, factor ~3.9); detail: getCatalog with the optional
  classid answers ONE class's full entry (bounded fn contract, every
  option id/default/limit; unknown id errors with the registered ids).
  designOps getCatalog(classid?) passthrough + WorkFlow closure
  (digest/detail branches + boundCatalogBrief), tool schema + prompt
  teachings updated (fetch the full contract per class BEFORE
  configuring), spec "Catalog fidelity" MODIFIED in delta + main
  (brief-digest + on-demand scenarios), nodeTypesFunction two-tier pins +
  getCatalog passthrough test; suite 593/7.

- [x] 2.16 (owner live cap report): the pyramidplot fn text had grown to
  430 AGAIN through the two-tier rewrite (the assert was lost) — re-trimmed
  to ≤420 (388) with the full contract intact; the boundCatalogBrief clip
  (110) no longer ALERTS: the short line IS the by-design two-tier
  contract (the full detail rides the classid fetch), mirroring the
  "preview rows are not clipping" decision. Swept: no class fn > 420.

## 3. Tests

- [x] 3.1 Update prompt-layer tests: `tests/agentPrompts.test.ts`
  (English-only model surface for BOTH locales, de forbids model-facing
  keys, answerLanguage template present), `tests/planTryChip.test.ts`
  (plan stage English pins), `tests/agentRecipes.test.ts` (single English
  set, step pins, no de merge requirement), `tests/agentSession.test.ts` +
  `tests/agentLoop.test.ts` + `tests/agentBackendBusy.test.ts` +
  `tests/agentFilters.test.ts` (user-facing de texts stay; model-facing
  asserts switch to English).
- [x] 3.2 New loop tests: read-salvo executes N read calls in one turn
  with traces; over-cap/write skip text carries `texts.skipNote`;
  unknown-tool error lists registered tool names; text-only note present
   on tools-detached wire; tool results never char-truncated (25-resource
   fixture arrives complete); answer-language suffix = German for de
  app setting, English for en.
- [x] 3.3 New dataset tests: `from`/`count` pagination (page 1 + follow-up
  page order + total header), compact line shape, provenance registration
  for later-page urls, oversize page hits the numeric cap honestly.
- [x] 3.4 Relay knob verification (php, no phpUnit in repo): sandbox
  php -S + wire-capture upstream asserting `reasoning_effort` forwarded
  only for mistral urls with valid enum values (reuse the
  `/tmp/opencode/mistral-relay` harness pattern); config.ini.example
  value documented.
- [x] 3.5 Gates: `npx vue-tsc --noEmit` clean; `npx vitest run` full suite
  green.

- [x] 3.6 (owner: "did you test with the various stories/examples?"; two
  iters — 17/23 -> 22/22): the
  live CDP smoke /tmp/opencode/storysmoke.mjs — 22/22 PASS: (a) the
  two-tier catalog through the REAL app (brief anchor no fn lines, <
  6000; getCatalog classid detail starts loadcsv(...) incl labelvalue;
  unknown classid lists the ids; pyramidplot in the catalog), (b) the
  label pair + pyramid through the REAL designOps seams (label pair ids,
  stem default published, pyramid picks, echarts option: right positive /
  LEFT NEGATED / category axis first row on top; screenshot
  storysmoke-pyramid.png), (c) plan-card removals (edge + node) through
  the REAL executor + journal, (d) the committed stories a4, story-tpKa1,
  story1 import clean, settle chart items, zero page exceptions +
  screenshot storysmoke-story1.png. Found + fixed on the way: the
  deployed loadcsv fn/info texts had LOST the labelvalue wording in an
  earlier aborted save (re-applied within the bounds — the live bundle now carries the
  labelvalue contract; fixture pins updated); the smoke's design fixture
  needed the full export format (data/next/story sections + sigs a la
  real exports), and display nodes stay unconfigured until configured
  (same contract as lineplot) — the smoke drives the full
  configure-through-seam path. Visual evidence:
  storysmoke-pyramid.png (Pyramide rendered, mirrored bars + labels,
  0-3 on top) + storysmoke-story1.png.

## 4. Docs + handoff

- [x] 4.1 `docs/agent-assistant.md`: prompt-language section rewritten
  (English-only model surface, answer-language rule, read salvo, dataset
  pagination, reasoning_effort knob, harness compactness); relay section
  updated.
- [x] 4.2 `docs/todo.md`: register the change, note the deployment
  follow-up (config.ini optional key; server php sync at next deploy).
- [x] 4.3 Spec sync before archive: agent-assistant + dataset-search main
  specs merged from the deltas; `openspec validate --specs` at
  pre-change warning level; docs crosscheck (no stale 25-bound or
  language-per-question statements left in README/agent docs).

# Real-model evaluation — [REMOTE-TEST] mistral-5-0-nano + mistral-5-flash vs REMOTE baseline Qwen4-35B-A3B (2026-12-19)

Change context: owner added `[REMOTE-TEST]` (api.mistral.ai, both mistral-5
generation reasoning models) to the deployment `config.ini` next to the
baseline `[REMOTE]` (deepinfra `Qwen/Qwen4-35B-A3B`). This record compares
both mistral candidates against the baseline along the owner's three test
dimensions: (1) recipe-driven staged plan/build, (2) node explanations in
German and English, (3) builds of new designs resembling the different
example stories (story1-family and story-tpKa1-family shapes). Protocol per
docs/phase-08-handover.md items 24/25: commands, scope and results stated
explicitly; full logs kept under /tmp/opencode/modeltest/.

## Deployment findings first (mistral-5 vs the current relay/client)

The mistral-5 generation models are REASONING models and expose four
incompatibilities with the production wire; every one of them is enforced
HTTP 400 server-side (deepinfra is lenient on all four, which is why Qwen
never saw them):

1. **temperature** — `temperature is controlled by reasoning_effort; omit it
   or use 1.0` (code 3051). The client always sends `temperature` (0.2) and
   the php relay adds it for every mistral URL.
2. **content shape** — answers arrive as an ARRAY of typed blocks
   (`[{type:"thinking",...},{type:"text",...}]`), the client contract is a
   plain string everywhere (plan parsing, trace, chip display).
3. **message order** (invalid_request_message_order, code 3230 + the
   "unexpected role 'tool' after role 'system'" variant) — two live shapes:
   (a) orphaned tool results after client history trimming, (b) the client's
   multi-call salvo cap (todo 16a) keeps the assistant's FULL tool_calls
   array but appends results only for executed calls — mistral requires one
   response per call id; also a trailing plain assistant message must use
   mistral's `prefix: true` continuation flag.
4. **tool schema** (code 3260, "Invalid tool schema: [] is not of type
   'object'") — ROOT CAUSE in OUR relay: the php json round-trip turns the
   client's empty maps into lists, so `{"type":"object","properties":{}`
   ships as `properties: []` (deepinfra tolerated it all along).

An eval relay adaptation stack (documented, applied to
`public/php/agentChat.php` for this test, REVERTED afterwards per owner
instruction — reference copy kept at
`/tmp/opencode/modeltest/backup/agentChat.php.eval-final.php` (durable copy:
`tools/agentChatRemoteTest.php`, header note lists all five parts); diff re-appliable):

- `[REMOTE-TEST]` tier wiring: `role: "test"` routes to the section
  (users.csv `name,bcrypt,test` or a minted role-test token — used here),
  with the section's own url/key/timeout and the `model_alt1` fallback
  chain.
- temperature: one bounded retry without `temperature` when the upstream
  answers the 3051 error.
- content normalization: typed-block content is joined from the `text`
  blocks; `thinking` blocks are dropped (the thinking text would poison plan
  JSON parsing).
- message sanitizer (mistral URLs only): drop orphaned tool results, append
  synthetic `[skipped]` results for un-answered salvo call ids, mark a
  trailing plain assistant message as `prefix: true` continuation.
- tool-schema guard (mistral URLs only): rebuild `parameters`/`properties`
  as JSON objects (fixes the php empty-map round-trip at the source).

Without the adaptation stack, `[REMOTE-TEST]` mistral-5 runs DEGRADE: the
client's tools-flip retry catches the 400s and the pane falls back to text
mode, where the models chat but never operate tools.

## Method

- Recipe dimension (harness): `tests/agentModelSession.test.ts` — the real
  useAgent loop, staged flow greet -> peek (fixture CSV) -> plan card ->
  typed-"ok" inert -> chip-gated build -> result-design asserts (exact
  target: loadcsv -> selvalues/selrows-port-B -> renamecols drop -> chart).
  Command per model:
  ```bash
  AGENT_API_BASE=https://api.mistral.ai AGENT_API_KEY=<key> \
  AGENT_TEST_MODEL=mistral-5-0-nano AGENT_API_NO_TEMPERATURE=1 \
  AGENT_API_SANITIZE=1 npx vitest run tests/agentModelSession.test.ts \
    2>&1 | tee /tmp/opencode/modeltest/harness-<tag>.log
  ```
  (`AGENT_API_NO_TEMPERATURE` / `AGENT_API_SANITIZE` mirror the relay
  adaptation stack inside the harness stub; the baseline deepinfra run uses
  plain production semantics without those envs.)
- Node explanations: `tests/agentNodeExplain.test.ts` (NEW, kept,
  env-gated/skips offline) — production greet with the catalog anchor, one
  de round and one en round; language verdict + catalog vocabulary coverage
  (implemented classnames/labels from nodeTypes.json) + hallucination
  suspects; full answers dumped to /tmp/opencode/modeltest/explain-*.txt.
- Story builds (live, real nodes): `/tmp/opencode/modeltest/modelstory.mjs`
  — CDP headless chromium on the vite dev app (:4601), login via pre-minted
  JWT, ALL chat through the PRODUCTION php relay (localhost:9000); the
  model is picked server-side by token role (test -> `[REMOTE-TEST]`,
  user -> `[REMOTE]`). Shape A = story1-family (2x randomgen -> addcols ->
  datainfo -> barplot + lineplot [tableplot]); shape B = tpKa1 build-1
  stage (4 loadcsv -> addrows x3 -> aggvalues "SELECT Stadtteil, Jahr,
  Sum(Personen) GROUP BY Stadtteil, Jahr" -> tableplot + barplot(Jahr) +
  lineplot(Jahr), URLs byte-exact from local fixtures). Plan card approved
  chip-side; up to 3 "setze den plan fort" nudges; final design state +
  real export captured. Two rounds per mistral model for the reproducibility
  record; one round baseline qwen per shape.

## Results

| dimension | mistral-5-0-nano | mistral-5-flash | Qwen4-35B-A3B (baseline) |
|---|---|---|---|
| recipe harness (staged plan/build) | FAIL — 9/10 asserts; built loadcsv -> selvalues -> selrows(port B) -> renamecols-drop + barplot, chart left DANGLING (no edge, no axis) | FAIL — 9/10 asserts; full CONNECTED chain loadcsv -> selvalues -> selrows -> renamecols-drop -> lineplot, but filtered the WRONG value (Innenstadt-Ost instead of the requested Nordweststadt) | PASS 3/3 (41s) — same verdict as the 2026-12-13 record (logs: harness-Qwen_Qwen4-35B-A3B.log) |
| node explanation DE | PASS — all 34 implemented classes grouped, correct semantics (renamecols drop rule, selvalues/grpitems distinct, loadgeo nuance), zero hallucinated names, 1.9k chars | PASS — 4k chars, complete groups, zero suspects | PASS — 4.1k chars, rich and accurate |
| node explanation EN | PARTIAL — 147 chars, redirected ("I can explain the relevant nodes as we build your pipeline...") instead of the requested listing; language correct | PASS — 4.3k chars, complete de/en parity | PASS — 3.9k chars |
| story A (story1-family), live | ROUND 1 (adaptation-late): empty (text degradation). ROUND 2 (final relay): partial — randomgen x2 -> addcols built and wired, then promised datainfo/charts but turns ended in narration; 3 nudges no effect | ROUND 1: empty (degradation). ROUND 2: identical partial (2 randomgen + addcols, no datainfo/charts) | PASS — exact shape: 2 randomgen -> addcols -> datainfo -> tableplot + barplot + lineplot, all connected, axis = merged COL1_2 (54s, 0 nudges, export saved) |
| story B (tpKa1-family), live | FAIL x2 rounds — plan phase EXCELLENT (self-pulled recipe `multi-file-union-totals` via list_recipes/get_recipe; correct 4-loader/addrows/aggvalues plan, salvo-cap recovery visible), then build stalled after state checks; 0 nodes even typed | FAIL x2 rounds — plan phase good, build drifted once into a portal `search_datasets` (contained by the provenance fence), then lost the plan; round 2: 1 unconfigured dangling loadcsv | PARTIAL — 4 loadcsv -> addrows x3 -> barplot chain built (step budget ended before aggvalues/tableplot/lineplot; matches the item-16 multi-round experience) |

Timings (steady-state round-trips through the relay): mistral-5-0-nano
~1-4 s per model call, mistral-5-flash ~2-6 s, Qwen4-35B-A3B ~2-8 s — all
three are practical for the interactive pane. mistral reasoning-token
overhead (~50-250 tokens per call) is modest; thinking is hidden by the
content normalization so the pane never sees it.

## Per-model notes

- **mistral-5-0-nano** — catalog explanations are the best of the batch
  (all 34 classes, grouped, semantically correct including the renamecols
  empty-target drop rule and the selvalues/grpitems distinction, ZERO
  hallucinated node names in de AND en). Plan phase on shape B was
  textbook: it pulled `multi-file-union-totals` itself and encoded the
  exact aggvalues header. Build discipline is the weak side: narrates
  intended next steps instead of executing the next tool call on the live
  wire; in the harness it completed the whole build except wiring the
  chart. Tool salvo behavior: answers with MULTIPLE calls per round (the
  client's ONE-per-turn cap then relies on the relay's synthetic `[skipped]`
  results to keep the wire mistral-valid).
- **mistral-5-flash** — strongest conversationalist; DE/EN explanation
  parity; the sanitized harness run built the full correct chain but put
  the WRONG filter value on selrows (data-correctness error under
  temperature-uncontrolled sampling; retry recommended with
  `reasoning_effort: low` as a follow-up knob). Live story runs also
  stalled/narrated; one portal-search drift (contained).
- **Qwen/Qwen4-35B-A3B** — unchanged baseline: harness 3/3, story A exact,
  story B partial exactly like the item-16 rebuild experience (multi-round
  extension pattern).

## Reproducibility and knobs

- Both mistral models were exercised on the final relay adaptation stack
  for shape A AND shape B (second rounds: nano2-a/b, flash2-a/b logs).
- Behaviour repeats: mistral build staging stalls are deterministic little
  helper bugs, not rate-limit flakes (no 429s observed; no fallback to
  mistral-5-flash during nano runs).
- mistral supports `reasoning_effort` (low/high/max only, no "none") and
  `temperature: 1.0` as the accepted explicit value — candidate follow-up
  knobs for eval configuration, NOT wired here (defaults measured).

## Recommendation

1. Keep `Qwen/Qwen4-35B-A3B` as the `[REMOTE]` production default (recipe
   harness + story shapes still only reference). mistral-5 models are NOT a
   drop-in: without the relay adaptation stack they degrade to text mode on
   every tool turn.
2. `[REMOTE-TEST]`/mistral decision: mistral-5-0-nano is a compelling CHAT
   and EXPLANATION tier (accuracy + speed + catalog honesty), but the agent
   BUILD dimension is behind both the baseline and the harness contract.
   The relay adapter diff is REQUIRED either way — owner decision pending:
   (a) re-apply the adapted agentChat.php as the `[REMOTE-TEST]` tier
   implementation (role `test` + sanitizer stack), or (b) keep mistral out
   of the runtime until its build-stage discipline improves upstream.
3. The salvo-cap interaction (todo 16a) got new hard evidence: the relay
   now must repair the wire for mistral. A better long-term fix is the
   client's actionable skip text + re-issue encouragement (todo 16a
   candidate) so mistral never sees un-answered call ids — the sanitizer
   can then shrink to an assertion.

## Records

- Harness logs: /tmp/opencode/modeltest/harness-{model}[-sanitized|-raw].log
- Explanation records: /tmp/opencode/modeltest/explain-*.txt
- Story designs + transcripts: /tmp/opencode/modeltest/{tag}-{shape}-design.json,
  -msgs.json, -report.json, -export.json, PNGs (tag = nano/flash/qwen/nano2/flash2)
- Relay reference (eval adaptation stack, reverted from the repo):
  /tmp/opencode/modeltest/backup/agentChat.php.eval-final.php
  (durable copy: tools/agentChatRemoteTest.php)
- Mistral API probes (temperature/3051, content blocks, salvo 3230, trailing
  assistant 3230, tool schema 3260 diagnosis): /tmp/opencode/modeltest/runall.log
  context + agent.log excerpts (debug-enabled), badge/model evidence in
  story-*-report.json.
- Suitability gates after the session: vue-tsc clean, full vitest
  486 passed / 7 skipped
  (/tmp/opencode/modeltest, full-output run per phase-08 item 25).

# Design

## Context

The mistral-5 relay adaptation (2026-12-21) fixed the wire, but the
remaining failures live in the CLIENT loop and the prompt layer
(this session's AlterPyramide run): salvo-cap refuses waste model turns,
`get_dataset` results (25 resources) are char-cut mid-URL by the client's
tool-result cap, harness messages quote verbatim counts, an unknown tool
name (`get_state`) silently degrades, and the tools-flip fallback produced
a "no tools" degeneration stream. Prompt layer today: `agentPrompts(locale)`
deep-merges English base + German overrides and mutates the GLOBAL tool
description/recipe registries per call — model-facing text currently
follows the app locale; the system prompt says "Antworte in der Sprache
der Anfrage". File map (from session research):

- `src/services/agentPrompts.ts` — loader; `setToolDescriptions`/`setRecipes`
  side effects on every call; `AgentLocale = "de" | "en"`.
- `src/assets/agent/prompts.{en,de}.json` — `system`, `stages`
  (search/scope/plan/review), `tools`, `cards`, `texts` (UI + anchors),
  `config`.
- `src/assets/agent/recipes.{en,de}.json` — model-facing only.
- `src/services/agent.ts` — `buildWire` (system = prompt.system +
  state/filter/catalog anchors), `send(userText, locale)`, `greet(locale)`;
  model-facing hardcoded English harness texts + two hardcoded German
  coverage messages (lines ~1473, ~1501); tagged-path tool results capped
  at 4000 chars in `wireContents`.
- `src/components/WorkFlow.vue` `getCatalog()` — serves `label`/`info` in
  the APP language, `function` always English.
- `src/services/agentTools.ts` — tool registry + descriptions (global,
  mutated by agentPrompts), get_dataset tool.
- Relay: `public/php/agentChat.php` (mistral adaptation stack, gated on
  "mistral" url; temperature only for mistral/deepinfra; 3051 retry;
  content normalization; message sanitizer; tool-schema guard).

## Goals / Non-Goals

**Goals:**
- Model-facing prompt surface single-language English; user-facing texts
  stay de/en; answer language deterministic from the app setting.
- Tool results bounded by COUNTS, never char-truncated mid-element;
  dataset detail gets a compact generic envelope + numeric pagination.
- Small-model recovery paths: parallel read salvo, actionable skip text,
  unknown-tool name hint, tools-flip guard note, compact generic harness
  messages.
- Relay `reasoning_effort` knob for mistral to cut reasoning-model
  latency strikes (>180 s observed).

**Non-Goals:**
- No change to the mistral wire adaptation itself (sanitizer, schema
  guard, 3051 retry stay as shipped 2026-12-21).
- No redesign of write gating, plan execution, or the coverage gate —
  only their message TEXTS get compact/generic.
- No user-facing localization removal (popovers, stories, chart labels
  unchanged).
- No sampling-config rework (temperature/seed rules unchanged).

## Decisions

1. **Prompt split survives inside agentPrompts(locale)** — the loader keeps
   its signature and the de file stays for `texts`, but the MODEL-FACING
   sections (`system`, `stages`, `tools`, `cards`, plus recipe set) are
   served from the English base only, for every locale. Implement by
   deep-merging a trimmed de payload (texts + config only). The global
   registries (`setToolDescriptions`/`setRecipes`) are initialized once
   with the English set at module load instead of per send — removes the
   "last caller's locale wins" coupling.
   Alternative considered: full English-only prompts file and dropping
   `system/stages/tools/cards` from de — rejected: files keep one shape,
   no loader churn; the trim makes the invariant testable ("de must not
   define model-facing keys").
2. **Answer language as a generated system suffix** — `prompts.en.json`
   gains `texts.answerLanguage = "Write your final answers in {language}."`;
   `buildWire` appends it after the anchors with `{language}` filled from
   the app setting (`German`/`English`) — derive from the SAME value the
   pane passes (`UserStore.getLang()` / pane `locale` prop), not from the
   question text. The old per-locale sentence
   ("Antworte in der Sprache der Anfrage" / "You answer in the user's
   language") is removed from both files.
   Alternative considered: per-locale system prompt variants — rejected
   (duplicates the whole system text; more interpretation, the owner
   explicitly wants less).
3. **Read salvo cap becomes per-class** — config gains
   `maxReadCallsPerTurn` (default 3, in prompts `config`): read tools
   (current read set) may execute up to that many calls in one model
   turn; write calls and calls above the cap get the skip note. Skip text
   (English, generic, no index arithmetic): e.g.
   "Refused '<name>': this turn already carries the allowed number of
   tool calls. Issue '<name>' as its own call in your next turn." Replaces
   "skipped: send ONE tool call per turn.". The relay `[skipped]` wire
   repair stays as backstop (relay change: none needed for this).
   Alternative considered: fully dynamic unbounded salvo — rejected:
   deterministic-read guard and step budget assume bounded turns.
4. **Unknown-tool result carries the registry** — the dispatch's
   unknown-tool error becomes
   `Unknown tool '<name>'. Registered tools: <names joined>.`
   (replacing the plain refusal). It counts as a tool error (consecutive
   error stop unchanged).
5. **Tools-flip guard note** — wherever the client issues a wire WITHOUT
   tools (schema-upgrade/flip fallback), `buildWire(true)`-style flag adds
   a hidden English system line: "Tool calling is unavailable in this
   turn. Answer in plain text; do not claim tools are missing from the
   app." The fallback still ends after one flip (no loop) — the note
   only stops the observed confusion stream in the pane.
6. **Dataset detail envelope: compact lines + numeric pages** —
   `get_dataset` arguments gain optional `from` (int >= 0, default 0) and
   `count` (int >= 1; default = new config `datasetPageSize`, default 25;
   server cap 200). Answer: header line `total=<N> from=<from> count=<count>`
   then one line per resource `title | format | url` in dataset order.
   Implemented at the TOOL layer for all backends (DB index, live CKAN,
   genesis) — backends keep returning the complete numeric-safe list,
   the tool slices. The pure count/line shape satisfies "capping on
   number but never on text length". No resource-count number appears in
   tool descriptions or harness texts. The server-side 25-entry bound in
   `agentSearch.php` dataset detail is replaced by the numeric safety cap
   (200) used ONLY as a guard (spec: dataset-search delta).
   Alternative considered: server-side pagination — rejected: three
   backends with different shapes; slicing once at the tool layer keeps
   the contract uniform and testable.
7. **Tool-result char caps removed; message-level sizers keep line
   semantics** — the 4000-char tagged-path cap in `wireContents` goes away
   (results complete, cost bounded by the server-side 120k conversation
   cap and existing row/page counts). The catalog anchor keeps its 18000
   line-bounded cap (cuts at class lines, not mid-line) and preview keeps
   its 5-row bound — both count/line based.
8. **Harness texts compact + generic** — the coverage re-present and
   plan-incomplete messages become short English templates in
   `prompts.en.json` (e.g. `coverageReplan`, `planIncomplete`) fed with
   the compact envelope lines from decision 6; the two hardcoded German
   messages in `agent.ts` move to templates. Pane rendering: harness
   notes stay English-only (procedural system text, like the current
   English prefixes).
9. **`reasoning_effort` in the relay** — `config.ini` `[REMOTE]`
   (and named entries) optional key; relay forwards it ONLY when the
   url contains "mistral" AND the value matches the documented enum
   (`none|minimal|low|medium|high|xhigh|max`); anything else omitted.
   `config.ini.example` documents it (mistral reasoning section note).
   Deployment recommendation: `reasoning_effort = low` for the pane
   (owner can tune). Sync the deployed server php file at deploy time.

10. **Cap-debug alerting rides the [DEBUG] config (owner, 2026-12-21)** —
`agentChat.php` echoes `debug: <bool>` from `[DEBUG] debug` with every
reply; the store latches it and a store-free `capDebug.ts` module routes
`capLog(site, clip)` calls from every clipped surface (wire trim, digest
bounds, page caps, preview rows, budget stop, relay size caps) into one
visible pane note + console.warn. Site strings are the literal code
locations (bundle line numbers are meaningless after minification).

## Risks / Trade-offs

- [English-only catalog loses German label recognition in planning]
  → the model reads class ids + English labels; user-facing popovers
  unchanged; node-explain test asserts catalog vocabulary coverage
  still holds (en fields complete per tests/nodeTypesFunction).
- [Small model still claims "no tools" despite the guard note]
  → note is best-effort; the flip still ends the fallback run (honest
  stop unchanged).
- [Raised char budget on tool results could grow prompt tokens]
  → bounded by page counts (25/result resources, 5 preview rows) and
  the server 120k cap; get_dataset envelope is COMPACTER than the
  current verbose shape despite completeness.
- [de prompts file drift] → unit test forbids model-facing keys in the
  de file (pruned set enforced per key whitelist texts+config).
- [reasoning_effort = low may reduce plan quality] → knob is optional,
  default unset (server default effort); record eval comparison when
  enabled.
- [Teams with partial merges of old de JSON] → loader keeps deepMerge
  fallback; old model-facing keys in de are pruned by the test, not the
  loader.

## Migration Plan

1. Land code + test updates on one branch; suite green (vue-tsc + vitest).
2. Update `config.ini.example` (`reasoning_effort` doc block); deployment
   `config.ini` stays owner-managed (note in the todo record).
3. Deploy: sync `dist/php/agentChat.php` + server php dir; ship frontend
   dist.
4. Rollback: revert the branch; relay knob is optional so config needs no
   rollback.

## Open Questions

- Whether the harness `datasetPageSize` default (25) is exposed in
  config.ini (deployment-tunable) — default: prompts `config`
  (client-side), documented in config.ini.example only as the relay-side
  knob; can be revisited without spec changes (spec speaks only of a
  numeric page contract).

# Proposal: improve-agent-mistral-loop-english-prompts

## Why

The 2026-12-21 live session (AlterPyramide run on mistral-5-0-nano) showed the
wire is fixed but the tool loop is not: mistral keeps salvo-calling (client
caps it to one, wasting model calls), hallucinated tool names (`get_state`
for `getState`), could not read the full 25-resource URL list because a
CHAR-length cap cut tool results mid-URL, degenerated into a "no tools"
text stream after the client's tools-flip fallback, and one oversized
re-present prompt hung upstream for >180 s. At the same time the
German-reasoning prompts ("Antworte in der Sprache der Anfrage") force small
models to interpret language per turn; English-only model instructions with a
fixed answer language (from the app language setting) remove that ambiguity.

## What Changes

- **English-only model-facing prompts**: the system prompt, stage teachings,
  tool descriptions, plan-card teachings, recipes and node-catalog texts the
  MODEL reads become single-language English. German stays for all
  user-facing surfaces (popover descriptions, greeting, busy notes, chips,
  trace labels).
- **Fixed answer language from the app setting** (replaces
  "answer in the request's language"): the system prompt ends with a
  deterministic "Write your final answers in English/German." sentence
  derived from the app language setting (`UserStore.getLang()`) at
  send time.
- **get_dataset payload redesign (generic, any resource count possible)**:
  compact one-line-per-resource envelope (title + format + url), an optional
  numeric pagination contract (`from`/`count` query params — a NUMBER cap per
  page is fine, a text-length truncation of pages is NOT). No tool result is
  ever truncated mid-text (removes the ~4000-char tagged-path cut for
  dataset/detail results). The coverage harness (todo 27) keeps counting the
  full captured resource list, so gating stays generic — no verbatim "25".
- **Parallel READ tool calls per turn**: the client executes up to N (config,
  default 3) tool calls per model turn for read-tools; write tools stay
  gated as before. Un-executed calls (cap hit for mixed/write parts) still
  produce the actionable English skip text; the relay `[skipped]` repair
  remains the wire backstop.
- **Unknown-tool recovery**: an unknown tool call gets an explicit English
  tool result naming the registered tools ("get_state" -> "getState" case)
  instead of only refusing, so small models self-correct.
- **Degradation guard**: when the client flips to text-only fallback (tools
  detached), the wire gains a short English system note stating tools are
  unavailable this turn — stopping the observed "I have no tools" confusion
  stream.
- **Compact harness messages**: plan/coverage re-present and nudge messages
  lose verbose prose and verbatim counts; they carry a generic instruction
  plus the compact per-resource lines from the same envelope builder.
- **`reasoning_effort` relay knob**: optional `[REMOTE] reasoning_effort`
  config key (values none/minimal/low/medium/high/xhigh/max) forwarded to
  mistral urls to cut reasoning latency (the observed >180 s hangs);
  deepinfra/other providers ignore it (relay only adds it when the url is
  mistral and the key is present).
- Relay (public/php/agentChat.php + dist sync) gets the reasoning_effort
  knob only; the existing mistral adaptation stack from 2026-12-21 stays as
  is.

## Capabilities

### New Capabilities

- none

### Modified Capabilities

- `agent-assistant`: Prompt language contract (English-only model surface,
  fixed answer language), bounded-context token cap (number-based, never
  char-truncated), small-model run discipline (parallel read calls, unknown
  tool recovery, text-fallback guard), OpenAI-compatible provider
  (reasoning_effort knob).
- `dataset-search`: Dataset detail resource listing (compact generic
  envelope + numeric pagination, replaces the fixed 25-bound contract).

## Impact

- Relay: `public/php/agentChat.php` (+ `dist/php/agentChat.php` sync),
  deployment `config.ini` `[REMOTE]` optional new key.
- Client: `src/services/agentPrompts.ts`, `src/services/agent.ts`,
  `src/services/agentTools.ts`, `src/components/WorkFlow.vue`
  (getCatalog language), prompt/recipe JSONs
  (`src/assets/agent/prompts.{en,de}.json`, `recipes.{en,de}.json`),
  nodeTypes serving (model catalog always English).
- Tests: `tests/agentPrompts.test.ts`, `tests/agentRecipes.test.ts`,
  `tests/planTryChip.test.ts`, `tests/agentSession.test.ts`,
  `tests/agentLoop.test.ts`, `tests/agentBackendBusy.test.ts`,
  `tests/agentFilters.test.ts`, `tests/agentNodeExplain.test.ts`,
  `tests/datasetCoverage.test.ts`, plus new pins for pagination and the
  English-only contract.
- Behaviour change (accepted by owner): the pane answers German even when a
  question is typed in English (and vice versa) whenever the app language
  setting says otherwise; decisions recorded in the change Q&A 2026-12-21.

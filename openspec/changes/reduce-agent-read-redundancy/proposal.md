# Proposal: reduce-agent-read-redundancy

## Why

The 2026-12-22 11:41-11:50 deployment session (mistral-5-0-nano,
"jjede Stadt — Gesamtstadt statt Bezirke"-style run) burned ~35 relay
requests at 45-61k chars per request (~700k chars / ~175k tokens in the
tail window) and ended at the step budget with ZERO writes: the model
re-read the store instead of acting (NB the journal/revert fold-in below
came from the owner's follow-up of the same session). Hard evidence from the last wire:

- `getCatalog` (per-class fn: detail) 9x — selrows fetched 3x with
  byte-identical answers, aggvalues 2x;
- `getState` 2x with BYTE-IDENTICAL 10,081-byte answers (no write happened
  in between), 20.2 kB total — 7 of 15 nodes carry empty `sigs`/`specs`
  arrays, options repeat non-model-facing labels/types;
- `getPreview` 5.2 kB;
- all three = 35.6 kB of the ~46 kB content wire, EVERY request re-sends
  the full history (60 kB ceiling never trims at 45-52k), assistant
  narration repeats (6 rounds, 4 unique);
- system block 9.3 kB; the two-tier teaching ("call getCatalog a classid
  BEFORE configuring that class") licenses the refetch loop.

## What Changes

- **Per-class contract cache with honest dedupe**: `getCatalog` with a
  classid answers from a per-run cache; a repeat for the same class
  gets a SHORT refusal ("contract already on the wire / in history —
  read it, do not re-fetch"), mirroring the deterministic-read guard.
- **Store-read budget per run**: `getState` and `getPreview` executions
  without an intermediate write are capped (per-run counter, config
  `maxUnchangedReads`, default e.g. 4); excess executes get the
  actionable skip note. A write RESETS the counter (re-reads become
  meaningful after changes).
- **getState slimming** (model-facing answer only): drop `sigs`/`specs`
  from nodes with no data, drop per-option `label`/`type` display
  strings (model uses ids/currents), journal tail 8 -> 3 entries. The
  answer stays count-bounded, never mid-text cut.
- **Context budget tightening**: `maxChars` 60000 -> 45000 and
  `historyTurns` 12 -> 8 so stale tool payloads actually evict;
  `trimmedHistory` evicts wrapped tool results (older-than-window
  replacement) as before.
- **Anchor no longer re-teaches**: the catalogue anchor header keeps the
  once-per-class rule, plus "re-calls are refused" - the refusal text
  and the anchor teach the same contract.
- **`revertDesign` retired from the model surface** (owner decision
  2026-12-22; considered in this run's context): the tool, its teaching
  and the journal tail in `getState` disappear — the model performs
  removals on PRECISE specification (removeNode/removeEdge by id/name,
  configureNode for option fixes); the user keeps the toolbar
  journal/undo and can always delete things directly. The journal
  remains the app-level history (undo button, executor undo); only the
  model-facing exposure drops.
- **Harness-aware state refresh** (owner requirement, 2026-12-22): design
  changes by USER async on the canvas. The harness detects a design
  delta (journal fingerprint changes by user or agent) and AUTO-INJECTS
  one fresh compact state snapshot into the wire before the next model
  turn (hidden context message, count-bounded like the slim getState) —
  the model must not re-read what changed while it was thinking, and
  the unchanged-design read budget resets on every such delta.
- Prompt JSON only teaches the behaviour; no new tools.

## Capabilities

### New Capabilities

- none

### Modified Capabilities

- `agent-assistant`: Bounded context and budget (state slimming, tighter
  context ceiling, eviction), Small-model run discipline (per-run
  store-read budget + cached-contract refusal), Catalog fidelity
  (once-per-class detail with refusal note), Operation history and revert
  (chat-level revert via precise removal instructions; the assistant
  revert tool is retired).

## Impact

- Client: `src/services/agent.ts` (run loop counters, refusal texts,
  wire budget from prompts config), `src/services/agentTools.ts`
  (getCatalog cache, skip notes), `src/components/WorkFlow.vue`
  `getState()` -> `designOps.ts` answer shaping (drop sigs/specs-empty,
  labels/types, journal tail), prompts JSON (`maxChars`, `historyTurns`,
  anchor header, refusal templates). Tests: agentLoopHardened,
  datasetEnvelope(lenanford naming/lesson pins), agentSession,
  agentPrompts, plus new redundancy tests. Deployment: frontend rebuild
  only (no relay change).

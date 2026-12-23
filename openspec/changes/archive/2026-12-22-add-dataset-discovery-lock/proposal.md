# Proposal: add-dataset-discovery-lock

## Why

Live evidence, 2026-12-22 school run (owner report + supervision session
/todo item 28): ONE search step delivered the correct dataset
("Allgemeinbildende Schulen", 7 CSV resources) and the model even asked
the right scoping question; after the user picked ("alle, karlsruhe
gesamt, Pyramide je Schulart") the model re-burned the round:
turn-cap-refused peek salvos, ANOTHER `search_datasets` ("Die Suche
liefert nur Schulstandorte") and a fresh `get_dataset` — nothing in the
harness binds the model to the already-found result set. The
plan-coverage gate (fix-dataset-coverage-gaps) only enforces resource
coverage at PLAN time and only under an "alle X" intent; the DISCOVERY
phase itself can loop freely and burn the step budget before any card
appears. Second live finding: the model works one iteration too big —
it tries to re-derive resources, schemas and the plan in the same turn
the user answered the scoping question.

## What Changes

- **Dataset selection card with lock**: after discovery (search +
  per-dataset detail), the model presents ONE compact selection card —
  dataset title + portal + one line PER RESOURCE (the dataset-envelope
  lines) — and ENDS its turn (no loaders, no plan in that turn). The
  card carries the lock chip ("Datensatz uebernehmen") and a
  "anderen Datensatz suchen" seed. Pressing the lock chip stores the
  resource set in the pane as the run contract.
- **Locked pane state + update/discard**: while locked, the agent pane
  shows the locked dataset compactly (title + resource count) with a
  discard control; discarding (or re-locking from a new card) unblocks
  discovery. The lock rides the pane-session lifecycle (clearFlow /
  design import reset) the same way `searchFilters` does.
- **Hard discovery refusal while locked**: `search_datasets` without a
  user search instruction is refused with an honest note naming the
  locked dataset and how to unlock ("anderen Datensatz suchen" chip or
  an explicit re-search phrase); no upstream query is spent. A
  user-instructed re-search (harness-detected deterministic phrases in
  the newest user message, de/en) unlocks BEFORE the run so the search
  executes.
- **Detail served from the lock**: while locked, `get_dataset` for the
  locked dataset answers from the cached locked envelope (identical
  numeric-page lines, `fromCache` marker) instead of re-querying the
  backend — re-contract reads become free, eviction-proof, byte-stable.
- **Coverage gate binds to the lock**: the plan-coverage harness pins
  to the LOCKED urls (locked + "alle" intent -> one loader per locked
  resource, bounded re-plan teaching, honest exhaustion). Narrowed user
  picks (subset) stay unforced like today.
- **Staging teaching**: prompts (en model surface) teach the discovery
  stage to END at the selection card and to build the plan against the
  locked set only — the model stops doing re-discovery + schema sweeps
  + planning in a single turn. The `search_datasets`/`get_dataset`
  tool descriptions gain the once-locked sentence.
- Prompt JSON only teaches behavior + refusal texts; no new tools, no
  relay change.

## Capabilities

### New Capabilities

- none

### Modified Capabilities

- `agent-assistant`: ADDED requirement "Dataset discovery lock"
  (selection card, lock effects, refusal/unlock, cached detail,
  coverage binding, pane lock row); Modified Capabilities list
  otherwise unchanged (existing "Interactive build flow" scoping
  scenario and coverage teaching stay valid; the lock specializes them
  for the post-discovery stage).

## Impact

- Client: `src/services/agent.ts` (lock state + refusal/unlock
  detection + coverage binding + selection envelope parse),
  `src/services/agentTools.ts` (`search_datasets` execute refusal,
  `get_dataset` cache-serve), `src/components/agent/AgentPane.vue`
  (selection card chips + locked-dataset row), WorkFlow resetAgentPane
  (lock clears on clearFlow/initFlow), `src/assets/agent/prompts.en.json`
  (stages.search, stages.plan, texts, tool descriptions), prompts.de.json
  (user-facing card labels only). Tests: agentSession/agentLoop pins +
  new discovery-lock tests.
- Out of scope: relay/php changes, new tool names, changes to the write
  gate or plan executor semantics, portal-side crawling, the live
  [REMOTE] config, automatic dataset-pick heuristics (the model still
  chooses and the user confirms), and the stale `planReminder` schema
  teaching (tracked separately as todo item 28a).

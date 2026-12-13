# Proposal: agent-smallmodel-tuning

## Why

Small models are the practical reality of the "any" tier (local Ollama, CPU),
and the phase-08 handover names small-model quality the standing bottleneck.
The offline replay tests (`tests/agentSession.test.ts`) script a *capable*
model against the real run loop, and `tests/realProvider.test.ts` probes only
single-tool wire behavior against real endpoints — nothing yet exercises the
full staged flow (dataset choice cards → scope → plan card → chip approval →
multi-round build → review) against a real small model. Every small-model
drift incident so far (markdown-fenced plan cards, unapproved writes, salvo
violations, inventory dumps, recipe non-use) was found in a live session and
fixed ad hoc. The owner declared this change: build the standing harness, let
real local + hosted runs drive one tuning pass, and pin the hardened run
discipline in the spec.

## What Changes

- **Combined real-model session harness** (`tests/`): the real `useAgent`
  run loop against real OpenAI-compatible endpoints (env-configured,
  `AGENT_API_BASE` / `AGENT_API_KEY` / `AGENT_TEST_MODEL` — same discipline
  as `realProvider.test.ts`) replaying the realistic staged conversation:
  greeting + catalog anchor, peek, choice/plan-card stages, chip approval,
  multi-round build against the stateful fake workspace, honest degradation
  paths. Skips itself when no endpoint is reachable (CI stays green).
- **Tuning pass driven by harness findings**: prompt texts and loop
  mechanisms for small-model behavior around the three owner-named areas —
  plan cards (envelope strictness, chip-only approval), staged flow (stage
  transitions, "wait for user pick" discipline), choice cards (card format,
  recipe surfacing). Prompt changes go to `prompts.{de,en}.json` only;
  mechanism changes stay in `services/agent.ts`.
- **Spec pinning**: the phase-08 hardening mechanisms (salvo cap, repeat
  guard, consecutive-error stop, HTTP-200 failure-wrapper pause, user STOP,
  fenced envelopes, chip-only approval, 2-write policy, recipe
  auto-surfacing) are promoted into `agent-assistant` requirements so the
  tuned behavior is a contract, not an accident of code.
- **General peek preview** (owner request, inspired by the agent tool
  `peek_dataset`): a peek button in the node popover (source nodes) and in
  the edge popover opens a tabular preview of the first rows (~5) of the
  data carried there — an edge shows the output data of its source node
  (the data the wire carries), reusing the existing `getPreview` read seam
  and the read-only discipline.
- **Edge label numbering fix** (owner request): canvas edge labels currently
  read `e1-*` for every edge because the default label helper hardcodes the
  number; edge labels will carry the actual running edge number
  (e1, e2, e3 …) with the unchanged numeric collision suffixes, and the
  connect journal entry records the actual (unique) label.
- **Honest records**: every real-model run is recorded per the phase-08
  testing protocol (command, scope, result, retained tee log).

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `node-graph-editor`: extend **Data-value inspection on nodes** so the
  bounded tabular preview is reachable from the node popover and from the
  edge popover (the data the edge carries), including the honest
  no-data case.
- `agent-assistant`: tighten the **Write policy** requirement to the
  2-write rule + chip-only approval semantics already implemented; add a new
  **Small-model run discipline** requirement pinning the loop hardening
  mechanisms (salvo cap, repeat guard, consecutive-error stop, backend
  failure-wrapper pause, user stop, fenced envelopes, recipe auto-surfacing)
  as scenarios.

## Impact

- `tests/realProvider.test.ts`, `tests/agentSession.test.ts` (read for
  reuse), new `tests/agentModelSession.test.ts` (or similarly named
  harness); vitest config untouched (real-API files skip when unreachable).
- `src/services/agent.ts`, `src/services/agentTools.ts`,
  `src/services/agentPrompts.ts`, `src/assets/agent/prompts.{de,en}.json`
  (tuning only; no new prompt text in code).
- `openspec/specs/agent-assistant/spec.md` via this change's delta.
- Docs: `docs/agent-assistant.md` (test section), hand-over notes.
- No new dependencies; no keys ever in the repo (env-only, existing rule).

## Out of scope

- `split-06-ml-lab` (security debt) and the umbrella change bookkeeping —
  untouched.
- Cross-port proxy base (separate unspecced follow-up).
- ka-tp vector index rebuild / semantic `search_datasets` live e2e —
  the harness bypasses the php relay and talks to the model endpoint
  directly (as `realProvider.test.ts` does); search tools run against
  bounded local stubs inside the harness.
- Choosing or adding new models, endpoints or hosted providers to the
  repository; the harness only consumes env-provided ones.
- Making the tier-"any" CPU model smarter by swapping in a bigger model —
  tuning targets the loop and prompts, not the deployment configuration.

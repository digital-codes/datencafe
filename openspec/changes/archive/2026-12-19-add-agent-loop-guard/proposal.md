# Proposal

## Why

Live sessions show agent runs where the model repeatedly re-configures nodes
with different arguments while the design never changes (oscillating
`configureNode` values, re-adding a removed node, re-wiring the same edge).
The existing guards miss these: the deterministic-read repeat guard only
catches byte-identical calls, and the consecutive tool-error stop only fires
on errors — a write that succeeds but changes nothing loops until the step
budget dies. The harness needs progress detection for writes, so runs fail
fast and honestly instead of burning the budget.

## What Changes

- Add a design-state **fingerprint** (pure function over nodes'
  classname/configured option currents, edges — journal excluded) computed
  around each write tool call.
- Add a **write-progress guard**: writes that leave the fingerprint unchanged
  count as no-progress; after a configured number the run refuses further
  writes with an honest escalation note, and consecutive no-progress turns
  stop the run like the existing tool-error stop.
- Add **oscillation (cycle) detection**: a bounded per-run memory of recent
  fingerprints; revisiting one triggers refusal and then a run stop, so
  A→B→A loops cannot consume the budget.
- Config surface: two new agent-config numbers (prompts locale JSON `config`,
  identical en/de) with conservative defaults.
- Docs updated (`docs/agent-assistant.md` run-discipline section).

Out of scope: changing the loop model, prompt wording beyond the escalation
note, and any tool semantics.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `agent-assistant`: the "Small-model run discipline" requirement is extended
  with the write-progress and oscillation guards (client-side, honest
  refusals, config-bounded).

## Impact

- `src/services/agent.ts` — guard wiring next to `repeatGuard` + cycle memory
  in the run loop; `src/services/designOps.ts` — pure `designFingerprint`.
- `src/assets/agent/prompts.en.json` / `prompts.de.json` — new config keys.
- Tests: pure guard functions (no-progress, cycle, fingerprint stability),
  agentLoop-level case.
- Docs: `docs/agent-assistant.md`.

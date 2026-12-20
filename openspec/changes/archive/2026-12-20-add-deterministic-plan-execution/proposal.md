# Proposal

## Why

The model-driven build loop is the repeated failure source (three live
pyramid runs, 2026-12-20): the model correctly DISCOVERS candidates and
PROPOSES the right node/connection/configuration set as plan cards, but
the execution — one model turn per addNode/configureNode/connectNode —
hallucinates narration, re-searches, defers values wrongly, stalls, and
needs the human stop chip. All the facts needed to build (dataset ids,
URLs, port kinds, option sets) exist as TOOL RESULTS and the plan card
before any write. Executing the plan requires no intelligence at all —
it is a loop.

## What Changes

- **Structured plan steps**: the plan-card schema becomes
  `{ reply, plan: [{ n, tool, arguments, detail? }] }` where each step is
  EXACTLY one write-tool call from the established write set
  (`addNode`, `configureNode`, `connectNode`), with `arguments` matching
  the tool schema; `detail` is optional display text (the harness
  derives it from tool + arguments when absent). The model's planning
  run ends after the card — no build turns, no tool calls from the model
  during execution.
- **Deterministic executor**: pressing either chip ("Plan freigeben"/
  "Ausprobieren") runs the steps in plain TypeScript through the SAME
  validated tool paths (`executeTool` — catalog validation, port checks,
  journal, undo steps per write). One trace chip per step; execution
  stops at the first failing step with its name + arguments reported;
  no model call happens anywhere in the execution.
- **Validation before writing**: the executor validates the plan first
  (class exists, ports match, referenced ids created by earlier steps,
  non-empty required arguments) and refuses the whole plan up-front with
  the offending step — a deterministic check, no model round-trip.
- **Review and correction**: the canvas is the reviewer (both chips
  behave identically for the executor; the try flavor is pure intent).
  Corrections are user messages — the next model run reads the flow
  state (getState anchor) and answers with either a small correction
  plan (executed on its chip the same way) or a single direct write.
- `.stages.build` prompt teaching retires (no model turns during the
  build); the plan-stage teaching carries the new step schema (en/de).
- Supersedes todo item 26 (`enforce-build-stage-plan`): with no model
  turns during execution, "no new search after approval" holds
  structurally — there is nothing the model could search with. The
  unapplied enforcement change is folded into this one.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `agent-assistant`: the build contract changes from model-loop to
  deterministic execution — ADDED "Deterministic plan execution"
  (structured steps, pre-write validation, chip-driven executor, failure
  stop + report, correction path) and MODIFIED "Interactive build flow"
  (the card schema + the model-ends-at-plan contract) plus the removal
  of the build-stage teaching from the prompts contract.

## Out of Scope

- Deferred configuration values (e.g. selrows year "after data lands")
  stay a user/popover activity — steps may configure only what the plan
  already knows; remaining options default as today.
- Reverse execution / automatic rollback on step failure (journal-based
  manual revert stays; auto-undo is separate).
- Any change to read tools, chips, search, or the write policy's
  single-op rules (a plan card is still the only multi-step approval).

## Impact

- Code: `src/services/agent.ts` (plan parsing/validation/executor + the
  chip handlers instead of the build loop), prompts (plan schema, build
  stage retired), `src/components/agent/AgentPane.vue` (step rendering
  from tool+arguments).
- Tests: plan validation/executor suite; prompts pins; the loop tests
  shift from build-turns to correction semantics.
- Docs: agent-assistant run-discipline section, README agent sentence.

# Proposal

> Prepares the follow-up to the split-08 live tests (2026-12-12): the
> core agent loop now works, so the one remaining archived-spec gap is
> closed before the wider agent-tuning change. Companion repos (dfLib and
> friends) move to git sources in a separate change
> (`git-package-sources`).

## Why

The archived `agent-assistant` spec requires that the user can "ask in
chat to revert the last step or the whole build" — but today only the
pane's undo button drives the journal (`journal.undo()` at
`AgentPane.vue`); `journal.undoSteps()` has no caller, no tool exposes
undo to the model, so the assistant talks about reverting but cannot do
it. Recent live tests end exactly there: the model builds, the learner
wants to discard a step — from chat.

## What Changes

- **New bounded undo tool** `revertDesign {steps?}` in the agent tool
  registry: pops up to `steps` (default 1, capped at the undoable tip)
  journal entries in reverse order through the existing executor, records
  `undo` entries (nothing discarded), reports what was reversed
  (labels + actor) and refuses honestly on empty journal/precondition
  drift.
- **Write gate + trace parity**: the tool is gated like every write
  (approved plan / single direct op), each reversal appears as a trace
  chip with its label, `statusDirty` flips so the next wire request and
  `[DEBUG]` log get the fresh design state.
- **Prompt grounding**: tool one-liner (de/en) plus a build/review-stage
  sentence telling the model it can offer and execute chat reverts now —
  never re-adding removed nodes by hand to fake a rollback.
- **Tests**: registry/write-gate/trace parity pinning, plus a
  journal-level integration check for multi-step reversal through the
  designOps sink.

Out of scope: journal persistence across reloads (design non-goal),
per-step expert review verification (implemented, needs a live model),
chat-initiated "modify" flows (plain assistant behavior over existing
tools), small-model tuning (explicitly a later change).

## Capabilities

### Modified Capabilities
- `agent-assistant` — the "Operation history and revert" requirement
  gains the tool surface (chat-revert through the assistant) and honest
  refusal semantics; the undo-button behavior is unchanged.

## Impact

- `src/services/agentTools.ts` (tool registry), `src/services/agent.ts`
  (WRITE_TOOLS set), `src/assets/agent/prompts.{de,en}.json` (tool
  one-liner + stage sentence), `src/services/journal.ts` (no behavior
  change — undoSteps already exists).
- New tests in `tests/agentTools.test.ts` / `tests/journal.test.ts`.
- No new dependencies; no server-side change; bundle delta negligible
  (one small tool + prompt strings).

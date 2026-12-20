# Proposal

## Why

Two gaps surfaced in the failed "Alterspyramide für Karlsruhe" agent run
(docs/todo item, agent-interaction analysis 2026-12-20). (1) The only
approved-build path is the strict plan-card chip; a wrong plan had to be
formally approved and became sticky — there is no cheap "build it, I will
check on the canvas and correct afterwards" affordance. (2) No node can
create a literal/constant column, so the multi-file comparison pattern
(stack N per-age CSV files, group by the age-group origin) is not
expressible: `addrows` cannot label which file a row came from and
`dfmath`/combines refuse literals. The loader is the one node that knows
its file — the natural home for `df["altersgruppe"] = dateiname`.

## What Changes

- The plan card gains a SECOND approval chip "Ausprobieren (auf der
  Leinwand prüfen)" beside "Plan freigeben". Mechanically identical
  (flips the same write gate, build runs), distinct in intent: the
  prompts teach that after a try-build the assistant waits for canvas
  corrections (which flow as today's single-op direct writes) instead of
  re-presenting cards. Chat messages still never approve anything.
- **BREAKING (none — additive)** LoadCsv gains a static `label` text
  option: non-empty → every published row carries an extra constant
  string column named by the option, its value auto-derived from the
  file name stem of the loaded URL (upload: the file name). Empty (the
  default) = no column, today's behavior unchanged. This enables the
  multi-file pattern: 9 loaders (each labeled = filename) → `addrows` →
  aggvalues Group → the age-pyramid sums.
- Teaching: loadcsv catalog `function`/texts state the label behavior;
  the multi-file totals recipe notes gain one line (label each file,
  then stack + group).

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `agent-assistant`: "Write policy (interactive default, single-op
  direct)" (MODIFIED — the try-approval chip joins the approve chip as a
  gate-opener; chat messages still never approve).
- `data-engine`: ADDED "LoadCsv label column" requirement (constant
  origin column, filename-stem inference, empty = off).

## Out of Scope

- Other loaders (`LoadJson`, `LoadText`, `LoadExcel`): the label option
  is designed to be copied to them later; this change ships LoadCsv only
  (the corpus pattern that failed is CSV).
- Popover auto-prefill of the label from the URL (UI sugar; the agents
  pass the label via `configureNode`, the user types it).
- Any change to the no-chat-message approval rule or to the write gate
  mechanics (both chips flip the very same gate).
- `dfmath`/combine literal columns (unchanged — the loader is the
  literal source).

## Impact

- Code: `src/services/agent.ts` (try-flag + `tryApprove`),
  `src/components/agent/AgentPane.vue` (second chip + locales),
  `src/classes/LoadCsv.ts` (option + column injection), catalog texts.
- Tests: loader label tests (URL + upload path, off-by-default,
  configureNode seam), plan-gate test stays green (both chips flip the
  same state), prompts teaching assertions.

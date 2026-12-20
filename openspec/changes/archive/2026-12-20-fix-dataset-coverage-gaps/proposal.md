# Proposal

## Why

The live "Alterspyramide" runs (2026-12-20) show the model cannot do
"ALL of one dataset": at step 2 it listed 5 correct age-group files, then
narrowed to ONE (45–65) for the final plan while the user asked for all
groups — and the enumerated set had gaps (the 25–65 files never
appeared). Two structural causes: `get_dataset` truncates the parent
dataset's resource list to 8 entries (`slice(0, 8)`) so the later files
are literally invisible, and the planning prompts carry no rule for
"all of X" requests — the model samples and promises "we can add more
later".

## What Changes

- `get_dataset` raises the distributions bound 8 → 25 (dataset resource
  lists are finite and small; the "bounded response" contract stays
  intact — the model now SEES every file of a multi-file dataset).
- Planning prompts (en/de) teach the ALL rule: when the user asks for
  all files/groups of one dataset, `get_dataset` runs FIRST and the plan
  includes ONE loader step per data resource of that dataset — no
  sampling, no "start with one and add more later"; the model verifies
  coverage against the resource list it just received.
- Real-model verification: a live run through the deployed REMOTE relay
  (Qwen4-35B-A3B) must propose a plan whose loaders cover EVERY
  data resource of the Karlsruhe "Altersstruktur der Bevölkerung"
  dataset with no gaps, and the deterministic executor builds them.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `dataset-search`: `get_dataset`'s distributions bound (MODIFIED —
  25-entry cap, resources complete for multi-file datasets).
- `agent-assistant`: the planning-stage teaching (MODIFIED "Interactive
  build flow" — the enumerator rule for "all of X" requests joins the
  plan-scenario).

## Out of Scope

- Mixed-schema stacks (count files vs percent/"Anteil" files) keep
  loading side-by-side; a semantic schema-matcher is separate work.
- Quotient datasets (Alten-/Jugendquotient) are separate datasets —
  "all of the Altersstruktur dataset" covers its own resource list.

## Impact

- Code: `src/services/agentTools.ts` (cap), prompts en/de.
- Tests: a coverage test (12-resource stub answers 12, not 8); the
  real-model harness run recorded in docs/todo.

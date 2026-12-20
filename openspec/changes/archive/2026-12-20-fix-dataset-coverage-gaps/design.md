# Design

## Context

- `get_dataset` truncates `(d.resources ?? []).slice(0, 8)` — the
  Karlsruhe "Altersstruktur der Bevölkerung" dataset carries ~12
  downloadable CSVs; files 9+ (e.g. 25–65, 45–65) never reached the
  model's planner. The live run therefore proposed a one-file plan after
  the user explicitly asked for ALL groups.
- The planning prompts (`stages.plan`, en/de) teach the structured
  step schema but no covering rule for "all of X" — the model sampled a
  file and promised "we can add more later".
- The deterministic executor (add-deterministic-plan-execution) makes
  the PLAN the contract: a coverage-completing plan builds with zero
  model turns — fixing the enumeration is sufficient to fix the build.

## Goals / Non-Goals

- Goals: the model sees every resource of a multi-file dataset; "all
  of X" produces a zero-gap plan; verified against the REAL deployment
  relay (REMOTE tier, Qwen4-35B-A3B) end-to-end.
- Non-Goals: schema-aware merging of counts-vs-percent files; quotient
  datasets; changes to search result bounds (rows cap, cards cap).

## Decisions

1. **Cap 25 on distributions** (8 → 25): real dataset resource lists
   fit; the answer stays bounded (the spec delta pins the bound and the
   oversized case: dataset order, first 25).
2. **ALL rule in the planning prompt** (one sentence, en+de): "all of
   one dataset" → `get_dataset` first, one loader per data resource,
   zero sampling, zero "later" deferrals. No new tools, no loop change —
   the rule rides the stage text the model already receives.
3. **Real-model verification harness** (CDP + the in-page store, the
   established pattern): mint a REMOTE-tier token (role "user",
   `mkToken.php`), poll the run to its plan card, then assert the plan's
   loader steps cover EVERY data resource URL of the dataset (the
   expected set computed from the same CKAN `package_show` the tool
   uses — but without the planner's truncation), then press the try
   chip and let the deterministic executor build all loaders (canvas
   node count == loader count). Relay: the running `agentChat.php`
   deployment (:9000, REMOTE tier = Qwen4-35B-A3B).

## Risks / Trade-offs

- The remote model may still sample despite the teaching → the
  verification harness is the gate: a gapped plan FAILS the live test
  and the teaching (or a future harness-side plan checker) tightens.
- 25-entry bound keeps oversized third-party datasets bounded; dataset
  order is stable in CKAN answers.

# Tasks: fix-dataset-coverage-gaps

Gates: `npx vue-tsc --noEmit` + `npx vitest run` green; the centerpiece
is task 3 — a REAL-model run through the deployed REMOTE relay
proposing a zero-gap loader plan for the Karlsruhe age-group dataset.

## 1. Resource bound (datencafe, `src/services/agentTools.ts`)

- [x] 1.1 `src/services/agentTools.ts`: raise the `get_dataset`
  distributions bound `slice(0, 8)` → `slice(0, 25)` (entries keep
  title/format/url; dataset order preserved)
- [x] 1.2 `tests/datasetCoverage.test.ts` (new): a 12-resource
  `package_show` stub answers 12 distributions (not 8); a 28-resource
  stub answers exactly 25 (in dataset order); urls ride `noteResultUrls`
  (provenance-seeded)

## 2. Planning teaching (datencafe)

- [x] 2.1 `src/assets/agent/prompts.en.json` + `prompts.de.json`:
  `stages.plan` gains the ALL rule — for "all files/groups of one
  dataset": `get_dataset` first, ONE loader step per data resource,
  zero sampling, zero "later" deferrals, coverage verified against the
  resource list (1:1 aligned en/de)

## 3. Real-model verification (datencafe, live)

- [x] 3.1 Harness `/tmp/opencode/allfiles-real.mjs` (CDP + in-page store,
  mkToken REMOTE-tier role user): send a real "alterspyramide für
  karlsruhe — alle Dateien des Datensatzes" instruction; await the plan
  card; assert the plan's loader steps cover EVERY data resource URL of
  the dataset (expected set from the same `package_show` the tool
  calls): press the try chip and let the executor build all loaders;
  assert the design node count matches the loader count

## 4. Docs + spec (datencafe)

- [x] 4.1 `docs/agent-assistant.md`: search section — the coverage rule
  (get_dataset resources complete; ALL-of-dataset plans) 
- [x] 4.2 Apply the deltas (dataset-search ADDED "Dataset detail lists
  every resource", agent-assistant MODIFIED "Interactive build flow");
  `openspec validate` clean; `docs/todo.md` DONE record with the
  real-model transcript evidence

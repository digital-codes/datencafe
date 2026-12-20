# Tasks: add-try-plan-and-loader-label

Gates: `npx vue-tsc --noEmit` + `npx vitest run` green; live CDP smoke
of the plan-card try chip and a labeled multi-file stack.

## 1. Try chip (datencafe)

- [x] 1.1 `src/services/agent.ts`: add `tryApproved` state + `tryApprove()`
  (flips `planApproved`, clears `pendingPlan`, sets the flag); `reset()`
  clears both; keep the write-gate contract untouched
- [x] 1.2 `src/components/agent/AgentPane.vue`: second plan-card chip
  "Ausprobieren (auf der Leinwand prüfen)" beside "Plan freigeben" —
  same disabled conditions, trace/plan area renders the try flavor
- [x] 1.3 `src/locales/de.json` + `en.json`: chip label + hint keys
- [x] 1.4 `src/assets/agent/prompts.en.json` + `prompts.de.json`:
  `.stages.build` sentence — the chip may be the plain or the try
  flavor; after a try-build await canvas corrections
- [x] 1.5 `tests/agentSession.test.ts` (or a small new file): both chips
  flip the same gate (planApproved true, pendingPlan false), try flag
  evidence, reset clears

## 2. Loader label column (datencafe)

- [x] 2.1 `src/classes/LoadCsv.ts`: add the static `label` text option
  (empty default); non-empty → append the constant column (name = the
  option text, value = file-name stem of the URL / upload file name) in
  BOTH publish paths (`load`, `upload`); column-name conflicts skip the
  label (loaded columns win)
- [x] 2.2 `src/assets/nodes/nodeTypes.json`: loadcsv `function` + en/de
  info state the label behavior (within the digest bound)
- [x] 2.3 `tests/loaderLabel.test.ts` (new): URL-path stem column, upload
  path stem column, empty = no-op, 3-arg `configure` compat, stacked
  addrows + aggvalues grouping end-to-end (two labeled loaders)
- [x] 2.4 `src/assets/agent/recipes.de/en.json`: totals-recipe notes gain
  the label → addrows → aggvalues stack-and-group line (1:1 aligned)

## 3. Docs (datencafe)

- [x] 3.1 `docs/agent-assistant.md`: pane/plans paragraph — the try chip;
  loader section — the label option (origin column, empty = off)
- [x] 3.2 `README.md`: agent sentence gains the try chip; loaders line
  names the label option

## 4. Verification (datencafe)

- [x] 4.1 Full gates: `npx vue-tsc --noEmit`, `npx vitest run` green
- [x] 4.2 Live CDP smoke (dev :4601): plan card shows both chips; try
  chip builds; labeled duplicate loaders (two CSVs) stack and the aggvalues
  groups by label — visible in the datainfo/table output

## 5. Spec sync + closure (datencafe)

- [x] 5.1 Apply the deltas: agent-assistant "Write policy" MODIFIED +
  data-engine "LoadCsv label column" ADDED; `openspec validate` clean
- [x] 5.2 `docs/todo.md` DONE record with smoke evidence

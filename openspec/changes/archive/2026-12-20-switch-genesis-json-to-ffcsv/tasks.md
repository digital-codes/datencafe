# Tasks: switch-genesis-json-to-ffcsv

Validation gates for this change: `npx vue-tsc --noEmit` and `npx vitest run`
green (client text changes); PHP behavior proven by the live smokes below
(no PHP test framework in this repo — deployment smoke is the established
verification).

## 1. Bridge behaviour (datencafe, `public/php/genesisData.php`)

- [x] 1.1 `public/php/genesisData.php`: switch the `json` service request to
  `data/tablefile` with `format=ffcsv` (drop the `datencsv` format string),
  parse the ZIP's single CSV: strip UTF-8 BOM, first line = header tokens,
  remaining non-empty lines = data rows; return `{title, columns, rows}` with
  verbatim tokens as columns
- [x] 1.2 `public/php/genesisData.php`: detect the Status-98 refusal (JSON
  body with numeric `Status.Code > 0`) as a SPLIT TRIGGER, not a user-facing
  error; other JSON status errors keep the existing mapped German error path
- [x] 1.3 `public/php/genesisData.php`: implement the time-window splitter —
  seed span 1991..current year, recursive bisection on refusals, single-year
  minimum; concatenate per-window rows under the shared header, `usort` by
  `time` then classifier code columns; retire the wide-Merkmal head
  heuristics for this path (`genesisParseFlatfile` stays for nothing else
  that needs it — delete only if unused after the switch)
- [x] 1.4 `public/php/genesisData.php`: single-year overflow answers the
  explicit German error naming table code + value limit + job-queue hint;
  the no-credentials 503 and anonymous-caller paths behave unchanged
- [x] 1.5 `public/php/genesisData.php`: the `json` service response keeps the
  bare record array contract (one object per row, token keys); drop
  per-window duplicated headers before serialization

## 2. Client texts (datencafe, prompts + tool description)

- [x] 2.1 `src/services/agentTools.ts`: `get_genesis_data` description
  documents the ffcsv long payload (token columns, one row per value, group
  advice for agents) while keeping the loaderUrl/no-envelope contract
- [x] 2.2 `src/assets/agent/prompts.en.json` + `prompts.de.json`:
  `get_genesis_data` payload wording gains the ffcsv shape (record array with
  token columns + verbatim `N_variable_attribute_label` values) replacing the
  current "bare record array, one object per row" phrasing detail
- [x] 2.3 `tests/agentTools.test.ts` (or the suite that asserts the manifest):
  update any cached tool-description assertions if present; suite green

## 3. Docs (datencafe)

- [x] 3.1 `docs/agent-assistant.md`: GENESIS capability note — long-format
  payload, token column list, splitting behaviour + single-year refusal
- [x] 3.2 `README.md`: GENESIS bridge sentence updated (ffcsv loader payload,
  40k-value split note)

## 4. Recipes (datencafe)

- [x] 4.1 `src/assets/agent/recipes.en.json` + `recipes.de.json` (GENESIS
  teachings, e.g. the 82111-0010 wide-Merkmal demo): re-teach grouping over
  `N_variable_attribute_label`/`time` instead of wide `Merkmal (Wert)`
  columns; keep de/en texts 1:1 aligned
- [x] 4.2 `tests/agentRecipes.test.ts`: update assertions that pin the old
  wording; suite green

## 5. Live smokes (deployment)

- [x] 5.1 63911-0005 via the bridge: `N_variable_attribute_label` values
  verbatim (`weiblich`/`männlich`/`insgesamt` among them), no instance
  suffixes; record count ≈ 3,591 rows
- [x] 5.2 82111-0010 (wide-Merkmal) via the bridge: long-format rows, one
  row per (Jahr, Bundesland), labels verbatim
- [x] 5.3 61111-0006 10-Steller (needs split): merged record array over
  2020..current year, one header, deterministic order; re-request answers
  identical row order
- [x] 5.4 61241-0001 (small regression table): single-request path unchanged
  apart from payload shape
- [x] 5.5 Static-site mode: gated path still answers the 503 "Konto nicht
  konfiguriert" error; `?service=json` without credentials keeps the
  documented missing-setup error

## 6. Spec sync + closure (datencafe)

- [x] 6.1 Apply the dataset-search delta (MODIFIED "Server-gated data path",
  ADDED "Large-table time-window splitting") onto
  `openspec/specs/dataset-search/spec.md`
- [x] 6.2 `openspec validate --specs` (no new warnings) + full suite +
  vue-tsc green; `docs/todo.md` DONE record with smoke evidence

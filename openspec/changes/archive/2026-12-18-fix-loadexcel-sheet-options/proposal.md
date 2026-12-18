# Proposal

## Why

LoadExcel workbooks with several worksheets expose the choice only through a
free-text config field (owner device example 2026-12-18: the Bruchsal
Wohnbevölkerung workbook — 6 worksheets announced only via the warning alert,
tmp/flow.json + screenshot; any workbook follows the same generic path) plus an alert that lists the sheet names
(`src/classes/LoadExcel.ts` loadXls: "Warning: Multiple sheets: …") — the names
are available in the loader but the config dialog never offered them. Pickers
require exact strings users cannot see beforehand.

## What Changes

- LoadExcel caches the loaded workbook bytes + worksheet names.
- The per-class hook `prepareOptions(options)` swaps the sheet config option
  from a text input to a select listing the workbook sheets (blank = "first
  sheet" fallback), keeping an unknown stored value safe by reverting to the
  first sheet.
- WorkFlow calls the optional hook before opening the value/mixed config
  dialogs; CfgValuePopover renders select-type options as a va-select.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `dataset-io`: loader config dialog for multi-sheet files shows the worksheet
  names from the loaded workbook as selectable values (the loader keeps the
  first-sheet fallback for the blank state).

## Impact

- src/classes/LoadExcel.ts (workbook cache + prepareOptions hook)
- src/components/WorkFlow.vue (hook invocation)
- src/components/popovers/CfgValuePopover.vue (select rendering)
- Tests: sheet-list injection on the real two-sheet fixture (public/data/
  good.xlsx), unknown-value reset, no-workbook fallback; gates unchanged.

## Out of Scope

- Re-picking a sheet re-fetches through the existing configure path (no new
  trigger logic beyond the existing configure()).
- CSV/JSON loaders (single-dataset semantics unchanged).

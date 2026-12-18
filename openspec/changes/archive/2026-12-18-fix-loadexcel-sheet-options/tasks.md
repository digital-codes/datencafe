# Tasks

## 1. Implementation

- [x] 1.1 LoadExcel: cache workbook bytes + sheet names; `prepareOptions`
      swaps the sheet option to a select (blank = pick-first fallback, stale
      value → first sheet). Verify: unit tests on public/data/good.xlsx —
      both names as choices, blank kept, stale reset, no-workbook text
      fallback, option ids unchanged.
- [x] 1.2 WorkFlow calls the optional `prepareOptions` hook before the
      value/mixed dialogs (try/catch, failures log). Verify: vue-tsc green;
      the agent's configureNode path (positional values incl. sheet name)
      unaffected.
- [x] 1.3 CfgValuePopover renders select-type options as va-select with
      `choices`; interface gains `choices`. Verify: vue-tsc green.

## 2. Verification

- [x] 2.1 Gates: `npm run build` (vue-tsc) + `npx vitest run` including the
      new loadExcelSheetOptions suite on the real two-sheet fixture; dist +
      both zips rebuilt.
      Verify: gates exit 0.

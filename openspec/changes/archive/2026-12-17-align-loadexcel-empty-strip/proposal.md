# Proposal

## Why

xlsxReader `0.2.0` (change `remove-tensorflow-strip-empty-rows`, already locked in
datencafe) never returns fully-empty rows or columns from `readWorksheetByName` —
styles-only rows/cols are stripped upstream while empty cells inside kept ranges
stay. datencafe still behaves as if empty rows arrive at the loader: three tests
fail right now, `LoadExcel`'s empty-row report and `dropEmpty` toggle have become
unreachable dead code, and the dataset-io spec, the agent recipes and
`docs/agent-assistant.md` still document a feature that can no longer trigger.

## What Changes

- Rewire `tests/loadExcelEmptyRows.test.ts` to the new contract: the 5
  styled-but-empty fixture rows no longer ride along (3 data rows published, no
  warning); add a fixture column that is fully empty and assert the library drops
  the column while keeping empty cells within retained rows.
- Update `tests/loadExcelSheetResolution.test.ts` for `bad.xlsx`: the header row
  is padded with trailing `null`s because data rows are wider than the header
  (column-span rule); pin the new 7-column shape and the padding behaviour.
- **BREAKING (config surface)**: remove the `dropEmpty` option and the
  empty-row `meta.warning` report from `LoadExcel` — both are unreachable since
  the library guarantees no fully-empty rows arrive. The option sat LAST in the
  options array, so older saved designs' positional `configure()` mapping for
  url/sheet/license/attribution stays intact.
- Prune the dropEmpty step from the `points-from-table` recipes (en/de) and the
  `dropEmpty` assertion in `tests/agentRecipes.test.ts`.
- Amend the dataset-io spec: REMOVED "Empty-row report and cleanup"; ADDED a
  requirement that the Excel loader publishes library-stripped tables (no
  fully-empty rows/columns, empty cells inside kept ranges preserved).
- Refresh `docs/agent-assistant.md` (empty-row warning paragraph) and run the
  documentation crosscheck (README, phase notes) before archiving.

Out of scope: any change to the xlsxReader repo (its `worksheet-parsing` spec is
already synced); CSV loading; handling of `null` header cells in interior
columns (pre-existing behaviour, unchanged); dependency bumps.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `dataset-io`: the loader-level "Empty-row report and cleanup" requirement is
  removed and replaced by a "publishes library-stripped tables" requirement —
  empty-row/column handling is delegated to xlsxReader 0.2.0 (strip fully-empty
  rows/cols, keep empty cells) and the loader drops its own toggle and warning.

## Impact

- `src/classes/LoadExcel.ts`: delete `dropEmpty` option, empty-row bookkeeping,
  report and drop path; header-first padding logic unchanged.
- `tests/loadExcelEmptyRows.test.ts`, `tests/loadExcelSheetResolution.test.ts`,
  `tests/agentRecipes.test.ts`: updated expectations.
- `src/assets/agent/recipes.en.json`, `recipes.de.json`: dropEmpty step pruned.
- `openspec/specs/dataset-io/spec.md` via delta; `docs/agent-assistant.md`.
- No dependency changes (xlsxreader 0.2.0 already in `package-lock.json`).

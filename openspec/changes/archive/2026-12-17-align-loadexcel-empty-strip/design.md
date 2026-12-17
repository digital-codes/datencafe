# Design

## Context

datencafe already locks `xlsxreader` 0.2.0 (`github:digital-codes/xlsxReader#semver:~0.2.0`,
lockfile commit `77bb23c`), which carries the strip-empty-rows/cols change with its
synced `worksheet-parsing` spec in the companion repo: `readWorksheetByName` never
returns fully-empty rows or columns, uses the first non-empty row as header,
null-pads headers when data is wider than the header, and keeps empty cells inside
retained ranges. datencafe-side behaviour, tests, agent recipes and docs still
assume empty rows reach the loader (proposal: Why). Verified current state:
`npx vitest run tests/loadExcelEmptyRows.test.ts tests/loadExcelSheetResolution.test.ts`
→ 3 failures; the 3 assertions on `good.xlsx` and the clean-sheet pass already match
the new library.

## Goals / Non-Goals

**Goals**
- datencafe tests pin the new xlsxReader contract on real and synthetic fixtures.
- `LoadExcel` carries only reachable code; spec, recipes and docs describe reality.
- Saved designs created with the 5-option loadexcel config keep loading.

**Non-Goals**
- No xlsxReader repo change (upstream spec already synced, tag shipped).
- No handling change for `null` header cells in interior columns or for the
  `data[0][0] === undefined → "Index"` fallback (both pre-existing; the null-header
  case is exercised by `bad.xlsx` today as it was before the library change).
- No CSV loader or dependency changes.

## Decisions

**D1. Remove the loader-level report/toggle instead of keeping it dormant.**
The library spec guarantees fully-empty rows never arrive (`No fully-empty rows in
returned tables`), so `LoadExcel`'s detection/report/drop path (`lastEmptyReport`,
`isEmptyRow`, `dropEmpty` option, `meta.warning` branches) is unreachable and
untestable end-to-end. Alternatives: keep it as defence-in-depth (rejected: dead
option shown in the node UI and referenced by recipes, but never triggerable;
clarity-first project ethos), or bypass the library strip via option (none exists
upstream — stripping is unconditional).

**D2. Saved-design compatibility via positional mapping.**
The `dropEmpty` option was deliberately appended LAST to the options array (see
comment in `LoadExcel.ts`); older 4-entry `configure()` arrays map positionally to
url/sheet/license/attribution. Removing the trailing option therefore brackets the
positions of older entries — `configure(options[0..3])` maps identically. Any
4-entry design saved after this change also maps correctly because the array is 4
long again. No migration code needed.

**D3. Synthetic fixture stays, expectations invert; add a never-filled column.**
`loadExcelEmptyRows.test.ts` keeps its jszip-built sheet (header, units row, 2 data
rows, 5 styled-empty rows) — it is the cheapest expression of "styled empties must
not ride along". Assertions flip: 3 data rows published, `meta.warning` absent, no
dropEmpty option on the node. The sheet gains column D carrying only empty cells
(styled header cell + empty cells in every row) to pin the column-strip rule: the
published table has 3 columns and interior empty cells (e.g. `C2` in the units row)
still come through.
Expected published shape (from the fixture): header `["NAME","X","Y"]`, rows
`["Breitengrad","Längengrad",<empty>]`, `["POI A",48.85,8.2]`, `["POI B",48.87,8.23]`
(number coercion in `LoadExcel` converts "48.85" → 48.85).

**D4. Pin the real-fixture padding on bad.xlsx with probe-verified values.**
Probed via a throwaway vitest run against `public/data/bad.xlsx`
(Kohlendioxid-Daten): 782 rows (unchanged), 7 columns (was 5), header
`[null,"Mauna Loa, Hawaii","Schauinsland","Zugspitze","Welttrend WMO",null,null]`,
row 1 `["21186",null,null,null,null,null,null]`. The two trailing header nulls and
the null at index 0 are real columns with non-empty cells deeper in the sheet /
leftward of data — the test now documents this (column-span + empty-header-kept
rules) instead of asserting the 5-column snapshot. The 782-row length stays as a
guard that stripping did not lose content rows.

**D5. Spec delta shape: REMOVED + ADDED, not MODIFIED.**
The old requirement's scenarios are all unreachable; rewriting them in place would
keep a misleading header. REMOVED carries Reason/Migration; the ADDED
"publishes library-stripped tables" requirement states only observable loader
behaviour (no empty rows/cols in published tables, empty cells preserved, no
warning, no toggle) without naming xlsxReader internals beyond the delegation.

## Risks / Trade-offs

- [Users of saved designs re-configuring a loadexcel node see one option fewer]
  → documented in delta Migration; positional mapping keeps old arrays valid.
- [Agent recipe walkthroughs in live sessions may still mention dropEmpty from
  chat memory] → recipes step pruned so the tool-presented guidance is correct;
  `agentRecipes.test.ts` assertion updated to assert the empty-row step is gone.
- [Interior empty columns with data only in some rows are NOT stripped by the
  library (column kept with null header)] → leave pre-existing loader handling
  (row-padding with NaN) untouched; covered by the Removed-feature risk of
  double-cleaning nothing: loader no longer interferes with library output.
- [Vitest jsdom vs browser-mode harness flakiness (known from archived change)]
  → no harness change; tests run in the repo's existing setup.

## Migration Plan

Single PR on datencafe: code removal + test updates + recipe/docs edits. The
library bump is already deployed (lockfile), so shipping this change immediately
restores green CI and truthful docs. Rollback = revert the commit (no data, no
schema, no dependency changes).

## Open Questions

- None. Scope (remove dead feature) confirmed with the user; upstream library
  contract is fixed by its archived change and synced spec.

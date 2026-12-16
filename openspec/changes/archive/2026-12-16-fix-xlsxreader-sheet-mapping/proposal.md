# Proposal

## Why

The in-house xlsxReader library resolves worksheet XML files by assuming the
package file name `xl/worksheets/sheet<sheetId>.xml` matches the workbook's
`sheetId` attribute. Per OOXML this mapping is only defined through the package
relationships (`<sheet r:id>` -> `xl/_rels/workbook.xml.rels` -> `Target`), and
real-world producers (Excel, LibreOffice, various exporters) frequently emit
files where the ordinal and the name disagree. datencafe cannot load several
real teaching datasets: the RegioMovePort POI 2023 open-data export
(opendata.readi.de, sheet `POI Liste` with `sheetId=3` but data in
`sheet1.xml`) fails with `Data for worksheet "POI Liste" not found.`, and
`public/data/good.xlsx` (sheet `alter-0-3 (2)`, `sheetId=2`, data in
`sheet1.xml`) silently returns another sheet's single-column dump. The same
defect hides in `public/data/bad.xlsx` (e.g. `Kohlendioxid-Daten`, `sheetId=17`)
and any similar file whenever a non-first sheet is selected.

Reproduction (against `xlsxreader` dist at the pinned commit `8fae2a4`,
`~0.1.0`, run under jsdom):

- `regiomoveport-poi-2023_richtiges_format.xlsx` -> `FAILED: Data for worksheet "POI Liste" not found.`
- `good.xlsx` -> "succeeds" with 406 rows / 1 garbage column (wrong sheet file
  `sheet2.xml`; the actually requested sheet lives in `sheet1.xml` with 5 columns)
- `bad.xlsx` -> first sheet loads by coincidence (`sheetId=1` == `sheet1.xml`);
  selecting any other sheet resolves the wrong or a non-existent file

## What Changes

- xlsxReader (`~/repos/xlsxReader`, remote `origin` = github.com/digital-codes/xlsxReader):
  - Resolve the worksheet part via the workbook relationships: read
    `xl/_rels/workbook.xml.rels`, map the sheet's `r:id` to its `Target`, and
    normalise the target path (relative to `xl/`, absolute pack part like
    `/xl/worksheets/sheet1.xml`).
  - Keep the legacy `sheet<sheetId>.xml` path only as a fallback when the
    relationships part is missing or the `r:id` cannot be resolved (degrades
    to today's behaviour instead of hard-failing).
  - Remove stray `console.log` debug output from the parsing path
    (header/sheet debug lines currently pollute the app console on every load).
  - Add regression fixture tests with files whose `sheetId` does not match the
    package file ordinal (both failure modes: missing part, wrong part).
- datencafe (this repository):
  - Bump the `xlsxreader` dependency pin from `github:digital-codes/xlsxReader#semver:~0.1.0`
    (locked at `8fae2a4`) to the fixed release (tag `v0.1.1`), once pushed by the owner.
  - Verify the Excel load node (`src/classes/LoadExcel.ts`) against the three
    failing datasets; no parser workarounds remain in datencafe code.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `dataset-io`: The "Excel ingestion via in-house reader" requirement is
  tightened: worksheet selection SHALL resolve the worksheet part through the
  workbook relationships, so that the data returned corresponds to the
  requested sheet even when sheet ids and package file names disagree, instead
  of failing or silently returning a different sheet's data.

## Out of Scope

- No changes to number/date dtype handling or coercion (stays in datencafe's
  `LoadExcel.loadXls` per the phase-01 parity notes).
- No support for legacy binary `.xls`, password-protected, or streamed/large
  workbook reading. No performance work; the library stays jszip + DOMParser.
- No changes to the shared-string, inline-string, or formula-cell parsing
  beyond what the sheet-part resolution touches.
- No new datencafe UI features (the Excel node keeps the "pick first sheet"
  warning behaviour).
- No changes to the repos' test infrastructure (vitest browser/webdriverio
  setup in xlsxReader stays as-is); regression tests run in the existing harness.
- No automated publishing; the owner pushes and tags xlsxReader (`v0.1.1`)
  themselves, and the datencafe pin bump in tasks is gated on that tag.

## Impact

- Companion repo `~/repos/xlsxReader` (owned, push later by user):
  `src/XlsxReader.ts` (resolution logic), `test/` (new fixtures + tests),
  `package.json` (version bump to 0.1.1), tag `v0.1.1`.
- datencafe `package.json` / `package-lock.json`: `xlsxreader` resolved commit
  moves to the new tag; still semver-compatible (`~0.1.0`), no breaking change.
- No API changes: `getWorksheetNames` and `readWorksheetByName` signatures and
  return shapes are unchanged; datencafe call sites need no code edits.

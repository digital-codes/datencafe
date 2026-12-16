# Spec Delta

## MODIFIED Requirements

### Requirement: Excel ingestion via in-house reader
The application SHALL read Excel (.xlsx) files using the in-house xlsxReader
library, replacing the SheetJS `xlsx` package, and SHALL support worksheet
selection and shared-string resolution. Worksheet selection SHALL resolve the
worksheet part through the workbook relationships (sheet `r:id` -> package
relationship target) so that the data returned always corresponds to the
requested sheet, even when sheet ids and worksheet file names disagree.

#### Scenario: Read worksheet
- **WHEN** the user loads an .xlsx file and selects a worksheet
- **THEN** its rows are parsed with correct header and cell values

#### Scenario: Missing SheetJS
- **WHEN** the runtime dependency manifest is reviewed
- **THEN** the `xlsx` package is absent and xlsxReader is used instead

#### Scenario: Sheet id differs from worksheet file name
- **WHEN** an .xlsx file contains a sheet whose `sheetId` does not match the
  ordinal of its worksheet package part (e.g. `sheetId="3"` with data in
  `sheet1.xml`, as in the RegioMovePort POI 2023 export with sheet `POI Liste`)
- **THEN** the named sheet's own data is read from the part named in the
  workbook relationships, with no error

#### Scenario: Non-first sheet selected in multi-sheet workbook
- **WHEN** the user selects a non-first sheet whose relationship target does
  not match the `sheetId`-derived file name (e.g. `public/data/bad.xlsx`,
  sheet `Kohlendioxid-Daten`, `sheetId="17"`, target `sheet2.xml`)
- **THEN** the returned table is the selected sheet's data, not another
  sheet's data and not an error

#### Scenario: Relationships mapping unavailable
- **WHEN** an .xlsx package has no `xl/_rels/workbook.xml.rels` entry for the
  sheet's `r:id` (or the relationships part is missing entirely)
- **THEN** worksheet reading falls back to the legacy
  `xl/worksheets/sheet<sheetId>.xml` path instead of failing outright

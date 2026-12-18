# Spec Delta

## ADDED Requirements

### Requirement: Multi-sheet workbook selection in the loader config
The Excel loader configuration dialog SHALL show the loaded workbook's
worksheet names as a selectable value list (blank stays the pick-first-sheet
fallback); a stored value that no longer exists SHALL resolve to the first
sheet; a loader without a loaded workbook SHALL keep the free-text fallback.

#### Scenario: Multi-sheet workbook
- **WHEN** a workbook with several worksheets is loaded (URL or file) and the
  config dialog opens
- **THEN** the sheet option offers the worksheet names from the loaded
  workbook as choices (e.g. the six Bruchsal sheet names from the warning
  alert)

#### Scenario: Stale stored value
- **WHEN** the stored sheet name no longer matches any worksheet
- **THEN** the dialog resolves the option to the first worksheet

#### Scenario: No workbook loaded
- **WHEN** the config dialog opens before any file was loaded
- **THEN** the sheet option stays a free-text field

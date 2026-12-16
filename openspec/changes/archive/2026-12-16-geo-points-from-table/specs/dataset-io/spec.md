# Spec Delta

## ADDED Requirements

### Requirement: Empty-row report and cleanup
The Excel loader SHALL detect fully-empty rows (every cell empty after value
coercion) and SHALL publish their share as a node warning readable via
getState (e.g. "5 of 8 rows (63%) are empty"). It SHALL offer a drop-empty
toggle that removes exactly those rows before publishing, and the toggle
SHALL default to keeping the rows — dropping happens only on explicit
configuration, so the assistant can read the report and ask the user first.

#### Scenario: Empty-row share reported, rows kept by default
- **WHEN** a loaded sheet carries fully-empty rows and the toggle is unset
- **THEN** the rows are published unchanged and a warning states the count,
  the share, and the dropEmpty hint

#### Scenario: Drop only on explicit configuration
- **WHEN** the user (or the assistant after asking) sets dropEmpty=1 and the
  node re-publishes
- **THEN** solely the fully-empty rows are removed; styled but
  content-carrying rows (e.g. a units row) stay

#### Scenario: Nothing left after cleaning
- **WHEN** a sheet carries only empty rows and dropEmpty=1 is set
- **THEN** the loader refuses with an honest message and publishes nothing

#### Scenario: Clean sheet leaves no stale warning
- **WHEN** a subsequent load produces no empty rows
- **THEN** the empty-row warning is cleared instead of riding meta forever

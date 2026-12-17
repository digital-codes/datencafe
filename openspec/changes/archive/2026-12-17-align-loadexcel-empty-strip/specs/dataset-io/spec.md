# Spec Delta

## REMOVED Requirements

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

**Reason**: xlsxReader 0.2.0 strips fully-empty rows and columns upstream
(its worksheet-parsing spec: "never carries fully-empty rows or columns"),
so loader-level detection can never fire and the dropEmpty toggle cannot be
reached. Dead code and a documented-but-unreachable behaviour contradict
the spec's role as a behaviour contract.
**Migration**: None required for data: sheets load with the empties already
dropped. Config surfaces that reference dropEmpty (agent recipes, docs)
are pruned; the option sat last in the loader's options array, so older
saved designs keep mapping their positional values to url/sheet/license/
attribution unchanged.

## ADDED Requirements

### Requirement: Excel loader publishes library-stripped tables
The Excel loader SHALL publish tables without fully-empty rows and columns,
relying on xlsxReader's strip semantics (fully-empty rows and columns are
removed upstream; empty cells within retained rows and columns are kept),
and SHALL NOT publish a loader-level empty-row warning or expose a
row-cleaning toggle.

#### Scenario: Styled-but-empty rows are gone upstream
- **WHEN** a sheet ends with rows that carry no value-bearing cells (e.g.
  styled placeholders) between or after content rows, possibly with a
  units row retained
- **THEN** the published table contains only the content rows in order,
  no empty-row warning rides meta, and no dropEmpty option exists on the
  node

#### Scenario: Fully-empty column dropped, empty cells kept
- **WHEN** a sheet carries a column that holds no value in any row while
  neighbouring columns do
- **THEN** that column is absent from the published table and empty cells
  inside retained rows and columns still come through as empty values

#### Scenario: Clean sheet still loads without warnings
- **WHEN** a sheet without any fully-empty rows or columns is loaded
- **THEN** the published table matches the sheet's content and metadata
  carries no empty-row warning

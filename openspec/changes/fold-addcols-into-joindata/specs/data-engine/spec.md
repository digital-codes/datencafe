# Spec Delta: data-engine

## REMOVED Requirements

### Requirement: AddCols merges columns only
The AddCols node SHALL restrict its per-column picker to the merge values
Ignore / Only-A / Only-B / Append — the arithmetic values Add/Sub/Mul/Div
are removed. Stored selections or design documents carrying a removed
value SHALL apply as the safe default (`Ignore`) instead of failing, on
both the live configure path and the import/restore path.

(Removed together with the addcols node class: the capability moves into
the joindata implicit-index mode described below; the separate legacy
fallback requirement is obsolete because designs referencing the removed
classname are no longer importable.)

## ADDED Requirements

### Requirement: JoinData implicit-index combine
The two-input combine node (`joindata`) SHALL offer the methods `keys`
(default) and `index`. `keys` keeps the keyed merge unchanged; `index`
combines both frames per row over an implicit `0..n-1` row-position key,
drops the helper column and picks output columns through per-column
roles. A row-count mismatch SHALL defer publishing without clearing
stored selections. Neither method implies aggregation or the creation of
constant or literal columns.

#### Scenario: Index combine of aligned frames
- **WHEN** the combine node runs in index mode on two frames with equal row
  counts and configured roles
- **THEN** the output is the per-row combination of the chosen columns, the
  row-position helper column is absent, and duplicate output names carry
  deterministic suffixes

#### Scenario: Index-mode role picker
- **WHEN** the index-mode option list is rebuilt for two dataframe inputs
- **THEN** shared columns offer `Ignore / Only-A / Only-B / Append` (Append
  emits both series, the second with a deterministic dedupe suffix) and
  columns existing on only one side appear as `col_A`/`col_B` with
  `Ignore / Append`, appending that side's series unchanged

#### Scenario: Row mismatch defers
- **WHEN** the two attached inputs carry different row counts
- **THEN** no output is published and the stored selections survive
  the rebuilt-config cycle

#### Scenario: Method default keeps keyed join
- **WHEN** the combine node's config is rebuilt without a stored method
- **THEN** the method defaults to `keys`: the First/Second key roles select
  the join keys and the `inner`/`left`/`outer` modes behave as before

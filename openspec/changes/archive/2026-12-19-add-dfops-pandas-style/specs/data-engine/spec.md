# Spec Delta

## ADDED Requirements

### Requirement: Derived-column operation lines (DfOps)
The DfOps node (catalog entry `dfmath`) SHALL offer three operation
lines. Each line consists of a primary column and an OPTIONAL second
column selection with an empty choice: second column chosen → operator
line (`+ - * /`) writing a new prefilled-name column; second column
empty → scalar math or a conversion; no column/second/conversion/scalar
→ idle. On lines 2 and 3 the primary column parks the whole line.

#### Scenario: Two-column arithmetic proposal
- **WHEN** the input carries two numeric columns and the configuration is
  opened
- **THEN** a line is proposed for those columns (e.g. division) with the
  second column selected and the target name prefilled from the operands

#### Scenario: Scalar line
- **WHEN** a line selects one column, no second column, a scalar and an
  operator (e.g. `amount * 2`)
- **THEN** the result column contains the scalar-computed values per row

#### Scenario: Conversion set is sufficient
- **WHEN** a line converts a string column of numerals to numbers
- **THEN** parseable values become numbers and unparseable ones become
  NaN in the result column; to-string yields plain integer strings
  usable as category keys; round/floor/ceil shape numeric columns; all
  conversion results land in their own column and the source passes
  through unmodified; round/floor/ceil are never proposed for integer
  columns

#### Scenario: Prefill tracks the line until renamed
- **WHEN** the columns, scalar or operator of a line change before its
  target name was edited manually
- **THEN** the prefilled target name regenerates from the new operands
  (e.g. `amount_div_area`); once the user has typed a custom name, further
  operand/operator changes leave it untouched

#### Scenario: Original columns pass through unmodified
- **WHEN** the default proposals are applied to an input with two numeric
  columns
- **THEN** both original columns appear in the output with their original
  values and dtypes; conversions land in additional result columns

#### Scenario: Idle lines and parked lines
- **WHEN** one or two lines have no primary column (lines 2 and 3), or no
  second column, no conversion and no scalar
- **THEN** only the configured lines run, and the output is the input
  DataFrame with the columns added/converted by the active lines

#### Scenario: Config popover stays closable
- **WHEN** the DfOps config popover is opened on a narrow viewport with
  its content taller than the viewport
- **THEN** a Close control is visible without scrolling and closes the
  popover, applying the configured lines

### Requirement: AddCols merges columns only
The AddCols node SHALL restrict its per-column picker to the merge values
Ignore / Only-A / Only-B / Append — the arithmetic values Add/Sub/Mul/Div
are removed. Stored selections or design documents carrying a removed
value SHALL apply as the safe default (`Ignore`) instead of failing, on
both the live configure path and the import/restore path.

#### Scenario: Picker offers merge values only
- **WHEN** the AddCols config is rebuilt for two dataframe inputs
- **THEN** every common-numeric column offers Ignore / Only-A / Only-B /
  Append and no arithmetic values

#### Scenario: Legacy selection falls back
- **WHEN** a saved selection or imported design sets a common column to a
  removed arithmetic value
- **THEN** the option applies as `Ignore`, the import succeeds, and the
  remaining merge selections are preserved
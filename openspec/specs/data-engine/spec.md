# data-engine Specification

## Purpose

Defines the data-processing core of datencafe: the tabular operations exposed
by nodes and the schema information that flows between them, implemented on the
in-house dflib DataFrame and dfConverters conversions instead of danfojs and
TensorFlow.js preprocessing.

## Requirements


### Requirement: DataFrame operations
The data engine SHALL provide the tabular operations used by the pipeline nodes
— load, select rows/columns/cells, add/rename/drop columns, add rows, group,
join, scalar math and statistics — on a single in-house dflib DataFrame type,
with any capability missing from dflib implemented and tested there first.

#### Scenario: Basic selection and maths
- **WHEN** a node applies a column selection, row filter (equality and
  comparison) or scalar arithmetic on columns
- **THEN** the result is a DataFrame with the expected columns, rows and computed values

#### Scenario: Join two frames
- **WHEN** a join node receives two frames and a key selection (one or more
  columns) with inner, outer or left mode
- **THEN** the result combines the frames according to the chosen mode and keys

#### Scenario: Group keys
- **WHEN** a grouping node groups rows by a column
- **THEN** the node obtains the distinct column values from dflib and emits the
  group-key frame it did with danfojs

#### Scenario: Type inference
- **WHEN** a DataFrame is constructed from raw rows
- **THEN** each column's dtype (integer/float/string) is inferred and reported

### Requirement: Loader IO without danfojs
Loader nodes SHALL parse CSV, JSON and Excel sources without danfojs: CSV via a
pinned in-repo parser with delimiter sniffing, JSON via the platform
FileReader/JSON pipeline, Excel via the existing xlsxreader node, all producing
dflib DataFrames with a header row as column names.

#### Scenario: CSV loading
- **WHEN** a CSV file with a common delimiter (`,`/`;`) is loaded or uploaded
- **THEN** a DataFrame with the first row as columns and inferred dtypes results, equal to before

#### Scenario: Excel header handling
- **WHEN** an Excel sheet is loaded via xlsxreader
- **THEN** the header row becomes the DataFrame columns and data rows follow,
  matching the former danfojs behaviour (drop/reset of the header row gone)

### Requirement: Tensor and image conversion boundary
TensorFrame↔tensor and tensor↔image conversions SHALL be centralised in
dfConverters; the data pipeline (preprocessing) SHALL NOT import
TensorFlow.js, and TensorFlow.js is consumed only where conversions or ML
demos require it until the ML lab phase removes it.

#### Scenario: DataFrame to tensor and back
- **WHEN** a DataFrame is converted to a tensor and that tensor is converted back
- **THEN** the values and column names round-trip correctly (row/column mapping bug fixed)

#### Scenario: Webcam and sketch conversions
- **WHEN** the webcam captures a frame or the sketch is drawn and the image
  data is resized, normalised or exported
- **THEN** the pipeline uses dfConverters image helpers, not inline TensorFlow.js plumbing

#### Scenario: Preprocessing without TensorFlow.js
- **WHEN** a data-flow build runs a full pipeline of non-ML nodes (e.g. RandomGenerator into a line chart)
- **THEN** no TensorFlow.js code executes during preprocessing

### Requirement: Streaming append semantics
The RealTime node SHALL maintain its stream DataFrame on dflib by appending
messages to a row batch with a stable column set (union tracked across
messages, parity with the former concat+dropNa behaviour) and SHALL publish
updates per message as before.

#### Scenario: Message stream
- **WHEN** successive WebSocket messages add rows and occasionally omit keys
- **THEN** the published DataFrame keeps the stable set of seen columns (values
  empty when a key is absent), and consumers receive data updates per message

### Requirement: Mapping third-party usage to in-house types
All node operations previously expressed against danfojs SHALL be expressed
against dflib via the `DcNode.dfd` facade (including a dtype adapter preserving
the `int32|float32|string` vocabulary), and danfojs and its transitive
SheetJS/dependency chain SHALL be removed from datencafe (declarations,
vite aliases, ambient shims, vendored override tarball).

#### Scenario: Parity check
- **WHEN** a node that previously used danfojs is exercised with equivalent input
- **THEN** it produces equivalent output using dflib

#### Scenario: Store wire format stable
- **WHEN** nodes publish data to the provider store
- **THEN** the stored payload remains an array of row objects, so designs saved before the swap still load

#### Scenario: danfojs removed
- **WHEN** the dependency manifest and source tree are reviewed
- **THEN** no danfojs imports, deep-import shims, vite aliases or vendored
  danfojs/SheetJS override tarballs remain

### Requirement: Schema propagation between nodes
Each node SHALL advertise the schema of its outputs (per port: column names and
types) derived from the dflib DataFrame, and this schema SHALL propagate along
edges so downstream nodes can configure themselves before data is produced.

#### Scenario: Downstream pre-configuration
- **WHEN** an upstream node publishes a schema
- **THEN** a connected downstream node receives it and prepares its options without needing the data

#### Scenario: Schema change
- **WHEN** an upstream schema changes (columns or types differ from the last known schema)
- **THEN** the downstream node is notified and reconfigures while preserving still-valid user choices

### Requirement: Group-by aggregation node
The data engine SHALL provide an aggregation node that reduces a table to one
row per distinct combination of the columns configured as `Group`, computing a
per-column aggregate for the remaining columns. Every input column SHALL carry
exactly one role: `Group` (key column, kept as-is), `Ignore` (dropped from the
output), or an aggregate. Each non-key column is therefore either aggregated
or dropped — no role carries raw row values through the reduction.

#### Scenario: Totals over two key columns
- **WHEN** a table with columns Stadtteil (string), Jahr (numeric) and
  Personen (numeric) is aggregated with `Group` on Stadtteil and Jahr and
  `Sum` on Personen
- **THEN** the output holds exactly one row per distinct (Stadtteil, Jahr)
  pair with the summed Personen values, nothing else

#### Scenario: Role semantics
- **WHEN** a column is set to `Ignore`
- **THEN** the column disappears from the output

#### Scenario: Output order
- **WHEN** the aggregation produces its result
- **THEN** key rows appear in key first-appearance order and columns in
  input order (keys first)

### Requirement: Aggregate operator availability
The aggregation node SHALL offer `Sum`, `Count`, `Min`, `Max`, `Mean` and
`Median` ONLY for numeric columns; non-numeric columns SHALL see only the
roles `Group` and `Ignore`.

#### Scenario: Non-numeric columns have no aggregation
- **WHEN** the option list is built for a string column
- **THEN** only `Group` and `Ignore` are offered — no aggregate choices

#### Scenario: Numeric columns get the full set
- **WHEN** the option list is built for a numeric column
- **THEN** `Sum`, `Count`, `Min`, `Max`, `Mean`, `Median` are offered next to
  `Group` and `Ignore`

### Requirement: Missing value strategy for aggregate columns
The aggregation node SHALL offer a node-level fill strategy for missing
values in aggregate columns with the choices `0` (default), `Backfill` and
`Forwardfill`, and SHALL apply the chosen strategy to every aggregate column
before the aggregate is computed. `Group` columns SHALL NOT be filled.

#### Scenario: Zero fill
- **WHEN** the strategy is `0` and an aggregate column holds a missing value
  inside a group
- **THEN** the missing value counts as 0 in Sum/Mean/Min/Max/Median and
  Count covers every row

#### Scenario: Forward- and backfill
- **WHEN** the strategy is `Backfill` (or `Forwardfill`)
- **THEN** a missing aggregate value takes the next (respectively previous)
  valid value in the column's row order before grouping

#### Scenario: Key columns untouched
- **WHEN** a fill strategy is active
- **THEN** `Group` columns carry their raw first-row values unchanged

#### Scenario: Default strategy
- **WHEN** the option list is built and the user has made no explicit choice
- **THEN** the fill strategy defaults to `0`

### Requirement: Aggregation defaults and failure mode
On first schema arrival the aggregation node SHALL default string columns to
`Group` and numeric columns to `Sum`; when no column is set to `Group` the
node SHALL produce an empty output instead of silently passing the input
through.

#### Scenario: Schema-driven defaults
- **WHEN** the schema arrives and the user has made no explicit choice yet
- **THEN** string columns start as `Group` and numeric columns as `Sum`

#### Scenario: Missing group configuration is loud
- **WHEN** the node runs without any column set to `Group`
- **THEN** it produces an empty output (no rows)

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

### Requirement: Describe statistics include median and deciles
The DataInfo node's describe-statistics table SHALL label the median row as
`median` (value unchanged) and SHALL add `10%` (10th percentile) and `90%`
(90th percentile) rows for every numeric column, in the row order `count`,
`mean`, `std`, `median`, `min`, `max`, `10%`, `25%`, `75%`, `90%`. Statistics
SHALL be computed client-side with linear interpolation on the sorted column
values (numpy-style quantile convention); non-numeric columns keep NaN cells
for every statistic row.

#### Scenario: Numeric column statistics
- **WHEN** a numeric column is described by a DataInfo node
- **THEN** the statistics table shows the rows `count`, `mean`, `std`,
  `median`, `min`, `max`, `10%`, `25%`, `75%`, `90%` in that order for that
  column

#### Scenario: Non-numeric column statistics
- **WHEN** a string column is described by a DataInfo node
- **THEN** every statistic row (including `10%`, `median` and
  `90%`) shows a NaN cell for that column

#### Scenario: Downstream display of the description
- **WHEN** the DataInfo output is shown via a table display (the mandatory
  datainfo→table pairing)
- **THEN** the median and decile rows appear in the description table
  on screen and in the printed PDF display section, in the specified order

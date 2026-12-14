# Spec Delta

## ADDED Requirements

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

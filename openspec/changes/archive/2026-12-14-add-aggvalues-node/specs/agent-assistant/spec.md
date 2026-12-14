# Spec Delta

## ADDED Requirements

### Requirement: Catalog fidelity
The node catalog texts SHALL state each node class's real capability,
including what it cannot do: `grpitems` SHALL be described as a
distinct-value list helper with no aggregation, and `addcols` as a
row-aligned two-input per-column combiner that cannot create constant or
literal columns.

#### Scenario: No invented aggregation capability
- **WHEN** the catalog digest for `grpitems` or `addcols` is read
- **THEN** it states the actual semantics (distinct values; row-aligned
  column combination) and their limits instead of implying aggregation or
  literal-column creation

### Requirement: Multi-file totals recipe
The curated recipe set SHALL include a recipe for totals across several
schema-identical files: loading each file, stacking them with addrows chains,
and aggregating with the aggregation node using explicit per-column roles.

#### Scenario: Recipe available with precondition warning
- **WHEN** a task asks for totals across several schema-identical files
- **THEN** list_recipes offers the recipe whose steps load per file, stack
  via addrows, aggregate via the aggregation node with explicit roles, and
  warn that addcols Add-chains are valid only when all inputs have identical
  row counts and identical key order

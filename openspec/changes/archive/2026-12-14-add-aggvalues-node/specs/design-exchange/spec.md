# Spec Delta

## ADDED Requirements

### Requirement: Filter and drop preservation on import
The import contract SHALL apply to the row-filter node like every
schema-dependent node (defer on missing inputs, rebuild, restore saved
choices), SHALL self-heal a document that ships a schema with wiped filter
options by rebuilding them, and SHALL preserve a stored EMPTY rename target
(a column drop) across the rebuild.

#### Scenario: Filter node built like the others
- **WHEN** a design containing a configured row-filter node (with or without
  its port-B value list) is imported
- **THEN** the filter node keeps its stored mode/column/filter choices and
  recomputes like the join/rename/grouping nodes instead of retaining an
  empty option list

#### Scenario: Wiped filter options self-heal
- **WHEN** an imported document carries a filter node whose specs exist but
  whose options list is empty (shape of exports from the old
  clear-on-missing behaviour)
- **THEN** the options are rebuilt (saved choices restored where still
  valid) and the node becomes configurable again

#### Scenario: Dropped column stays dropped
- **WHEN** a rename node's stored target for a column is an empty string
  and the design is re-imported
- **THEN** the column is still dropped after the option rebuild, not
  resurrected under its original name

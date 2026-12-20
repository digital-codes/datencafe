# Spec Delta: agent-assistant

## MODIFIED Requirements

### Requirement: Catalog fidelity
The node catalog texts SHALL state each node class's real capability,
including what it cannot do: `grpitems` SHALL be described as a
distinct-value list helper with no aggregation, and `joindata` as the
single two-input combine node, described with both methods' real
semantics and limits — no aggregation, no constant or literal columns.
The catalog digest and NODE CATALOG anchor SHALL also carry each class's
bounded `function` description so the catalog fits one tool result.

#### Scenario: No invented aggregation capability
- **WHEN** the catalog digest for `grpitems` or `joindata` is read
- **THEN** it states the actual semantics (distinct values; combine node)
  and their limits instead of implying aggregation or literal-column
  creation

#### Scenario: No combine ambiguity in the catalog
- **WHEN** the catalog digest lists the two-input combine node
- **THEN** the entry names `keys` mode (merge on selected key columns,
  inner/left/outer) and `index` mode (row-aligned combination over the
  row position, identical row counts AND key order required), and
  `addcols` no longer appears as a separate class

#### Scenario: Digest carries the function text
- **WHEN** the `getCatalog` digest or the NODE CATALOG anchor is read
- **THEN** each implemented class line includes its bounded `function`
  description alongside the localized label/info and port kinds, and the
  whole catalog still fits a single tool result without triggering repeat
  re-reads

### Requirement: Multi-file totals recipe
The curated recipe set SHALL include a recipe for totals across several
schema-identical files: loading each file, stacking them with addrows
chains, and aggregating with the aggregation node using explicit
per-column roles. Recipe texts SHALL NOT teach combine patterns that rely
on removed node capabilities (the former addcols arithmetic chains);
row-aligned column combination SHALL be taught as the `joindata` index
mode and keyed row matching as the `keys` mode.

#### Scenario: Recipe available with precondition warning
- **WHEN** a task asks for totals across several schema-identical files
- **THEN** list_recipes offers the recipe whose steps load per file, stack
  via addrows, aggregate via the aggregation node with explicit roles, and
  the notes teach that row-aligned combination (identical row counts and
  key order required) is the `joindata` index mode while differing key
  sets belong to the `keys` mode

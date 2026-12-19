# Spec Delta

## ADDED Requirements

### Requirement: Node function descriptions
Every implemented node class in the node catalog SHALL carry an English
`function` field describing the implementation in an operational pandas-like,
SQL-like or NumPy-like style — inputs/outputs, options with defaults and
constraints, and edge-case behaviour — derived from the actual class
implementation with no invented capability. Classes that resist those styles
SHALL be flagged in a dedicated review document. Classes with
`implemented: false` SHALL NOT carry a `function` field.

#### Scenario: Function text mirrors implementation
- **WHEN** a `function` text for an implemented class (e.g. `selrows`,
  `aggvalues`, `renamecols`) is read
- **THEN** it states the class's real semantics (pandas/SQL/NumPy operational
  form), its option ids with defaults, and its open limitations — consistent
  with the class implementation, not the UI tooltip wording

#### Scenario: Not-implemented classes carry no function text
- **WHEN** a catalog entry with `implemented: false` is inspected
- **THEN** it has no `function` field (empty or absent), and the per-class
  review of expressibility is recorded in the review document rather than
  invented here

#### Scenario: Inexpressible classes are flagged for review
- **WHEN** a class cannot be honestly described in the pandas/SQL-like style
  (streaming, pure renderers, side-effecting loaders)
- **THEN** a dedicated review document lists that class with the reason and the
  closest faithful function text (or none), so the owner can decide the wording

### Requirement: Prompts direct the model to the function descriptions
The committed locale prompt files (en/de) SHALL instruct the assistant that the
per-node `function` text (as delivered by the catalog digest) is the semantic
source of truth for node behaviour and option usage, and that plans and
configuration arguments SHALL be derived from it instead of guessed semantics.

#### Scenario: Prompt wording references the function text
- **WHEN** the en or de locale prompt set is inspected
- **THEN** the system/stage or `getCatalog` wording names the `function`
  description as the source for node semantics and option usage

### Requirement: Recipes stay consistent with function descriptions
The curated recipe set (en/de) SHALL not paraphrase node semantics in ways that
contradict the class `function` texts; steps and notes describing node
behaviour SHALL use the same facts (semantics, option defaults, limits), and
the en/de step parity of every recipe SHALL be preserved.

#### Scenario: Recipe wording matches function semantics
- **WHEN** a recipe step or note restates what a node does (e.g. selvalues
  distinct list, addrows stacking, linregress own-scatter rendering)
- **THEN** the statement agrees with that node's `function` text, and the
  recipe still has the same number of steps in both locales

## MODIFIED Requirements

### Requirement: Catalog fidelity
The node catalog texts SHALL state each node class's real capability,
including what it cannot do: `grpitems` SHALL be described as a
distinct-value list helper with no aggregation, and `addcols` as a
row-aligned two-input per-column combiner that cannot create constant or
literal columns. The catalog digest and NODE CATALOG anchor SHALL also carry
each class's bounded `function` description so the catalog fits one tool
result.

#### Scenario: No invented aggregation capability
- **WHEN** the catalog digest for `grpitems` or `addcols` is read
- **THEN** it states the actual semantics (distinct values; row-aligned
  column combination) and their limits instead of implying aggregation or
  literal-column creation

#### Scenario: Digest carries the function text
- **WHEN** the `getCatalog` digest or the NODE CATALOG anchor is read
- **THEN** each implemented class line includes its bounded `function`
  description alongside the localized label/info and port kinds, and the
  whole catalog still fits a single tool result without triggering repeat
  re-reads

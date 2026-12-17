# design-exchange Specification

## Purpose

Defines how a complete datencafe design is saved to and restored from a single
JSON document, so that authored pipelines, their data and their narrative can
be exported, shared and reloaded without loss or corruption.

## Requirements


### Requirement: Complete design export
The application SHALL export the entire design — version, graph, node
definitions, store data and story metadata — as a single JSON document, and
SHALL remain able to omit heavy data on request.

#### Scenario: Full export
- **WHEN** the user exports a design with full data enabled
- **THEN** the document contains the version, graph, node configs, store data and story metadata

#### Scenario: Lightweight export
- **WHEN** the user exports with full data disabled
- **THEN** the document omits or empties the stored data while keeping the graph and node configs

### Requirement: Design import validation
On import, the application SHALL validate the required sections and the design
version, and SHALL reject documents that are missing required sections or were
written by an incompatible version.

#### Scenario: Valid document
- **WHEN** a well-formed document of the current version is imported
- **THEN** the design is restored and the workspace reflects it

#### Scenario: Wrong version
- **WHEN** a document declares an incompatible version
- **THEN** the import is refused with a clear message and the current workspace is left unchanged

### Requirement: Dependency-ordered node re-initialisation
On import, nodes SHALL be (re)initialised so that a node that depends on the
schema or data of upstream nodes is configured only after those upstream nodes
have produced their schema/data, regardless of their order in the document.

#### Scenario: Schema-dependent node restored
- **WHEN** a document containing join, rename or grouping nodes is imported
- **THEN** those nodes rebuild their options from their inputs before their saved selections are applied

#### Scenario: Order independence
- **WHEN** the nodes appear in the document in an order that does not match the graph's data flow
- **THEN** the import still produces the same configured pipeline

### Requirement: Preservation of user choices on import
Import SHALL preserve user-chosen settings (such as join keys and column
renames) across the rebuild of node options, and SHALL NOT silently reset them
to defaults.

#### Scenario: Join keys kept
- **WHEN** a design with configured join keys is exported and re-imported
- **THEN** the same join keys remain selected after import

#### Scenario: Missing inputs handled
- **WHEN** an input required for a node's configuration is not yet available during import
- **THEN** the node defers configuration and applies the saved choices once the input becomes available, rather than clearing them

### Requirement: Lossless round trip
Exporting a design and importing that same document SHALL reproduce an
equivalent design (same nodes, edges, configs, story and, when data was
included, data).

#### Scenario: Round trip equivalence
- **WHEN** a design is exported and immediately re-imported
- **THEN** the resulting graph, node configurations and story metadata match the originals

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

### Requirement: Story metadata stored as scalars
The story metadata kept in the design document SHALL store category and tag
values as scalar strings. Selection controls that expose structured option
values (label + value objects) SHALL be normalised to their scalar value on
save, so exported design documents contain plain strings. Import SHALL be
tolerant of documents produced before this change: object-shaped category/tag
values SHALL be normalised to their scalar value on load instead of leaking
into story metadata, export or print.

#### Scenario: Export contains scalar metadata
- **WHEN** a story category and tags were picked from selection options and
  the design is exported as JSON
- **THEN** `story.category` is a string and `story.tags` is a list of strings
  — no option objects appear in the document

#### Scenario: Import of legacy object-shaped metadata
- **WHEN** a design document with object-shaped (label + value) category or
  tag values is imported
- **THEN** the story metadata holds the scalar values and the print and story
  views display the label text

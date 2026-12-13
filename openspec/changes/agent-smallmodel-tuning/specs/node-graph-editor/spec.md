# Spec Delta: node-graph-editor

## ADDED Requirements

### Requirement: Edge label numbering
The editor SHALL number canvas edge labels by creation order so the leading
number is the actual edge number (e1, e2, e3 …) with the destination port as
the suffix (e.g. `e2-A`); the documented numeric collision suffix (`.k`)
applies unchanged after undo/re-add drift. The connect journal entry SHALL
record the actual (unique) label so an undo re-add reproduces it.

#### Scenario: Sequential numbering
- **WHEN** edges are created one after another
- **THEN** their labels carry the running edge number (e1-A, e2-B, …)

#### Scenario: Same path for all creators
- **WHEN** the agent tool or a journal undo creates an edge
- **THEN** the label follows the same numbering as a manual drag connect

#### Scenario: Journal parity
- **WHEN** a connect is journaled
- **THEN** the journal entry carries the actual unique label, not a recomputed base label

## MODIFIED Requirements

### Requirement: Data-value inspection on nodes
The editor SHALL allow the user to inspect a node's current data (table
preview, download) directly from the graph. Peek actions in the node popover
(source nodes) and the edge popover SHALL open a bounded tabular preview
(header + <=5 rows) of the carried data — for edges, the source node's
output on that wire — via the read-only preview seam.

#### Scenario: Preview output
- **WHEN** the user requests the data of a node that has produced output
- **THEN** a table preview of that node's data is shown

#### Scenario: Download output
- **WHEN** the user requests a download of a node's data
- **THEN** the data is offered as a file named from the node id

#### Scenario: Peek from the node popover
- **WHEN** the user opens a source node's popover and picks the peek action
- **THEN** a tabular preview of that node's first rows (header + <=5 rows) opens

#### Scenario: Peek from the edge popover
- **WHEN** the user opens an edge's popover and picks the peek action
- **THEN** a tabular preview of the data the edge carries (the source node's output) with header + <=5 rows opens

#### Scenario: No data yet
- **WHEN** the user peeks a node or edge whose data has not been produced
- **THEN** the preview states that no data is present instead of showing an empty table

#### Scenario: Read-only
- **WHEN** a peek preview is opened
- **THEN** no journal entry is recorded and the design is unchanged

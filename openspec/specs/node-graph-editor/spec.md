# node-graph-editor Specification

## Purpose

Defines the visual pipeline editor where learners wire data-processing nodes
together — the central interaction of datencafe — so that graphs can be built,
edited and inspected with a light, in-house canvas implementation.

## Requirements

### Requirement: Canvas graph rendering
The editor SHALL render the pipeline as a graph of nodes and directed edges on
a canvas, replacing cytoscape.js, and SHALL support shapes, labels, optional
icons, pan, zoom and fit-to-content.

#### Scenario: Empty graph
- **WHEN** the workspace opens with no design loaded
- **THEN** an empty canvas is shown with controls to add the first node

#### Scenario: Pan and zoom
- **WHEN** the user pans or zooms the canvas
- **THEN** the graph view moves/scales accordingly and node positions are preserved

### Requirement: Interactive edge creation
The editor SHALL allow the user to create an edge by dragging from a node to
another node, and SHALL validate that the target port is compatible with the
source port.

#### Scenario: Connect compatible ports
- **WHEN** the user drags from an output port to a free input port
- **THEN** an edge is created and the downstream node begins listening to the upstream signal

#### Scenario: Reject incompatible connection
- **WHEN** the user drags to a port that is already occupied or of an incompatible kind
- **THEN** no edge is created and the user is informed

#### Scenario: Delete edge
- **WHEN** the user removes an edge
- **THEN** the downstream node stops listening and its derived configuration is cleared

### Requirement: Node lifecycle on the canvas
The editor SHALL support adding, selecting, configuring, moving and removing
nodes, and SHALL keep the canvas, the node instances and the stored data in
sync.

#### Scenario: Add node
- **WHEN** the user adds a node of a given class
- **THEN** a node instance is created, registered with the data store, and drawn on the canvas

#### Scenario: Remove node
- **WHEN** the user removes a node
- **THEN** its edges are removed, its listeners are detached, and its stored data is discarded

### Requirement: Data-value inspection on nodes
The editor SHALL allow the user to inspect a node's current data (table preview,
download) directly from the graph.

#### Scenario: Preview output
- **WHEN** the user requests the data of a node that has produced output
- **THEN** a table preview of that node's data is shown

#### Scenario: Download output
- **WHEN** the user requests a download of a node's data
- **THEN** the data is offered as a file named from the node id

### Requirement: Deterministic serialization of the graph
The editor SHALL expose the full graph (nodes, positions, edges) in a stable,
JSON-serialisable form so it can be saved, restored and diffed.

#### Scenario: Round-trip
- **WHEN** a graph is serialised and then deserialised
- **THEN** node identities, positions and edges are reproduced exactly

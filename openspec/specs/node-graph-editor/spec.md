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
### Requirement: Deterministic serialization of the graph
The editor SHALL expose the full graph (nodes, positions, edges) in a stable,
JSON-serialisable form so it can be saved, restored and diffed.

#### Scenario: Round-trip
- **WHEN** a graph is serialised and then deserialised
- **THEN** node identities, positions and edges are reproduced exactly

### Requirement: Acyclicity part of connect validation
Connection validation (drag connect, agent tool, journal re-add) SHALL
include an acyclicity check next to the existing port checks: an edge is
refused when source and target already lie on one directed path (the target
can reach the source), with the pipeline-is-acyclic message.

#### Scenario: Cycle check with port check
- **WHEN** a connection passes the port checks but closes a cycle
- **THEN** it is refused with the acyclicity reason, consistent with the
  other refusal reasons reported for incompatible connections

### Requirement: Typing in the connect layer
Interactive edge creation and the connect validation SHALL be type-aware:
producer nodes declare an output kind and typed consumers declare port
kinds on the canvas via `NodeConfig.outputKind` and `NodePort.kind`, so the
library-side kind-mismatch check participates in the connect validation
alongside the port occupancy rules.

#### Scenario: Mixed node declares both kinds
- **WHEN** a gpMerge node is placed on the canvas
- **THEN** its canvas node declares one input port with the `featureset`
  kind and one with the `dataframe` kind, and its output declares the
  `featureset` output kind

#### Scenario: Rejection is surfaced
- **WHEN** a kind-mismatched wire is attempted (drag, agent tool, journal
  re-add — all paths run through the same connect handler)
- **THEN** the rejection reason reaching the user names the type conflict

### Requirement: Touch gestures on the canvas
On touch devices the canvas SHALL be fully gesture-capable: dragging a node
continues for the whole drag (the browser SHALL NOT take the touch over for
page scrolling, which cancels the pointer mid-drag), background panning and
pinch zoom work, and the long-press menu gesture stays usable without the
native text-selection callout interfering. Mouse/trackpad behaviour is
unchanged.

#### Scenario: Node drag on touch completes
- **WHEN** the user touches a node and drags it across the canvas on a touch device
- **THEN** the node follows the pointer for the entire drag and stays where it was dropped

#### Scenario: Pan and pinch on touch still work
- **WHEN** the user drags the empty canvas background or pinch-zooms with two fingers on a touch device
- **THEN** the viewport pans/zooms instead of the page scrolling

#### Scenario: Long-press menu unaffected
- **WHEN** the user long-presses a node or edge on a touch device without moving beyond the hold threshold
- **THEN** the node/edge context menu opens as on desktop and no native selection/callout UI appears

### Requirement: Parallel same-pair edges render separated
When two or more edges connect the same source node to the same destination
node (e.g. one source wired to two different input ports of one node), the
canvas SHALL render them as automatically separated curved lines instead of
identical straight lines, so each edge, its label and its arrow are visible
and individually selectable. Edges between different node pairs keep the
straight rendering, and the graph data (edge identity, ports, labels,
serialization) is unchanged by the separation.

#### Scenario: Two ports of one destination
- **WHEN** a source node is connected to two different input ports of the same destination node
- **THEN** the two edges are drawn as visibly separated curved paths (no direct overlap)

#### Scenario: Single edge unchanged
- **WHEN** exactly one edge exists between a node pair
- **THEN** it renders as a straight line as before

#### Scenario: Curve follows selection and labels
- **WHEN** one of the separated parallel edges is hovered, selected, labelled or hit-tested
- **THEN** the interaction geometry follows the curved path (each edge is individually reachable) and the edge label sits on its own curve

#### Scenario: Serialization unaffected
- **WHEN** a design with separated parallel edges is exported and re-imported
- **THEN** node positions, edge identities and ports round-trip exactly as before

### Requirement: Port choice survives the connect tap
When an edge drop lands on a target with several free input ports, the
port-choice widget SHALL behave as a distinct interaction step: it appears
only after the drop tap has fully completed (its synthesized click may not
dismiss it), it does not close on outside clicks, and it closes only when
the user picks a port or activates an explicit cancel action. Picking a
port wires the edge; cancelling wires nothing.

#### Scenario: Widget stays open after the drop
- **GIVEN** a source connected by drag-drop to a two-port target (ports A + B)
- **WHEN** the drop tap completes on a touch device
- **THEN** the port-choice widget appears and remains visible with both port options

#### Scenario: Explicit port pick wires the edge
- **WHEN** the user activates one port option in the widget
- **THEN** the widget closes and the edge is wired to that port with the
  normal label numbering and port state

#### Scenario: Cancel wires nothing
- **WHEN** the user activates the cancel action in the widget
- **THEN** the widget closes and no edge is created

#### Scenario: Outside taps do not close it
- **WHEN** the user taps the canvas background while the port-choice widget is open
- **THEN** the widget stays open until a port pick or cancel (no accidental dismissal)

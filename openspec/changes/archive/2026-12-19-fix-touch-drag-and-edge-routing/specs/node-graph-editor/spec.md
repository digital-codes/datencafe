# Spec Delta

## ADDED Requirements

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

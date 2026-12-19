# Spec Delta

## ADDED Requirements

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

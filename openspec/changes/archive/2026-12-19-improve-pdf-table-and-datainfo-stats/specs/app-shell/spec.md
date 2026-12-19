# app-shell Delta

## ADDED Requirements

### Requirement: Story PDF styles table display sections
The story print view SHALL render canvas-less display nodes (data tables)
within the Display sections as styled tables consistent with the document's
overall look — visible cell borders, a visually distinct header row, padded
cells and readable spacing — instead of an unstyled, borderless text block.
The printed table SHALL use the light palette regardless of the app theme and
SHALL keep the existing 10-row clip and its note.

#### Scenario: Table display prints as a styled table
- **WHEN** the user exports a story whose Display sections include a table
  display node (e.g. a TablePlot/Datenbeschreibung table)
- **THEN** the printed table shows cell borders, a distinct header row and
  padded, aligned cells matching the styling of the on-screen table view

#### Scenario: Table styling does not leak into the app shell
- **WHEN** the story print view is rendered
- **THEN** the added table styling applies to the print document (print page
  context) and does not alter the on-screen table display behaviour already
  defined by the visualization capability

#### Scenario: Clipped table keeps its note
- **WHEN** a table display has more than 10 data rows at print time
- **THEN** the printed table is clipped to the first 10 rows and the clip
  note ("Tabelle auf die ersten 10 Zeilen gekuerzt.") is printed beneath it

### Requirement: Dev hot replacement resets the workspace
During development, a hot module replacement touching the workspace subtree
(work view, flow component, node/service modules they import) SHALL reset
the design netlist and both workspace panes — the flow pane and the display
pane SHALL come back free of stale node state and orphaned visuals, and the
netlist stored before the update SHALL not be carried into the reloaded
workspace. This requirement applies to the dev server only and does not
constrain production behaviour.

#### Scenario: Hot update of a workspace module
- **WHEN** a module of the workspace subtree is edited while the dev server
  is running and the workspace holds a designed flow with displays
- **THEN** the workspace resets cleanly: the design netlist is cleared and
  both panes remount without leftover plot/table containers from the
  previous state

#### Scenario: Netlist state does not survive hot updates
- **WHEN** a hot update of a workspace module occurs
- **THEN** the stored node outputs/design netlist from before the update are
  not carried into the reloaded workspace (no silent stale-data displays)

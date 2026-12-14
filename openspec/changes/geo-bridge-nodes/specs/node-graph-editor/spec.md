# Spec Delta

## ADDED Requirements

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

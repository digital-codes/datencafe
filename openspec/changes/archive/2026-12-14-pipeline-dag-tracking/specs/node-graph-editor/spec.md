# Spec Delta

## ADDED Requirements

### Requirement: Acyclicity part of connect validation
Connection validation (drag connect, agent tool, journal re-add) SHALL
include an acyclicity check next to the existing port checks: an edge is
refused when source and target already lie on one directed path (the target
can reach the source), with the pipeline-is-acyclic message.

#### Scenario: Cycle check with port check
- **WHEN** a connection passes the port checks but closes a cycle
- **THEN** it is refused with the acyclicity reason, consistent with the
  other refusal reasons reported for incompatible connections

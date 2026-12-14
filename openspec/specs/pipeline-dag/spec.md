# pipeline-dag Specification

## Purpose

Defines the directed-acyclic validity model of the pipeline: how node and edge
states (computing / valid / stale / needs-config) are derived by traversing the
graph, how downstream updates follow structural, data and configuration changes,
and how validity is visualised (transient star, dotted edges).

## Requirements

### Requirement: Acyclic connections
The editor SHALL refuse to create an edge that would make the containing
connected network cyclic — for every creator (manual drag, agent tool,
journal undo/re-add). The refusal informs the user that pipelines are
acyclic rather than failing silently or creating the loop.

#### Scenario: Loop refused on connect
- **WHEN** an edge is created the addition of which closes a cycle (e.g. from
  a downstream node back to an upstream node)
- **THEN** no edge is created, the user is told the connection would create a
  loop, and the rest of the graph is unchanged

#### Scenario: DAG preserved by all creators
- **WHEN** the same edge would be created by the agent pipeline tool or a
  journal undo
- **THEN** the same acyclicity check applies and refuses

#### Scenario: Cyclic documents refused on import
- **WHEN** a design document containing a cycle is imported
- **THEN** the import is refused with a validation error naming the cycle
  (membership derivable from the refuse message)

### Requirement: Per-node data state
The system SHALL track a state for every node by traversing the pipeline
graph: `computing` while the node is producing output, `valid` while its
ports hold current data for the current upstream state/configuration, `stale`
while an upstream change has not yet been propagated into it, and
`needs-config` when propagation requires a configuration pass that has not
happened (previously connected chains stalled silently at exactly these
nodes).

#### Scenario: Source change flags downstream
- **WHEN** a source node produces new data or a node's configuration changes
- **THEN** all nodes reachable downstream in the same network become `stale`
  (and edges into them dotted) until their update ran or needs-config was
  detected

#### Scenario: Needs-config detected
- **WHEN** propagation reaches a node that is configured-but-not-run or holds
  no current data while its upstream is `valid`
- **THEN** the node is marked `needs-config` and BOTH the node and the
  incoming edge stay in the invalid visual state until the user configures it
- **AND** no silent stall occurs: the learner sees where a chain stops

#### Scenario: Configuration resolves the pause
- **WHEN** the user configures a `needs-config` node
- **THEN** the node computes (transient `computing`), becomes `valid`, and
  propagation continues into ITS downstream nodes

### Requirement: Transient activation visual
The computing visual (star shape) SHALL be strictly transient and bound to
the `computing` state: entering the state sets the star, leaving it restores
the node's class shape exactly once, independently of how many pulses arrive
while computing. The shape SHALL never stick permanently (the reported
defect: processing/output nodes stuck as stars because overlapping pulse
timers restored each other's shape).

#### Scenario: Multiple pulses do not stick the star
- **WHEN** a node emits several activation pulses in one update (rebuild +
  re-run) or overlapping pulses arrive from multiple sources
- **THEN** the node shows the star while computing and returns to its class
  shape when the last pulse ended

#### Scenario: Classic single pulse
- **WHEN** a generator fires one pulse
- **THEN** the behavior is as before (brief star flicker, generator returns
  to its octagon shape)

### Requirement: Edge validity styling
An edge SHALL render dotted while it does not carry valid data for the
current graph state (upstream stale, needs-config beyond it, or no data
produced yet), and solid when valid data flows on it.

#### Scenario: Edge without valid data
- **WHEN** the source node of an edge is `stale`, `needs-config` or has never
  produced data for the current configuration
- **THEN** the edge renders dotted

#### Scenario: Edge becomes solid
- **WHEN** the source node becomes `valid`
- **THEN** the edge renders solid again

### Requirement: Downstream updates on change
After any structural change (edge added/removed) or configuration change in a
network, all dependent nodes in the affected downstream subgraph SHALL be
re-evaluated in topological order — including across branches and past
already-configured intermediate nodes — so that "update the whole graph"
works from a single change instead of relying on each intermediate node
individually forwarding its update.

#### Scenario: Chain updates after source change
- **WHEN** a source node's data changes and the chain
  source → configured intermediate → output exists
- **THEN** the output node receives the propagated update without any user
  action beyond the source change

#### Scenario: Branch fan-out
- **WHEN** a node feeds several downstream branches and one branch contains a
  needs-config node
- **THEN** the other branch still updates completely while the needs-config
  branch flags its pause point

#### Scenario: Edge removal
- **WHEN** an edge is removed
- **THEN** the nodes it fed become stale/needs-config accordingly (no valid
  data on that path any more) and are styled as such

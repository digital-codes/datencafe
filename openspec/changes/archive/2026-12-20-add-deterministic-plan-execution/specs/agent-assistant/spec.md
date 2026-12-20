# agent-assistant Delta

## ADDED Requirements

### Requirement: Deterministic plan execution

A presented plan card SHALL carry every step as one validated
write-tool call (`addNode`, `configureNode` or `connectNode`) with
schema-shaped arguments. Pressing either approval chip SHALL execute the
plan deterministically in plain TypeScript through the SAME validated
tool paths — no model call or discovery call during execution. The plan
SHALL be validated before the first write (see scenarios); each step
renders one trace chip.

#### Scenario: Plan steps are tool calls
- **WHEN** the model presents a plan card
- **THEN** each step names a write tool with schema-shaped arguments
  (e.g. addNode type loadcsv with the URL configured in the same or a
  later step), and prose-only steps are refused at validation

#### Scenario: Chip triggers plain execution
- **WHEN** the user presses either approval chip on a validated plan
- **THEN** the steps execute in TypeScript (one validated write per
  step, journal + undo preserved, one trace chip per step) and the
  harness appends one summary message — no model call, no discovery
  call during execution

#### Scenario: Invalid plan refuses before writing
- **WHEN** a plan references an unknown class, mismatches ports, or
  configures a node a previous step never created
- **THEN** the executor refuses the whole plan before the first write,
  naming the offending step, and the canvas is unchanged

#### Scenario: Step failure stops and reports
- **WHEN** a validated step fails during execution (e.g. a refused or
  errored write)
- **THEN** execution stops, the summary message names step + tool +
  arguments + the error, the already-applied steps stay undoable via
  the journal, and the user corrects in chat

#### Scenario: Corrections ride the next model run
- **WHEN** the user reports a correction after reviewing the canvas
- **THEN** the next model run reads the flow state and answers with a
  correction plan card (executed the same way on its chip) or a single
  direct write

## MODIFIED Requirements

### Requirement: Interactive build flow

Multi-step build requests SHALL run as staged, user-steered turns —
dataset search and scoping cards, the plan card, the chip-driven
deterministic executor, review — and the assistant SHALL end its turn
after plan presentation (execution is harness work, not model turns).
Each applied step SHALL appear as a trace entry in the chat, so the
learner can follow what the agent did.

#### Scenario: Dataset choice before scoping
- **WHEN** a request starts from a topic
- **THEN** the assistant searches, presents ranked candidate cards and
  ends its turn; it proceeds after the user picks one or asks for more

#### Scenario: Plan before build
- **WHEN** the assistant prepares a multi-step change
- **THEN** it presents one plan card that names the real nodes, columns
  and arguments as validated tool-call steps, and writes nothing until
  the user presses a chip

#### Scenario: Transparent execution
- **WHEN** an approved plan is executed
- **THEN** each step appears as a trace chip (tool + outcome) while the
  deterministic executor runs, and the summary message names applied
  and failed steps

#### Scenario: Mid-flight manual change
- **WHEN** the user modifies the design manually between agent stages
- **THEN** the change is traced and the assistant's subsequent planning
  reflects the actual state read at run start

#### Scenario: State-aware correction
- **WHEN** the user reports that a built part is wrong
- **THEN** the next model run reads the flow state and answers with a
  correction plan card (executed on its chip) or applies the single
  direct fix

#### Scenario: Bounded card set
- **WHEN** the user's data interest matches catalog candidates
- **THEN** at most a handful of cards are shown (bounded to one tool
  result) with provenance already seeded by the url/portal identity

#### Scenario: Card correction gates the build
- **WHEN** the user presses a chip on the presented plan card
- **THEN** the deterministic executor runs the steps (no model turns),
  and the trace row marks the build per step

#### Scenario: State-aware correction
- **WHEN** the user reports that a built part is wrong
- **THEN** the next run reads the flow state before answering and
  proposes the correction as a new card or applies the single direct fix

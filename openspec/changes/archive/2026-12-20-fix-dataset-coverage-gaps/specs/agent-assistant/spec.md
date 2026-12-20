# agent-assistant Delta

## MODIFIED Requirements

### Requirement: Interactive build flow

Multi-step build requests SHALL run as staged, user-stepped turns —
dataset search and scoping cards, the plan card, the chip-driven
deterministic executor, review — and the assistant SHALL end its turn
after plan presentation (execution is harness work, not model turns).

#### Scenario: Dataset choice before scoping
- **WHEN** a request starts from a topic
- **THEN** the assistant searches, presents ranked candidate cards and
  ends its turn; it proceeds after the user picks one or asks for more

#### Scenario: All-of-one-dataset covers every resource
- **WHEN** the user asks for all files/groups of one dataset (e.g.
  "alle Altersgruppen von Altersstruktur der Bevölkerung")
- **THEN** the plan contains ONE loader step per data resource the
  dataset detail lists (zero gaps), not a sample or a single example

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


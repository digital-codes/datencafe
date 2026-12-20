# agent-assistant Delta

## MODIFIED Requirements

### Requirement: Write policy (interactive default, single-op direct)

Multi-step writes SHALL only run after the plan card is approved — no
chat message is an approval. The approval arrives through one of the
two plan-card chips: "Plan freigeben" or "Ausprobieren" (the
review-on-canvas flavor). One unique direct operation per unapproved
run MAY apply immediately; a second write attempt within the same run
SHALL be refused. An "advanced" setting SHALL additionally require
per-step review of applied writes. Read-only actions always apply
immediately.

#### Scenario: Single-step direct
- **WHEN** the user asks for one trivial change
- **THEN** the assistant applies it directly and traces it

#### Scenario: Plan approval required for builds
- **WHEN** the assistant is about to execute an approved multi-step plan
- **THEN** nothing is written until the user confirmed the plan card

#### Scenario: Try chip opens the same gate
- **WHEN** the user presses the "Ausprobieren" chip on a presented plan
  card
- **THEN** the build runs exactly as with "Plan freigeben" (the same
  write gate flips), and the assistant treats the canvas as the reviewer
  — it awaits the user's canvas-side corrections instead of
  re-presenting plan cards for amendments

#### Scenario: Second unapproved write refused
- **WHEN** the assistant attempts a second write without an approved plan in the same run
- **THEN** the write is refused with a note naming the plan-card requirement and the design is unchanged

#### Scenario: Refusal teaches the card once
- **WHEN** a second-write refusal happens
- **THEN** exactly one hidden reminder pushes the plan-card contract so the model presents the remaining steps as a card

#### Scenario: Expert per-step review
- **WHEN** the advanced setting is on
- **THEN** each validated write within a plan is confirmed step by step
  before it applies

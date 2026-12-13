# Spec Delta: agent-assistant

## ADDED Requirements

### Requirement: Small-model run discipline
The agent loop SHALL keep a run protocol-conformant and honest regardless of
model size by enforcing, client-side, the documented compensations for small
models: a bounded tool-call salvo per turn, a deterministic-read repeat
guard, a consecutive tool-error stop, a pause-without-pollution on backend
failure wrappers and relay busy answers, a user stop, fence-tolerant card and
action envelopes, and automatic recipe context surfacing on trigger nodes.

#### Scenario: Tool salvo capped
- **WHEN** a model turn carries more tool calls than the configured per-turn cap
- **THEN** the excess calls are refused with a protocol note while all calls within the cap execute and are traced

#### Scenario: Deterministic-read repeat refused
- **WHEN** the model repeats a deterministic read with unchanged arguments
- **THEN** the duplicate call is refused with an honest note instead of consuming more of the run

#### Scenario: Consecutive tool errors stop the run
- **WHEN** tool calls fail in consecutive turns beyond the configured limit
- **THEN** the run stops with an honest failure message instead of looping on

#### Scenario: Backend failure wrapper pauses cleanly
- **WHEN** the backend answers HTTP 200 with a wrapped failure text or the relay reports busy/timeout after its bounded retry
- **THEN** the run pauses with the locale busy note and the failure text never enters the conversation history

#### Scenario: User stop
- **WHEN** the user presses stop while the agent runs
- **THEN** the in-flight request is aborted, the run ends with the locale stop note and the design is unchanged

#### Scenario: Fenced or prose-wrapped envelope extracted
- **WHEN** the model wraps a plan card or strict-JSON action in a markdown fence or embeds it in surrounding prose
- **THEN** the JSON is extracted and the card renders or the action executes like the clean envelope

#### Scenario: Build stage rides the wire
- **WHEN** the user approves the plan card
- **THEN** the requests of the build run carry the build-stage instruction in the system content (steps executed one call each, honest STOP after the last step)

#### Scenario: Recap card during an approved build
- **WHEN** the model re-presents a plan card after the chip approval
- **THEN** the run treats it as a recap and continues executing the remaining steps instead of halting

#### Scenario: Typed text is not an approval
- **WHEN** the user types a confirmation (e.g. "ok") without clicking the plan-card chip
- **THEN** no write is unlocked and a write attempt is refused while the plan stays pending

#### Scenario: Recipe autosurfaced
- **WHEN** a trigger node (e.g. the dataset-descriptor node) is added
- **THEN** its matching recipe is pushed as a hidden context message without requiring a model tool call

## MODIFIED Requirements

### Requirement: Write policy (interactive default, single-op direct)
Multi-step writes SHALL only run after the plan-card chip is approved — no
chat message is an approval. One unique direct operation per unapproved run
MAY apply immediately; a second write attempt within the same run SHALL be
refused and SHALL teach the plan card once (a hidden reminder). An
"advanced" setting SHALL additionally require per-step review of applied
writes. Read-only actions always apply immediately.

#### Scenario: Single-step direct
- **WHEN** the user asks for one trivial change
- **THEN** the assistant applies it directly and traces it

#### Scenario: Plan approval required for builds
- **WHEN** the assistant is about to execute an approved multi-step plan
- **THEN** nothing is written until the user confirmed the plan card

#### Scenario: Second unapproved write refused
- **WHEN** the assistant attempts a second write without an approved plan in the same run
- **THEN** the write is refused with a note naming the plan-card requirement and the design is unchanged

#### Scenario: Refusal teaches the card once
- **WHEN** a second-write refusal happens
- **THEN** exactly one hidden reminder pushes the plan-card contract so the model presents the remaining steps as a card

#### Scenario: Expert per-step review
- **WHEN** the advanced setting is on
- **THEN** each validated write within a plan is confirmed step by step before it applies

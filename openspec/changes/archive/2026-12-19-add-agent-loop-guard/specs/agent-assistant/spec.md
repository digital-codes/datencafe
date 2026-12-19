# Spec Delta

## ADDED Requirements

### Requirement: Write-progress and oscillation guards
The agent loop SHALL detect write tool calls that do not change the design
state: each write is surrounded by a cheap design fingerprint (node classes,
configured option currents, edges — journal excluded), unchanged results count
as no-progress, and a bounded count of such writes SHALL refuse further writes
with an honest escalation note. Consecutive no-progress turns SHALL stop the
run like the existing tool-error stop, and a fingerprint that re-appears after
intermediate states (A→B→A oscillation) SHALL be refused and stop the run. The
limits SHALL come from the agent config (locale JSON, identical en/de).

#### Scenario: No-progress write refused
- **WHEN** a `configureNode`/`addNode`/`connectNode` write completes with a
  design fingerprint identical to the state before it, repeatedly up to the
  configured limit
- **THEN** the next write of that kind is refused with a note that the writes
  are not changing the design, naming the ignored tool result

#### Scenario: Oscillation stops the run
- **WHEN** a design fingerprint recurs within the bounded per-run memory after
  intermediate changed states
- **THEN** the run stops honestly after the refusals instead of consuming the
  remaining step budget

#### Scenario: Real progress passes untouched
- **WHEN** a write changes node options, topology or edges (fingerprint
  differs)
- **THEN** the run continues normally with no extra guard message

## MODIFIED Requirements

### Requirement: Small-model run discipline
The agent loop SHALL keep a run protocol-conformant and honest regardless of
model size by enforcing, client-side, the documented compensations for small
models: a bounded tool-call salvo per turn, a deterministic-read repeat guard,
a write-progress guard against unchanged designs, oscillation (cycle) stop, a
consecutive tool-error stop, a pause-without-pollution on backend failure
wrappers and relay busy answers, a user stop, fence-tolerant card and action
envelopes, and automatic recipe context surfacing on trigger nodes.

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
